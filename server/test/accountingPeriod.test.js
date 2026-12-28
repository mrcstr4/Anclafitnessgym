import test from "node:test";
import assert from "node:assert/strict";
import { AccountingPeriod } from "../src/models/AccountingPeriod.js";
import {
  AccountingPeriodError,
  assertAndTouchOpenAccountingPeriod,
  getManilaMonthBounds,
  parseAccountingMonth
} from "../src/modules/accounting/accountingPeriod.service.js";
import { AccountingValidationError } from "../src/modules/accounting/accounting.validation.js";
import {
  buildReversalLines,
  validateReversalReason
} from "../src/modules/accounting/journalEntry.service.js";

test("accounting month parsing validates year and month format", () => {
  assert.deepEqual(parseAccountingMonth("2026-12"), { year: 2026, month: 12 });
  assert.throws(() => parseAccountingMonth("2026-13"), AccountingValidationError);
  assert.throws(() => parseAccountingMonth("2026-2"), AccountingValidationError);
  assert.throws(() => parseAccountingMonth("1999-12"), AccountingValidationError);
});

test("accounting periods use Asia/Manila month boundaries in UTC", () => {
  const { startAt, endBefore } = getManilaMonthBounds(2026, 12);
  assert.equal(startAt.toISOString(), "2026-11-30T16:00:00.000Z");
  assert.equal(endBefore.toISOString(), "2026-12-31T16:00:00.000Z");
});

test("reversal reasons must be present and bounded", () => {
  assert.equal(validateReversalReason("  Duplicate entry  "), "Duplicate entry");
  assert.throws(() => validateReversalReason("  "), AccountingValidationError);
  assert.throws(() => validateReversalReason("x".repeat(401)), AccountingValidationError);
});

test("posting touches an open month and rejects a closed month", async () => {
  const originalFindOneAndUpdate = AccountingPeriod.findOneAndUpdate;
  const originalUpdateOne = AccountingPeriod.updateOne;
  let touchCount = 0;
  AccountingPeriod.findOneAndUpdate = async () => ({ _id: "period-id", status: "open" });
  AccountingPeriod.updateOne = async () => {
    touchCount += 1;
    return { modifiedCount: 1 };
  };
  try {
    await assertAndTouchOpenAccountingPeriod(new Date("2026-12-16T04:00:00.000Z"), {});
    assert.equal(touchCount, 1);
    AccountingPeriod.findOneAndUpdate = async () => ({ _id: "period-id", status: "closed" });
    await assert.rejects(
      assertAndTouchOpenAccountingPeriod(new Date("2026-12-16T04:00:00.000Z"), {}),
      AccountingPeriodError
    );
    assert.equal(touchCount, 1);
  } finally {
    AccountingPeriod.findOneAndUpdate = originalFindOneAndUpdate;
    AccountingPeriod.updateOne = originalUpdateOne;
  }
});

test("reversal lines preserve accounts and swap debit with credit", () => {
  const lines = buildReversalLines([
    { accountId: "cash", description: "Cash collected", debitCents: 50000, creditCents: 0 },
    { accountId: "revenue", description: "Membership", debitCents: 0, creditCents: 50000 }
  ]);
  assert.deepEqual(lines, [
    { accountId: "cash", description: "Cash collected", debitCents: 0, creditCents: 50000 },
    { accountId: "revenue", description: "Membership", debitCents: 50000, creditCents: 0 }
  ]);
});
