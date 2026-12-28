import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { validateDailyPassSaleInput } from "../src/modules/payments/dailyPass.validation.js";

test("daily pass sales validate amount, admissions, payment method and optional member", () => {
  const memberId = new mongoose.Types.ObjectId().toString();
  const paymentMethodId = new mongoose.Types.ObjectId().toString();
  assert.deepEqual(validateDailyPassSaleInput({
    memberId,
    walkInName: null,
    amountCents: 25000,
    guestCount: 2,
    paymentMethodId,
    transactionReference: " TX-456 "
  }), {
    memberId,
    walkInName: null,
    amountCents: 25000,
    guestCount: 2,
    paymentMethodId,
    transactionReference: "TX-456"
  });
  const walkInSale = validateDailyPassSaleInput({
    walkInName: "  Walk-in customer  ",
    amountCents: 10000,
    paymentMethodId
  });
  assert.equal(walkInSale.guestCount, 1);
  assert.equal(walkInSale.walkInName, "Walk-in customer");
  assert.throws(() => validateDailyPassSaleInput({
    amountCents: 10000,
    paymentMethodId
  }), /Choose a member account or provide a walk-in name/);
  assert.throws(() => validateDailyPassSaleInput({
    memberId,
    walkInName: "Duplicate person",
    amountCents: 10000,
    paymentMethodId
  }), /Choose a member account or provide a walk-in name/);
  assert.throws(() => validateDailyPassSaleInput({
    walkInName: "x".repeat(121),
    amountCents: 10000,
    paymentMethodId
  }), /120 characters or fewer/);
  assert.throws(() => validateDailyPassSaleInput({
    amountCents: 0,
    paymentMethodId
  }), /positive whole number/);
  assert.throws(() => validateDailyPassSaleInput({
    amountCents: 10000,
    guestCount: 51,
    paymentMethodId
  }), /between 1 and 50/);
});
