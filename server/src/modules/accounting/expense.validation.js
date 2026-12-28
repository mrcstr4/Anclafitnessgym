import mongoose from "mongoose";
import { AccountingValidationError } from "./accounting.validation.js";

const EXPENSE_FIELDS = new Set([
  "expenseDate",
  "description",
  "vendor",
  "amountCents",
  "expenseAccountId",
  "creditAccountId"
]);
const SCHEDULE_FIELDS = new Set([
  "description",
  "vendor",
  "amountCents",
  "expenseAccountId",
  "creditAccountId",
  "startMonth",
  "dayOfMonth"
]);
const CATEGORY_FIELDS = new Set(["name", "description"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownFields(value, allowed, label) {
  if (Object.keys(value).some((field) => !allowed.has(field))) {
    throw new AccountingValidationError(`${label} contains an unsupported field.`);
  }
}

function text(value, field, maxLength, required = false) {
  if (typeof value !== "string") {
    if (required) throw new AccountingValidationError(`${field} is required.`);
    return "";
  }
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > maxLength) {
    throw new AccountingValidationError(`${field} must contain ${required ? "1–" : "at most "}${maxLength} characters.`);
  }
  return normalized;
}

function amount(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AccountingValidationError("Amount must be a positive whole number of centavos.");
  }
  return value;
}

function accountId(value, field) {
  if (!mongoose.isValidObjectId(value)) {
    throw new AccountingValidationError(`${field} must be a valid account ID.`);
  }
  return value;
}

export function parseExpenseDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AccountingValidationError("Expense date must use YYYY-MM-DD.");
  }
  const calendarDate = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) {
    throw new AccountingValidationError("Expense date is not a valid calendar date.");
  }
  return new Date(`${value}T00:00:00+08:00`);
}

function validateMonth(value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new AccountingValidationError("Start month must use YYYY-MM.");
  }
  const year = Number(value.slice(0, 4));
  if (year < 2000 || year > 9999) {
    throw new AccountingValidationError("Start month must use a year from 2000 to 9999.");
  }
  return value;
}

export function validateExpenseInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid expense.");
  rejectUnknownFields(input, EXPENSE_FIELDS, "Expense");
  return {
    expenseDate: parseExpenseDate(input.expenseDate),
    description: text(input.description, "Description", 200, true),
    vendor: text(input.vendor ?? "", "Vendor", 120),
    amountCents: amount(input.amountCents),
    expenseAccountId: accountId(input.expenseAccountId, "Expense category"),
    creditAccountId: accountId(input.creditAccountId, "Payment or liability account")
  };
}

export function validateExpenseCategoryInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid expense category.");
  rejectUnknownFields(input, CATEGORY_FIELDS, "Expense category");
  return {
    name: text(input.name, "Category name", 120, true),
    description: text(input.description ?? "", "Description", 300)
  };
}

export function validateRecurringExpenseInput(input) {
  if (!isPlainObject(input)) throw new AccountingValidationError("Provide a valid recurring expense.");
  rejectUnknownFields(input, SCHEDULE_FIELDS, "Recurring expense");
  if (!Number.isSafeInteger(input.dayOfMonth) || input.dayOfMonth < 1 || input.dayOfMonth > 28) {
    throw new AccountingValidationError("Day of month must be between 1 and 28.");
  }
  return {
    description: text(input.description, "Description", 200, true),
    vendor: text(input.vendor ?? "", "Vendor", 120),
    amountCents: amount(input.amountCents),
    expenseAccountId: accountId(input.expenseAccountId, "Expense category"),
    creditAccountId: accountId(input.creditAccountId, "Payment or liability account"),
    startMonth: validateMonth(input.startMonth),
    dayOfMonth: input.dayOfMonth
  };
}

export function validateRecurringExpenseMonth(value) {
  return validateMonth(value);
}

export function validateRecurringExpenseStatus(input) {
  if (!isPlainObject(input) || Object.keys(input).some((field) => field !== "isActive")
    || typeof input.isActive !== "boolean") {
    throw new AccountingValidationError("Provide only an active or paused status.");
  }
  return input.isActive;
}
