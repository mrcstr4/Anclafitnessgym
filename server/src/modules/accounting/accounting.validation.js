import mongoose from "mongoose";

const ACCOUNT_TYPES = new Set(["asset", "liability", "equity", "revenue", "expense"]);
const JOURNAL_FIELDS = new Set(["entryDate", "memo", "lines"]);
const LINE_FIELDS = new Set(["accountId", "description", "debitCents", "creditCents"]);

export class AccountingValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AccountingValidationError";
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownFields(value, allowedFields, label) {
  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    throw new AccountingValidationError(`${label} contains an unsupported field.`);
  }
}

function parseAmount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AccountingValidationError(`${field} must be a non-negative whole number of centavos.`);
  }
  return value;
}

export function validateAccountInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid account.");
  const allowedFields = new Set(["code", "name", "type", "description"]);
  rejectUnknownFields(input, allowedFields, "Account");

  const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const type = typeof input.type === "string" ? input.type : "";
  const description = input.description === undefined ? "" : input.description;

  if (!/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(code)) {
    throw new AccountingValidationError("Account code must be 2–20 letters, numbers, dashes, or underscores.");
  }
  if (!name || name.length > 120) {
    throw new AccountingValidationError("Account name must contain 1–120 characters.");
  }
  if (!ACCOUNT_TYPES.has(type)) {
    throw new AccountingValidationError("Choose a valid account type.");
  }
  if (typeof description !== "string" || description.length > 300) {
    throw new AccountingValidationError("Account description must be at most 300 characters.");
  }

  return { code, name, type, description: description.trim(), dataset: "operational" };
}

export function validateAccountStatusInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid account status.");
  rejectUnknownFields(input, new Set(["isActive"]), "Account status");
  if (typeof input.isActive !== "boolean") {
    throw new AccountingValidationError("Account status must be active or inactive.");
  }
  return input.isActive;
}

export function parseBusinessDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AccountingValidationError("Entry date must use YYYY-MM-DD.");
  }
  const calendarDate = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) {
    throw new AccountingValidationError("Entry date is not a valid calendar date.");
  }
  return new Date(`${value}T00:00:00+08:00`);
}

export function validateJournalEntryInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid journal entry.");
  rejectUnknownFields(input, JOURNAL_FIELDS, "Journal entry");

  const memo = typeof input.memo === "string" ? input.memo.trim() : "";
  if (!memo || memo.length > 500) {
    throw new AccountingValidationError("Memo must contain 1–500 characters.");
  }
  if (!Array.isArray(input.lines) || input.lines.length < 2 || input.lines.length > 100) {
    throw new AccountingValidationError("A journal entry must contain between 2 and 100 lines.");
  }

  const lines = input.lines.map((line) => {
    if (!isPlainObject(line)) throw new AccountingValidationError("Each journal line must be an object.");
    rejectUnknownFields(line, LINE_FIELDS, "Journal line");
    if (!mongoose.isValidObjectId(line.accountId)) {
      throw new AccountingValidationError("Each journal line must select a valid account.");
    }
    const description = line.description === undefined ? "" : line.description;
    if (typeof description !== "string" || description.length > 200) {
      throw new AccountingValidationError("Journal line descriptions must be at most 200 characters.");
    }
    const debitCents = parseAmount(line.debitCents ?? 0, "Debit");
    const creditCents = parseAmount(line.creditCents ?? 0, "Credit");
    if ((debitCents > 0) === (creditCents > 0)) {
      throw new AccountingValidationError("Each journal line must contain either a debit or a credit.");
    }
    return {
      accountId: line.accountId,
      description: description.trim(),
      debitCents,
      creditCents
    };
  });

  return {
    entryDate: parseBusinessDate(input.entryDate),
    memo,
    lines,
    status: "draft",
    source: "manual",
    dataset: "operational"
  };
}

export function assertBalancedJournalLines(lines) {
  const totals = lines.reduce((result, line) => {
    result.debitCents += line.debitCents;
    result.creditCents += line.creditCents;
    return result;
  }, { debitCents: 0, creditCents: 0 });

  if (!Number.isSafeInteger(totals.debitCents) || !Number.isSafeInteger(totals.creditCents)
    || totals.debitCents <= 0 || totals.debitCents !== totals.creditCents) {
    throw new AccountingValidationError("Journal entry debits and credits must balance to a positive amount.");
  }
  return totals;
}
