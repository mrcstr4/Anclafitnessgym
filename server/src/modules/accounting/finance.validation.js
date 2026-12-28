import mongoose from "mongoose";
import {
  AccountingValidationError,
  assertBalancedJournalLines,
  parseBusinessDate,
  validateJournalEntryInput
} from "./accounting.validation.js";

const CAPITAL_FIELDS = new Set(["entryDate", "description", "amountCents", "assetAccountId"]);
const ASSET_FIELDS = new Set([
  "purchaseDate",
  "name",
  "description",
  "costCents",
  "assetAccountId",
  "creditAccountId"
]);
const LIABILITY_FIELDS = new Set([
  "entryDate",
  "transactionType",
  "description",
  "amountCents",
  "liabilityAccountId",
  "assetAccountId"
]);
const OPENING_FIELDS = new Set(["entryDate", "lines"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownFields(value, allowedFields, label) {
  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    throw new AccountingValidationError(`${label} contains an unsupported field.`);
  }
}

function requiredText(value, field, maxLength) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > maxLength) {
    throw new AccountingValidationError(`${field} must contain 1–${maxLength} characters.`);
  }
  return normalized;
}

function optionalText(value, field, maxLength) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new AccountingValidationError(`${field} must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function positiveAmount(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AccountingValidationError("Amount must be a positive whole number of centavos.");
  }
  return value;
}

function objectId(value, field) {
  if (!mongoose.isValidObjectId(value)) {
    throw new AccountingValidationError(`${field} must be a valid account ID.`);
  }
  return value;
}

export function validateCapitalContributionInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid capital contribution.");
  rejectUnknownFields(input, CAPITAL_FIELDS, "Capital contribution");
  return {
    entryDate: parseBusinessDate(input.entryDate),
    description: requiredText(input.description, "Description", 200),
    amountCents: positiveAmount(input.amountCents),
    assetAccountId: objectId(input.assetAccountId, "Asset account")
  };
}

export function validateFixedAssetInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid fixed asset.");
  rejectUnknownFields(input, ASSET_FIELDS, "Fixed asset");
  return {
    purchaseDate: parseBusinessDate(input.purchaseDate),
    name: requiredText(input.name, "Asset name", 120),
    description: optionalText(input.description, "Description", 300),
    costCents: positiveAmount(input.costCents),
    assetAccountId: objectId(input.assetAccountId, "Fixed asset category"),
    creditAccountId: objectId(input.creditAccountId, "Funding or liability account")
  };
}

export function validateLiabilityTransactionInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid liability transaction.");
  rejectUnknownFields(input, LIABILITY_FIELDS, "Liability transaction");
  if (!["proceeds", "repayment"].includes(input.transactionType)) {
    throw new AccountingValidationError("Transaction type must be proceeds or repayment.");
  }
  return {
    entryDate: parseBusinessDate(input.entryDate),
    transactionType: input.transactionType,
    description: requiredText(input.description, "Description", 200),
    amountCents: positiveAmount(input.amountCents),
    liabilityAccountId: objectId(input.liabilityAccountId, "Liability account"),
    assetAccountId: objectId(input.assetAccountId, "Cash or bank account")
  };
}

export function validateOpeningBalancesInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide valid opening balances.");
  rejectUnknownFields(input, OPENING_FIELDS, "Opening balances");
  const entry = validateJournalEntryInput({
    entryDate: input.entryDate,
    memo: "Opening balances",
    lines: input.lines
  });
  assertBalancedJournalLines(entry.lines);
  return { entryDate: entry.entryDate, lines: entry.lines };
}
