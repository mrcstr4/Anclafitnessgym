import mongoose from "mongoose";

export class PaymentRequestValidationError extends Error {}

export function validateSubscriptionRequest(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PaymentRequestValidationError("Provide plan and payment details.");
  }
  const allowedFields = new Set(["planId", "paymentMethodId"]);
  for (const key of Object.keys(body)) {
    if (!allowedFields.has(key)) {
      throw new PaymentRequestValidationError(`Unsupported payment field: ${key}.`);
    }
  }
  if (!mongoose.isValidObjectId(body.planId) || !mongoose.isValidObjectId(body.paymentMethodId)) {
    throw new PaymentRequestValidationError("Choose a valid membership plan and payment method.");
  }
  return {
    planId: body.planId,
    paymentMethodId: body.paymentMethodId
  };
}

export function validatePaymentDecision(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PaymentRequestValidationError("Provide a payment decision.");
  }
  for (const key of Object.keys(body)) {
    if (key !== "decision" && key !== "note") {
      throw new PaymentRequestValidationError(`Unsupported payment decision field: ${key}.`);
    }
  }
  if (!["approve", "reject"].includes(body.decision)) {
    throw new PaymentRequestValidationError("Decision must be approve or reject.");
  }
  if (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500)) {
    throw new PaymentRequestValidationError("Decision note must be 500 characters or fewer.");
  }
  return { decision: body.decision, note: body.note?.trim() || "" };
}

export function validateAdminMembershipSale(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PaymentRequestValidationError("Provide member, plan, and payment method details.");
  }
  const allowedFields = new Set(["memberId", "planId", "paymentMethodId", "transactionReference"]);
  for (const key of Object.keys(body)) {
    if (!allowedFields.has(key)) {
      throw new PaymentRequestValidationError(`Unsupported membership sale field: ${key}.`);
    }
  }
  if (!mongoose.isValidObjectId(body.memberId)
    || !mongoose.isValidObjectId(body.planId)
    || !mongoose.isValidObjectId(body.paymentMethodId)) {
    throw new PaymentRequestValidationError("Choose a valid member, membership plan, and payment method.");
  }
  if (body.transactionReference !== undefined
    && (typeof body.transactionReference !== "string" || body.transactionReference.trim().length > 120)) {
    throw new PaymentRequestValidationError("Transaction reference must be 120 characters or fewer.");
  }
  return {
    memberId: body.memberId,
    planId: body.planId,
    paymentMethodId: body.paymentMethodId,
    transactionReference: body.transactionReference?.trim() || null
  };
}
