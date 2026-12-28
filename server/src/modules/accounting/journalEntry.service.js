import mongoose from "mongoose";
import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { AccountingValidationError } from "./accounting.validation.js";
import { assertAndTouchOpenAccountingPeriod } from "./accountingPeriod.service.js";

export class JournalEntryOperationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function buildReversalLines(lines) {
  return lines.map((line) => ({
    accountId: line.accountId,
    description: line.description,
    debitCents: line.creditCents,
    creditCents: line.debitCents
  }));
}

export async function createOperationalDraft(input, createdBy) {
  const session = await JournalEntry.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      await assertAndTouchOpenAccountingPeriod(input.entryDate, session);
      const accountIds = [...new Set(input.lines.map((line) => line.accountId.toString()))];
      const accounts = await ChartOfAccount.find({
        _id: { $in: accountIds },
        dataset: "operational",
        isActive: true
      }).select("_id").session(session);
      if (accounts.length !== accountIds.length) {
        throw new JournalEntryOperationError(400, "INVALID_JOURNAL_ACCOUNT", "Every journal line must use an active operational account.");
      }
      [created] = await JournalEntry.create([{ ...input, createdBy }], { session });
    });
  } finally {
    await session.endSession();
  }
  await created.populate("lines.accountId", "code name type");
  return created;
}

export async function postOperationalDraft({ entryId, postedBy }) {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new JournalEntryOperationError(400, "INVALID_JOURNAL_ENTRY_ID", "Invalid journal entry ID.");
  }
  const session = await JournalEntry.startSession();
  let posted;
  try {
    await session.withTransaction(async () => {
      const entry = await JournalEntry.findOne({
        _id: entryId,
        dataset: "operational",
        status: "draft"
      }).populate("lines.accountId", "dataset isActive").session(session);
      if (!entry) {
        throw new JournalEntryOperationError(404, "DRAFT_NOT_FOUND", "Draft journal entry not found.");
      }
      if (entry.lines.some((line) => !line.accountId || line.accountId.dataset !== "operational" || !line.accountId.isActive)) {
        throw new JournalEntryOperationError(400, "INVALID_JOURNAL_ACCOUNT", "Every journal line must use an active operational account.");
      }
      await assertAndTouchOpenAccountingPeriod(entry.entryDate, session);
      const now = new Date();
      posted = await JournalEntry.findOneAndUpdate(
        { _id: entry._id, dataset: "operational", status: "draft" },
        { $set: { status: "posted", postedAt: now, postedBy } },
        { returnDocument: "after", runValidators: true, session }
      ).populate("lines.accountId", "code name type");
      if (!posted) {
        throw new JournalEntryOperationError(409, "JOURNAL_ENTRY_CHANGED", "This draft was changed or posted by another request.");
      }
    });
  } finally {
    await session.endSession();
  }
  return posted;
}

export async function reverseOperationalJournalEntry({ entryId, reason, adminId, now = new Date() }) {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new JournalEntryOperationError(400, "INVALID_JOURNAL_ENTRY_ID", "Invalid journal entry ID.");
  }
  const session = await JournalEntry.startSession();
  let reversal;
  try {
    await session.withTransaction(async () => {
      const original = await JournalEntry.findOne({
        _id: entryId,
        dataset: "operational",
        status: "posted"
      }).session(session);
      if (!original) {
        throw new JournalEntryOperationError(404, "POSTED_ENTRY_NOT_FOUND", "Posted operational journal entry not found.");
      }
      if (original.source === "reversal" || original.reversalOf) {
        throw new JournalEntryOperationError(400, "CANNOT_REVERSE_REVERSAL", "A reversal entry cannot itself be reversed.");
      }
      const existingReversal = await JournalEntry.findOne({
        dataset: "operational",
        reversalOf: original._id
      }).session(session);
      if (existingReversal) {
        throw new JournalEntryOperationError(409, "ENTRY_ALREADY_REVERSED", "This journal entry already has a reversal.");
      }

      await assertAndTouchOpenAccountingPeriod(now, session);
      const lines = buildReversalLines(original.lines);
      [reversal] = await JournalEntry.create([{
        entryDate: now,
        memo: `Reversal of ${original.memo}: ${reason}`,
        lines,
        status: "posted",
        source: "reversal",
        dataset: "operational",
        reversalOf: original._id,
        createdBy: adminId,
        postedBy: adminId,
        postedAt: now
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  await reversal.populate("lines.accountId", "code name type");
  return reversal;
}

export function validateReversalReason(value) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 400) {
    throw new AccountingValidationError("Reversal reason must contain 1–400 characters.");
  }
  return value.trim();
}

export function accountingPeriodRef(period) {
  return {
    id: period._id.toString(),
    year: period.year,
    month: period.month,
    status: period.status,
    closedAt: period.closedAt,
    closedBy: period.closedBy
      ? { id: period.closedBy._id.toString(), fullName: period.closedBy.fullName }
      : null
  };
}
