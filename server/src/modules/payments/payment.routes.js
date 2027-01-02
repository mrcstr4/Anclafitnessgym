import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { Payment } from "../../models/Payment.js";
import { Subscription } from "../../models/Subscription.js";
import { requireAdmin, requireAuth, requireMember } from "../auth/auth.middleware.js";
import { decideMembershipPayment, createMembershipPurchase, MembershipPurchaseError } from "../memberships/subscription.service.js";
import { parsePaymentProof, receivePaymentProof, toPaymentProofBuffer } from "./paymentProof.js";
import { validatePaymentDecision, validateSubscriptionRequest, PaymentRequestValidationError } from "./payment.validation.js";

const memberRouter = Router();
const adminRouter = Router();

const uploadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many uploads. Please try again later." } }
});

function subscriptionResponse(subscription) {
  const now = new Date();
  let status = subscription.status;
  if (status === "active" && subscription.startsAt > now) status = "scheduled";
  if (status === "active" && subscription.expiresAt <= now) status = "expired";

  return {
    id: subscription._id.toString(),
    plan: {
      name: subscription.planSnapshot.name,
      type: subscription.planSnapshot.type,
      durationCount: subscription.planSnapshot.durationCount,
      priceCents: subscription.planSnapshot.priceCents
    },
    status,
    startsAt: subscription.startsAt,
    expiresAt: subscription.expiresAt,
    createdAt: subscription.createdAt
  };
}

function paymentResponse(payment) {
  const subscriptionId = payment.subscriptionId?._id || payment.subscriptionId;
  return {
    id: payment._id.toString(),
    subscriptionId: subscriptionId?.toString() || "",
    amountCents: payment.amountCents,
    paymentMethodName: payment.paymentMethodName,
    transactionReference: payment.transactionReference,
    status: payment.status,
    hasProofImage: Boolean(payment.proofImage?.contentType),
    verifiedAt: payment.verifiedAt,
    verificationNote: payment.verificationNote,
    createdAt: payment.createdAt
  };
}

memberRouter.use(requireAuth, requireMember);
memberRouter.get("/mine", async (req, res, next) => {
  try {
    const subscriptions = await Subscription.find({ memberId: req.user._id }).sort({ createdAt: -1 }).lean();
    const payments = await Payment.find({ memberId: req.user._id })
      .select("-proofImage.data")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({
      subscriptions: subscriptions.map(subscriptionResponse),
      payments: payments.map(paymentResponse)
    });
  } catch (error) {
    return next(error);
  }
});

memberRouter.post("/", uploadRateLimit, receivePaymentProof, async (req, res, next) => {
  try {
    const input = validateSubscriptionRequest(req.body);
    const proofImage = parsePaymentProof(req.file);
    const result = await createMembershipPurchase({
      memberId: req.user._id,
      ...input,
      proofImage
    });
    return res.status(201).json({
      subscription: subscriptionResponse(result.subscription),
      payment: paymentResponse(result.payment)
    });
  } catch (error) {
    if (error instanceof PaymentRequestValidationError) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_REQUEST", message: error.message } });
    }
    if (error instanceof MembershipPurchaseError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: { code: "DUPLICATE_TRANSACTION_REFERENCE", message: "That transaction reference has already been submitted." } });
    }
    return next(error);
  }
});

adminRouter.use(requireAuth, requireAdmin);
adminRouter.get("/:paymentId/proof", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.paymentId)) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_ID", message: "Invalid payment ID." } });
    }
    const payment = await Payment.findById(req.params.paymentId).select("proofImage").lean();
    if (!payment?.proofImage?.data) {
      return res.status(404).json({ error: { code: "PROOF_IMAGE_NOT_FOUND", message: "No transaction image was found for this payment." } });
    }
    const imageBuffer = toPaymentProofBuffer(payment.proofImage.data);

    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": payment.proofImage.contentType,
      "X-Content-Type-Options": "nosniff"
    });
    return res.send(imageBuffer);
  } catch (error) {
    return next(error);
  }
});

adminRouter.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status !== undefined) {
      const allowedStatuses = ["pending_verification", "paid", "rejected", "failed", "refunded", "voided"];
      if (!allowedStatuses.includes(req.query.status)) {
        return res.status(400).json({ error: { code: "INVALID_STATUS", message: "Invalid payment status filter." } });
      }
      filter.status = req.query.status;
    } else {
      filter.status = "pending_verification";
    }
    const payments = await Payment.find(filter)
      .select("-proofImage.data")
      .sort(filter.status === "pending_verification"
        ? { createdAt: 1 }
        : { verifiedAt: -1, createdAt: -1 })
      .populate("memberId", "fullName email")
      .populate("subscriptionId")
      .populate("verifiedBy", "fullName")
      .lean();
    return res.json({
      payments: payments.map((payment) => ({
        ...paymentResponse(payment),
        member: payment.memberId
          ? { id: payment.memberId._id.toString(), fullName: payment.memberId.fullName, email: payment.memberId.email }
          : null,
        plan: payment.subscriptionId?.planSnapshot || null,
        reviewedBy: payment.verifiedBy?.fullName
          ? {
            id: payment.verifiedBy._id.toString(),
            fullName: payment.verifiedBy.fullName
          }
          : null
      }))
    });
  } catch (error) {
    return next(error);
  }
});

adminRouter.patch("/:paymentId/decision", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.paymentId)) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_ID", message: "Invalid payment ID." } });
    }
    const input = validatePaymentDecision(req.body);
    const result = await decideMembershipPayment({
      paymentId: req.params.paymentId,
      adminId: req.user._id,
      ...input
    });
    return res.json({
      payment: paymentResponse(result.payment),
      subscription: subscriptionResponse(result.subscription)
    });
  } catch (error) {
    if (error instanceof PaymentRequestValidationError) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_DECISION", message: error.message } });
    }
    if (error instanceof MembershipPurchaseError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    return next(error);
  }
});

export { adminRouter as adminPaymentRoutes, memberRouter as memberSubscriptionRoutes };
