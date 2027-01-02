import { Router } from "express";
import mongoose from "mongoose";
import { MembershipAdjustment } from "../../models/MembershipAdjustment.js";
import { Payment } from "../../models/Payment.js";
import { Subscription } from "../../models/Subscription.js";
import {
  createAdminMembershipSale,
  grantMembershipBonusDays,
  MembershipAdjustmentError,
  MembershipPurchaseError
} from "./subscription.service.js";
import { PaymentRequestValidationError, validateAdminMembershipSale } from "../payments/payment.validation.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";

const router = Router();
const ALLOWED_STATUSES = ["active", "scheduled", "pending_verification", "expired", "suspended", "cancelled", "all"];

function getSubscriptionFilter(status, now) {
  if (status === "active") {
    return {
      status: "active",
      startsAt: { $lte: now },
      expiresAt: { $gt: now }
    };
  }
  if (status === "scheduled") {
    return { status: "active", startsAt: { $gt: now } };
  }
  if (status === "expired") {
    return {
      $or: [
        { status: "expired" },
        { status: "active", expiresAt: { $lte: now } }
      ]
    };
  }
  return status === "all" ? {} : { status };
}

function effectiveStatus(subscription, now) {
  if (subscription.status === "active" && subscription.startsAt > now) return "scheduled";
  if (subscription.status === "active" && subscription.expiresAt <= now) return "expired";
  return subscription.status;
}

router.use(requireAuth, requireAdmin);

router.post("/activate", async (req, res, next) => {
  try {
    const sale = await createAdminMembershipSale({
      ...validateAdminMembershipSale(req.body),
      adminId: req.user._id
    });
    return res.status(201).json({
      subscription: {
        id: sale.subscription._id.toString(),
        status: sale.subscription.status,
        plan: sale.subscription.planSnapshot,
        startsAt: sale.subscription.startsAt,
        expiresAt: sale.subscription.expiresAt
      },
      payment: {
        id: sale.payment._id.toString(),
        amountCents: sale.payment.amountCents,
        methodName: sale.payment.paymentMethodName,
        status: sale.payment.status,
        journalEntryId: sale.payment.journalEntryId?.toString() || null
      }
    });
  } catch (error) {
    if (error instanceof PaymentRequestValidationError) {
      return res.status(400).json({ error: { code: "INVALID_MEMBERSHIP_SALE", message: error.message } });
    }
    if (error instanceof MembershipPurchaseError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: { code: "DUPLICATE_TRANSACTION_REFERENCE", message: "That transaction reference has already been recorded." } });
    }
    return next(error);
  }
});

router.post("/:subscriptionId/bonus-days", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.subscriptionId)) {
      return res.status(400).json({ error: { code: "INVALID_SUBSCRIPTION_ID", message: "Invalid membership ID." } });
    }
    const days = req.body?.days;
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: { code: "INVALID_BONUS_DAYS", message: "Bonus days must be a whole number between 1 and 365." } });
    }
    if (!reason || reason.length > 500) {
      return res.status(400).json({ error: { code: "INVALID_BONUS_REASON", message: "A reason of 1 to 500 characters is required." } });
    }

    const result = await grantMembershipBonusDays({
      subscriptionId: req.params.subscriptionId,
      adminId: req.user._id,
      days,
      reason
    });
    return res.json({
      subscription: {
        id: result.subscription._id.toString(),
        startsAt: result.subscription.startsAt,
        expiresAt: result.subscription.expiresAt
      },
      adjustment: {
        id: result.adjustment._id.toString(),
        days: result.adjustment.days,
        reason: result.adjustment.reason,
        previousExpiresAt: result.adjustment.previousExpiresAt,
        adjustedExpiresAt: result.adjustment.adjustedExpiresAt,
        createdAt: result.adjustment.createdAt
      },
      shiftedRenewals: result.shiftedRenewals
    });
  } catch (error) {
    if (error instanceof MembershipAdjustmentError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    return next(error);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const status = req.query.status || "active";
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ error: { code: "INVALID_STATUS", message: "Invalid subscription status filter." } });
    }

    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const limit = req.query.limit === undefined ? 25 : Number(req.query.limit);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ error: { code: "INVALID_PAGINATION", message: "Page must be positive and limit must be between 1 and 100." } });
    }

    const now = new Date();
    const filter = getSubscriptionFilter(status, now);
    const [subscriptions, total, uniqueMemberIds] = await Promise.all([
      Subscription.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("memberId", "fullName email")
        .lean(),
      Subscription.countDocuments(filter),
      Subscription.distinct("memberId", filter)
    ]);

    const subscriptionIds = subscriptions.map((subscription) => subscription._id);
    const [payments, adjustments] = await Promise.all([
      Payment.find({ subscriptionId: { $in: subscriptionIds } })
        .select("-proofImage.data")
        .sort({ createdAt: -1 })
        .lean(),
      MembershipAdjustment.find({ subscriptionId: { $in: subscriptionIds } })
        .populate("adminId", "fullName")
        .sort({ createdAt: -1 })
        .lean()
    ]);
    const latestPaymentBySubscription = new Map();
    for (const payment of payments) {
      const key = payment.subscriptionId.toString();
      if (!latestPaymentBySubscription.has(key)) latestPaymentBySubscription.set(key, payment);
    }
    const adjustmentsBySubscription = new Map();
    for (const adjustment of adjustments) {
      const key = adjustment.subscriptionId.toString();
      const records = adjustmentsBySubscription.get(key) || [];
      records.push(adjustment);
      adjustmentsBySubscription.set(key, records);
    }

    return res.json({
      subscriptions: subscriptions.map((subscription) => {
        const payment = latestPaymentBySubscription.get(subscription._id.toString());
        return {
          id: subscription._id.toString(),
          member: subscription.memberId
            ? {
              id: subscription.memberId._id.toString(),
              fullName: subscription.memberId.fullName,
              email: subscription.memberId.email
            }
            : null,
          plan: subscription.planSnapshot,
          status: effectiveStatus(subscription, now),
          startsAt: subscription.startsAt,
          expiresAt: subscription.expiresAt,
          createdAt: subscription.createdAt,
          bonusAdjustments: (adjustmentsBySubscription.get(subscription._id.toString()) || []).map((adjustment) => ({
            id: adjustment._id.toString(),
            days: adjustment.days,
            reason: adjustment.reason,
            previousExpiresAt: adjustment.previousExpiresAt,
            adjustedExpiresAt: adjustment.adjustedExpiresAt,
            createdAt: adjustment.createdAt,
            adminName: adjustment.adminId?.fullName || "Administrator"
          })),
          payment: payment
            ? {
              id: payment._id.toString(),
              amountCents: payment.amountCents,
              methodName: payment.paymentMethodName,
              transactionReference: payment.transactionReference,
              hasProofImage: Boolean(payment.proofImage?.contentType),
              status: payment.status,
              verifiedAt: payment.verifiedAt
            }
            : null
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        uniqueMembers: uniqueMemberIds.length
      }
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
