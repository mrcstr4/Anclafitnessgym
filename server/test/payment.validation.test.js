import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { PaymentMethodValidationError, validatePaymentMethodInput } from "../src/modules/payments/paymentMethod.validation.js";
import {
  PaymentRequestValidationError,
  validateAdminMembershipSale,
  validatePaymentDecision,
  validateSubscriptionRequest
} from "../src/modules/payments/payment.validation.js";

test("payment methods validate proof-image and availability flags", () => {
  assert.deepEqual(validatePaymentMethodInput({
    name: "GCash",
    instructions: "Use the gym's confirmed payment details.",
    requiresProofImage: true,
    isActive: true
  }), {
    name: "GCash",
    instructions: "Use the gym's confirmed payment details.",
    requiresProofImage: true,
    isActive: true
  });
  assert.deepEqual(validatePaymentMethodInput({ name: "Legacy", requiresTransactionReference: true }), {
    name: "Legacy",
    requiresProofImage: true
  });
  assert.throws(() => validatePaymentMethodInput({ name: "Cash", isActive: "yes" }), PaymentMethodValidationError);
});

test("member payment requests accept only plan and payment method IDs", () => {
  const planId = new mongoose.Types.ObjectId().toString();
  const paymentMethodId = new mongoose.Types.ObjectId().toString();
  assert.deepEqual(validateSubscriptionRequest({
    planId,
    paymentMethodId
  }), {
    planId,
    paymentMethodId
  });
  assert.throws(() => validateSubscriptionRequest({
    planId,
    paymentMethodId,
    transactionReference: "TX-123"
  }), /Unsupported payment field/);
});

test("payment decisions allow only approve or reject with a bounded note", () => {
  assert.deepEqual(validatePaymentDecision({ decision: "reject", note: "Receipt could not be verified." }), {
    decision: "reject",
    note: "Receipt could not be verified."
  });
  assert.throws(() => validatePaymentDecision({ decision: "paid" }), PaymentRequestValidationError);
  assert.throws(() => validatePaymentDecision({ decision: "approve", note: "x".repeat(501) }), PaymentRequestValidationError);
});

test("admin membership sales require valid IDs and normalize an optional transaction reference", () => {
  const memberId = new mongoose.Types.ObjectId().toString();
  const planId = new mongoose.Types.ObjectId().toString();
  const paymentMethodId = new mongoose.Types.ObjectId().toString();
  assert.deepEqual(validateAdminMembershipSale({
    memberId,
    planId,
    paymentMethodId,
    transactionReference: " TX-123 "
  }), {
    memberId,
    planId,
    paymentMethodId,
    transactionReference: "TX-123"
  });
  assert.throws(() => validateAdminMembershipSale({
    memberId,
    planId,
    paymentMethodId,
    amountCents: 200000
  }), /Unsupported membership sale field/);
  assert.throws(() => validateAdminMembershipSale({
    memberId,
    planId,
    paymentMethodId,
    transactionReference: "x".repeat(121)
  }), /120 characters or fewer/);
});
