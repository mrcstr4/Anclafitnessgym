import { AccountingPeriod } from "../../models/AccountingPeriod.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { AccountingValidationError } from "./accounting.validation.js";

export class AccountingPeriodError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function parseAccountingMonth(value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new AccountingValidationError("Accounting month must use YYYY-MM.");
  }
  const [year, month] = value.split("-").map(Number);
  if (year < 2000 || year > 9999) {
    throw new AccountingValidationError("Accounting year must be between 2000 and 9999.");
  }
  return { year, month };
}

export function getManilaMonthBounds(year, month) {
  if (!Number.isInteger(year) || year < 2000 || year > 9999
    || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new AccountingValidationError("Provide a valid accounting year and month.");
  }
  const startAt = new Date(Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000);
  const endBefore = new Date(Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000);
  return { startAt, endBefore };
}

function getManilaMonth(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "numeric"
  }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year").value),
    month: Number(parts.find((part) => part.type === "month").value)
  };
}

export async function assertAndTouchOpenAccountingPeriod(entryDate, session) {
  if (!(entryDate instanceof Date) || Number.isNaN(entryDate.getTime())) {
    throw new TypeError("Accounting period checks require a valid entry date.");
  }
  if (!session) {
    throw new TypeError("Accounting period checks must run in a database transaction.");
  }

  const { year, month } = getManilaMonth(entryDate);
  const period = await AccountingPeriod.findOneAndUpdate(
    { year, month },
    { $setOnInsert: { year, month, status: "open" } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session }
  );
  if (period.status === "closed") {
    throw new AccountingPeriodError(409, "ACCOUNTING_PERIOD_CLOSED", "This accounting period is closed. Post corrections in an open period.");
  }
  const touch = await AccountingPeriod.updateOne(
    { _id: period._id, status: "open" },
    { $inc: { lockVersion: 1 } },
    { session }
  );
  if (touch.modifiedCount !== 1) {
    throw new AccountingPeriodError(409, "ACCOUNTING_PERIOD_CLOSED", "This accounting period is closed. Post corrections in an open period.");
  }
  return period;
}

export async function closeAccountingPeriod({ month: monthValue, adminId, now = new Date() }) {
  const { year, month } = parseAccountingMonth(monthValue);
  const currentMonth = getManilaMonth(now);
  if (year > currentMonth.year || (year === currentMonth.year && month >= currentMonth.month)) {
    throw new AccountingPeriodError(400, "ACCOUNTING_PERIOD_NOT_ENDED", "Only a month that has ended can be closed.");
  }
  const { startAt, endBefore } = getManilaMonthBounds(year, month);
  const session = await AccountingPeriod.startSession();
  let closedPeriod;

  try {
    await session.withTransaction(async () => {
      const period = await AccountingPeriod.findOneAndUpdate(
        { year, month },
        { $setOnInsert: { year, month, status: "open" } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session }
      );
      if (period.status === "closed") {
        throw new AccountingPeriodError(409, "ACCOUNTING_PERIOD_ALREADY_CLOSED", "This accounting period is already closed.");
      }

      const draftCount = await JournalEntry.countDocuments({
        dataset: "operational",
        status: "draft",
        entryDate: { $gte: startAt, $lt: endBefore }
      }).session(session);
      if (draftCount > 0) {
        throw new AccountingPeriodError(
          409,
          "ACCOUNTING_PERIOD_HAS_DRAFTS",
          `Post or remove the ${draftCount} draft journal entr${draftCount === 1 ? "y" : "ies"} before closing this month.`
        );
      }

      closedPeriod = await AccountingPeriod.findOneAndUpdate(
        { _id: period._id, status: "open" },
        {
          $set: { status: "closed", closedAt: now, closedBy: adminId },
          $inc: { lockVersion: 1 }
        },
        { returnDocument: "after", runValidators: true, session }
      );
      if (!closedPeriod) {
        throw new AccountingPeriodError(409, "ACCOUNTING_PERIOD_ALREADY_CLOSED", "This accounting period is already closed.");
      }
    });
  } finally {
    await session.endSession();
  }

  return closedPeriod;
}

export async function listAccountingPeriods({ limit = 60 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 120) {
    throw new AccountingValidationError("Accounting period limit must be between 1 and 120.");
  }
  return AccountingPeriod.find()
    .sort({ year: -1, month: -1 })
    .limit(limit)
    .populate("closedBy", "fullName")
    .lean();
}
