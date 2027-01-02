import { MembershipPlan } from "../../models/MembershipPlan.js";
import { Payment } from "../../models/Payment.js";
import { PaymentMethod } from "../../models/PaymentMethod.js";
import { MembershipAdjustment } from "../../models/MembershipAdjustment.js";
import { Subscription } from "../../models/Subscription.js";
import { User } from "../../models/User.js";
import { postOperationalRevenue } from "../accounting/revenuePosting.service.js";

const BUSINESS_TIME_ZONE = "Asia/Manila";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});

function getLocalParts(date) {
  const values = Object.fromEntries(
    dateFormatter.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
    millisecond: date.getUTCMilliseconds()
  };
}

function localPartsToUtc(parts) {
  const targetAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond
  );
  let guess = targetAsUtc;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const observed = getLocalParts(new Date(guess));
    const observedAsUtc = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
      observed.millisecond
    );
    const difference = targetAsUtc - observedAsUtc;
    if (difference === 0) break;
    guess += difference;
  }

  return new Date(guess);
}

export function addMembershipDuration(startDate, { type, durationCount }) {
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime())) {
    throw new TypeError("Membership start date must be a valid Date.");
  }
  if (!Number.isSafeInteger(durationCount) || durationCount < 1) {
    throw new TypeError("Membership duration must be a positive whole number.");
  }

  const parts = getLocalParts(startDate);
  const target = { ...parts };

  if (type === "daily" || type === "weekly") {
    const daysToAdd = type === "daily" ? durationCount : durationCount * 7;
    const normalized = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysToAdd));
    target.year = normalized.getUTCFullYear();
    target.month = normalized.getUTCMonth() + 1;
    target.day = normalized.getUTCDate();
  } else if (type === "monthly") {
    const monthIndex = parts.month - 1 + durationCount;
    target.year = parts.year + Math.floor(monthIndex / 12);
    target.month = (monthIndex % 12) + 1;
    target.day = Math.min(parts.day, new Date(Date.UTC(target.year, target.month, 0)).getUTCDate());
  } else if (type === "yearly") {
    target.year = parts.year + durationCount;
    target.day = Math.min(parts.day, new Date(Date.UTC(target.year, parts.month, 0)).getUTCDate());
  } else {
    throw new TypeError("Unsupported membership duration type.");
  }

  return localPartsToUtc(target);
}

export async function activateSubscription({ payment, subscription, adminId, note, session, now = new Date() }) {
  const existingSubscription = await Subscription.findOne({
    memberId: subscription.memberId,
    status: "active",
    startsAt: { $lte: now },
    expiresAt: { $gt: now }
  }).sort({ expiresAt: -1 }).session(session);

  const startsAt = existingSubscription?.expiresAt || now;
  subscription.status = "active";
  subscription.startsAt = startsAt;
  subscription.expiresAt = addMembershipDuration(startsAt, subscription.planSnapshot);
  subscription.renewalOf = existingSubscription?._id || null;
  payment.status = "paid";
  payment.verifiedAt = now;
  payment.verifiedBy = adminId;
  payment.verificationNote = note;

  await subscription.save({ session });
  await payment.save({ session });
}

export class MembershipPurchaseError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class MembershipAdjustmentError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function grantMembershipBonusDays({
  subscriptionId,
  adminId,
  days,
  reason,
  now = new Date()
}) {
  if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
    throw new MembershipAdjustmentError(400, "INVALID_BONUS_DAYS", "Bonus days must be a whole number between 1 and 365.");
  }

  const normalizedReason = typeof reason === "string" ? reason.trim() : "";
  if (!normalizedReason || normalizedReason.length > 500) {
    throw new MembershipAdjustmentError(400, "INVALID_BONUS_REASON", "A reason of 1 to 500 characters is required.");
  }

  const session = await Subscription.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const subscription = await Subscription.findById(subscriptionId).session(session);
      if (!subscription) {
        throw new MembershipAdjustmentError(404, "SUBSCRIPTION_NOT_FOUND", "Membership not found.");
      }

      if (
        subscription.status !== "active" ||
        !subscription.startsAt ||
        !subscription.expiresAt ||
        new Date(subscription.expiresAt) <= now
      ) {
        throw new MembershipAdjustmentError(409, "SUBSCRIPTION_NOT_ELIGIBLE", "Bonus days can only be granted to a current or upcoming approved membership.");
      }

      const previousExpiresAt = new Date(subscription.expiresAt);
      const adjustedExpiresAt = addMembershipDuration(previousExpiresAt, {
        type: "daily",
        durationCount: days
      });

      subscription.expiresAt = adjustedExpiresAt;
      await subscription.save({ session });

      let shiftedRenewals = 0;
      const renewalQueue = [subscription];
      const visitedIds = new Set([String(subscription._id)]);

      while (renewalQueue.length > 0) {
        const parent = renewalQueue.shift();
        const renewals = await Subscription.find({
          renewalOf: parent._id,
          status: "active"
        }).sort({ startsAt: 1 }).session(session);

        for (const renewal of renewals) {
          const renewalId = String(renewal._id);
          if (visitedIds.has(renewalId)) {
            throw new MembershipAdjustmentError(409, "RENEWAL_CYCLE", "A renewal cycle was detected; no changes were saved.");
          }
          if (visitedIds.size >= 100) {
            throw new MembershipAdjustmentError(409, "RENEWAL_CHAIN_TOO_LONG", "The linked renewal chain is too long to adjust safely.");
          }
          visitedIds.add(renewalId);

          if (!renewal.startsAt || !renewal.expiresAt) {
            throw new MembershipAdjustmentError(409, "RENEWAL_DATES_MISSING", "A linked renewal is missing membership dates; no changes were saved.");
          }

          renewal.startsAt = addMembershipDuration(new Date(renewal.startsAt), {
            type: "daily",
            durationCount: days
          });
          renewal.expiresAt = addMembershipDuration(new Date(renewal.expiresAt), {
            type: "daily",
            durationCount: days
          });
          await renewal.save({ session });
          shiftedRenewals += 1;
          renewalQueue.push(renewal);
        }
      }

      const [adjustment] = await MembershipAdjustment.create([{
        subscriptionId: subscription._id,
        memberId: subscription.memberId,
        adminId,
        days,
        reason: normalizedReason,
        previousExpiresAt,
        adjustedExpiresAt
      }], { session });

      result = { subscription, adjustment, shiftedRenewals };
    });
  } finally {
    await session.endSession();
  }

  return result;
}

export async function createMembershipPurchase({ memberId, planId, paymentMethodId, proofImage }) {
  const session = await Subscription.startSession();
  let created;

  try {
    await session.withTransaction(async () => {
      const plan = await MembershipPlan.findOne({
        _id: planId,
        status: "active",
        priceCents: { $ne: null }
      }).session(session);
      if (!plan) {
        throw new MembershipPurchaseError(404, "PLAN_NOT_AVAILABLE", "That membership plan is no longer available.");
      }

      const paymentMethod = await PaymentMethod.findOne({
        _id: paymentMethodId,
        isActive: true
      }).session(session);
      if (!paymentMethod) {
        throw new MembershipPurchaseError(404, "PAYMENT_METHOD_NOT_AVAILABLE", "That payment method is no longer available.");
      }
      const requiresProofImage = paymentMethod.requiresProofImage ?? paymentMethod.requiresTransactionReference;
      if (requiresProofImage && !proofImage) {
        throw new MembershipPurchaseError(400, "PROOF_IMAGE_REQUIRED", "Upload a screenshot or photo of your transaction.");
      }

      const existingPending = await Subscription.exists({
        memberId,
        status: "pending_verification"
      }).session(session);
      if (existingPending) {
        throw new MembershipPurchaseError(409, "PENDING_REQUEST_EXISTS", "You already have a membership request awaiting verification.");
      }

      const [subscription] = await Subscription.create([{
        memberId,
        status: "pending_verification",
        planSnapshot: {
          planId: plan._id,
          name: plan.name,
          type: plan.type,
          durationCount: plan.durationCount,
          priceCents: plan.priceCents
        }
      }], { session });

      const [payment] = await Payment.create([{
        memberId,
        subscriptionId: subscription._id,
        amountCents: plan.priceCents,
        paymentMethodId: paymentMethod._id,
        paymentMethodName: paymentMethod.name,
        proofImage
      }], { session });

      created = { subscription, payment };
    });
  } finally {
    await session.endSession();
  }

  return created;
}

export async function createAdminMembershipSale({
  memberId,
  planId,
  paymentMethodId,
  transactionReference,
  adminId
}) {
  const session = await Subscription.startSession();
  let created;

  try {
    await session.withTransaction(async () => {
      const member = await User.findOne({
        _id: memberId,
        role: "member",
        status: "active"
      }).session(session);
      if (!member) {
        throw new MembershipPurchaseError(404, "MEMBER_NOT_AVAILABLE", "That member account is unavailable.");
      }
      const pendingRequest = await Subscription.exists({
        memberId: member._id,
        status: "pending_verification"
      }).session(session);
      if (pendingRequest) {
        throw new MembershipPurchaseError(409, "PENDING_REQUEST_EXISTS", "Review the member's existing pending request before recording another membership.");
      }

      const plan = await MembershipPlan.findOne({
        _id: planId,
        status: "active",
        priceCents: { $ne: null }
      }).session(session);
      if (!plan) {
        throw new MembershipPurchaseError(404, "PLAN_NOT_AVAILABLE", "That membership plan is no longer available.");
      }

      const paymentMethod = await PaymentMethod.findOne({
        _id: paymentMethodId,
        isActive: true
      }).session(session);
      if (!paymentMethod) {
        throw new MembershipPurchaseError(404, "PAYMENT_METHOD_NOT_AVAILABLE", "That payment method is no longer available.");
      }

      const [subscription] = await Subscription.create([{
        memberId: member._id,
        status: "pending_verification",
        planSnapshot: {
          planId: plan._id,
          name: plan.name,
          type: plan.type,
          durationCount: plan.durationCount,
          priceCents: plan.priceCents
        }
      }], { session });
      const [payment] = await Payment.create([{
        memberId: member._id,
        subscriptionId: subscription._id,
        amountCents: plan.priceCents,
        paymentMethodId: paymentMethod._id,
        paymentMethodName: paymentMethod.name,
        transactionReference
      }], { session });

      const now = new Date();
      await activateSubscription({
        payment,
        subscription,
        adminId,
        note: "Payment recorded and verified by an administrator.",
        session,
        now
      });
      await postOperationalRevenue({
        amountCents: payment.amountCents,
        entryDate: now,
        methodName: payment.paymentMethodName,
        memo: `${subscription.planSnapshot.name} membership payment for ${member.fullName}`,
        recordedBy: adminId,
        source: "payment",
        sourceKey: `membership-payment:${payment._id}`,
        record: payment,
        session
      });

      created = { subscription, payment };
    });
  } finally {
    await session.endSession();
  }

  return created;
}

export async function decideMembershipPayment({ paymentId, adminId, decision, note }) {
  const session = await Payment.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findById(paymentId).session(session);
      if (!payment) {
        throw new MembershipPurchaseError(404, "PAYMENT_NOT_FOUND", "Payment record not found.");
      }
      if (payment.status !== "pending_verification") {
        throw new MembershipPurchaseError(409, "PAYMENT_ALREADY_REVIEWED", "This payment has already been reviewed.");
      }

      const subscription = await Subscription.findById(payment.subscriptionId).session(session);
      if (!subscription || subscription.status !== "pending_verification") {
        throw new MembershipPurchaseError(409, "SUBSCRIPTION_NOT_PENDING", "The related membership request is no longer pending.");
      }

      const now = new Date();
      if (decision === "approve") {
        await activateSubscription({ payment, subscription, adminId, note, session, now });
        await postOperationalRevenue({
          amountCents: payment.amountCents,
          entryDate: now,
          methodName: payment.paymentMethodName,
          memo: `${subscription.planSnapshot.name} membership payment`,
          recordedBy: adminId,
          source: "payment",
          sourceKey: `membership-payment:${payment._id}`,
          record: payment,
          session
        });
      } else {
        payment.status = "rejected";
        payment.verifiedAt = now;
        payment.verifiedBy = adminId;
        payment.verificationNote = note;
        subscription.status = "cancelled";
        await payment.save({ session });
        await subscription.save({ session });
      }

      result = { payment, subscription };
    });
  } finally {
    await session.endSession();
  }

  return result;
}
