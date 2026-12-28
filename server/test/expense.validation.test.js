import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AccountingValidationError } from "../src/modules/accounting/accounting.validation.js";
import {
  parseExpenseDate,
  validateExpenseCategoryInput,
  validateExpenseInput,
  validateRecurringExpenseInput,
  validateRecurringExpenseMonth,
  validateRecurringExpenseStatus
} from "../src/modules/accounting/expense.validation.js";
import {
  parseExpenseReceipt,
  toExpenseReceiptBuffer
} from "../src/modules/accounting/expenseUpload.js";

test("one-time expenses validate business date, centavos, and account IDs", () => {
  const expense = validateExpenseInput({
    expenseDate: "2026-12-16",
    description: "Electric bill",
    vendor: "Utility provider",
    amountCents: 125050,
    expenseAccountId: new mongoose.Types.ObjectId().toString(),
    creditAccountId: new mongoose.Types.ObjectId().toString()
  });
  assert.equal(expense.expenseDate.toISOString(), "2026-12-15T16:00:00.000Z");
  assert.equal(expense.amountCents, 125050);
  assert.throws(() => parseExpenseDate("2026-02-30"), AccountingValidationError);
  assert.throws(
    () => validateExpenseInput({
      expenseDate: "2026-12-16",
      description: "Invalid amount",
      amountCents: 0,
      expenseAccountId: new mongoose.Types.ObjectId().toString(),
      creditAccountId: new mongoose.Types.ObjectId().toString()
    }),
    /positive whole number/
  );
});

test("recurring expenses validate month range, review day, and strict status updates", () => {
  const schedule = validateRecurringExpenseInput({
    description: "Caretaker salary",
    amountCents: 2500000,
    expenseAccountId: new mongoose.Types.ObjectId().toString(),
    creditAccountId: new mongoose.Types.ObjectId().toString(),
    startMonth: "2026-12",
    dayOfMonth: 28
  });
  assert.equal(schedule.startMonth, "2026-12");
  assert.equal(schedule.dayOfMonth, 28);
  assert.throws(() => validateRecurringExpenseMonth("2026-13"), AccountingValidationError);
  assert.throws(
    () => validateRecurringExpenseInput({
      description: "Invalid schedule",
      amountCents: 100,
      expenseAccountId: new mongoose.Types.ObjectId().toString(),
      creditAccountId: new mongoose.Types.ObjectId().toString(),
      startMonth: "2026-12",
      dayOfMonth: 29
    }),
    /between 1 and 28/
  );
  assert.equal(validateRecurringExpenseStatus({ isActive: false }), false);
  assert.throws(() => validateRecurringExpenseStatus({ isActive: false, other: true }), AccountingValidationError);
});

test("custom expense categories accept only a name and optional description", () => {
  assert.deepEqual(
    validateExpenseCategoryInput({ name: "  Licenses  ", description: "Annual permits" }),
    { name: "Licenses", description: "Annual permits" }
  );
  assert.throws(
    () => validateExpenseCategoryInput({ name: "Invalid", type: "revenue" }),
    AccountingValidationError
  );
});

test("receipt content is signature-checked before storage", () => {
  const validPdf = parseExpenseReceipt({
    mimetype: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 receipt")
  });
  assert.equal(validPdf.contentType, "application/pdf");
  assert.deepEqual(toExpenseReceiptBuffer({ buffer: Buffer.from("data"), position: 4 }), Buffer.from("data"));
  assert.throws(() => toExpenseReceiptBuffer({ buffer: Buffer.from("data"), position: 5 }), /unsupported binary format/);
  assert.throws(
    () => parseExpenseReceipt({ mimetype: "image/png", buffer: Buffer.from("not an image") }),
    /does not match/
  );
});
