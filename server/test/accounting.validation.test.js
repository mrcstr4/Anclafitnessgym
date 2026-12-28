import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { JournalEntry } from "../src/models/JournalEntry.js";
import {
  AccountingValidationError,
  assertBalancedJournalLines,
  validateAccountInput,
  validateAccountStatusInput,
  validateJournalEntryInput
} from "../src/modules/accounting/accounting.validation.js";

test("chart of accounts accepts supported account types and rejects client dataset overrides", () => {
  assert.deepEqual(
    validateAccountInput({ code: "4010", name: "Membership Revenue", type: "revenue" }),
    {
      code: "4010",
      name: "Membership Revenue",
      type: "revenue",
      description: "",
      dataset: "operational"
    }
  );
  assert.throws(
    () => validateAccountInput({ code: "4010", name: "Revenue", type: "revenue", dataset: "demo" }),
    AccountingValidationError
  );
});

test("chart of accounts status accepts only an explicit boolean active flag", () => {
  assert.equal(validateAccountStatusInput({ isActive: false }), false);
  assert.equal(validateAccountStatusInput({ isActive: true }), true);
  assert.throws(() => validateAccountStatusInput({ isActive: "false" }), AccountingValidationError);
  assert.throws(() => validateAccountStatusInput({ isActive: false, code: "5200" }), AccountingValidationError);
});

test("journal drafts validate centavo lines and posted totals must balance", async () => {
  const debitAccountId = new mongoose.Types.ObjectId().toString();
  const creditAccountId = new mongoose.Types.ObjectId().toString();
  const draft = validateJournalEntryInput({
    entryDate: "2026-12-16",
    memo: "Sample rent payment",
    lines: [
      { accountId: debitAccountId, debitCents: 150000, creditCents: 0 },
      { accountId: creditAccountId, debitCents: 0, creditCents: 150000 }
    ]
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.dataset, "operational");
  assert.equal(draft.entryDate.toISOString(), "2026-12-15T16:00:00.000Z");
  assert.deepEqual(assertBalancedJournalLines(draft.lines), {
    debitCents: 150000,
    creditCents: 150000
  });

  const unbalanced = new JournalEntry({
    ...draft,
    status: "posted",
    postedAt: new Date(),
    lines: [
      { accountId: debitAccountId, debitCents: 150000 },
      { accountId: creditAccountId, creditCents: 149999 }
    ]
  });
  await assert.rejects(unbalanced.validate(), (error) => Boolean(error.errors.lines));
  assert.throws(
    () => validateJournalEntryInput({
      entryDate: "2026-02-30",
      memo: "Invalid date",
      lines: [
        { accountId: debitAccountId, debitCents: 1 },
        { accountId: creditAccountId, creditCents: 1 }
      ]
    }),
    AccountingValidationError
  );
});
