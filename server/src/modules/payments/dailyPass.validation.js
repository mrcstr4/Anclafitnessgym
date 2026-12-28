import mongoose from "mongoose";
import { PaymentRequestValidationError } from "./payment.validation.js";

const ALLOWED_FIELDS = new Set([
  "memberId",
  "walkInName",
  "guestCount",
  "amountCents",
  "paymentMethodId",
  "transactionReference"
]);

export function validateDailyPassSaleInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PaymentRequestValidationError("Provide daily pass payment details.");
  }
  if (Object.keys(body).some((field) => !ALLOWED_FIELDS.has(field))) {
    throw new PaymentRequestValidationError("Daily pass details contain an unsupported field.");
  }

  const memberId = body.memberId === undefined || body.memberId === "" ? null : body.memberId;
  if (memberId !== null && !mongoose.isValidObjectId(memberId)) {
    throw new PaymentRequestValidationError("Choose a valid member account or leave it blank for a walk-in.");
  }
  if (body.walkInName !== undefined && body.walkInName !== null
    && (typeof body.walkInName !== "string" || body.walkInName.trim().length > 120)) {
    throw new PaymentRequestValidationError("Walk-in name must be 120 characters or fewer.");
  }
  const walkInName = typeof body.walkInName === "string" ? body.walkInName.trim() || null : null;
  if (!Number.isSafeInteger(body.amountCents) || body.amountCents <= 0) {
    throw new PaymentRequestValidationError("Amount received must be a positive whole number of centavos.");
  }
  const guestCount = body.guestCount === undefined ? 1 : body.guestCount;
  if (!Number.isSafeInteger(guestCount) || guestCount < 1 || guestCount > 50) {
    throw new PaymentRequestValidationError("Daily pass count must be between 1 and 50.");
  }
  if (!mongoose.isValidObjectId(body.paymentMethodId)) {
    throw new PaymentRequestValidationError("Choose a valid payment method.");
  }
  if (body.transactionReference !== undefined
    && (typeof body.transactionReference !== "string" || body.transactionReference.trim().length > 120)) {
    throw new PaymentRequestValidationError("Transaction reference must be 120 characters or fewer.");
  }
  if ((memberId && walkInName) || (!memberId && !walkInName)) {
    throw new PaymentRequestValidationError("Choose a member account or provide a walk-in name.");
  }

  return {
    memberId,
    walkInName,
    guestCount,
    amountCents: body.amountCents,
    paymentMethodId: body.paymentMethodId,
    transactionReference: body.transactionReference?.trim() || null
  };
}
