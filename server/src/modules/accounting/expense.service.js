import mongoose from "mongoose";
import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { Expense } from "../../models/Expense.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { RecurringExpenseSchedule } from "../../models/RecurringExpenseSchedule.js";
import { EXPENSE_DEFAULT_ACCOUNTS } from "./accounting.defaults.js";
import { assertAndTouchOpenAccountingPeriod } from "./accountingPeriod.service.js";
import {
  JournalEntryOperationError,
  postOperationalDraft
} from "./journalEntry.service.js";
import { validateRecurringExpenseMonth } from "./expense.validation.js";

export class ExpenseOperationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function ensureDefaultAccounts(session) {
  for (const definition of EXPENSE_DEFAULT_ACCOUNTS) {
    const account = await ChartOfAccount.findOneAndUpdate(
      { dataset: "operational", code: definition.code },
      { $setOnInsert: definition },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session }
    );
    if (!account || account.type !== definition.type || !account.isActive) {
      throw new ExpenseOperationError(409, "DEFAULT_ACCOUNT_UNAVAILABLE", `Accounting account ${definition.code} is unavailable or has the wrong type.`);
    }
  }
}

async function validateExpenseAccounts({ expenseAccountId, creditAccountId }, session) {
  const accounts = await ChartOfAccount.find({
    _id: { $in: [expenseAccountId, creditAccountId] },
    dataset: "operational",
    isActive: true
  }).session(session);
  const expenseAccount = accounts.find((account) => account._id.equals(expenseAccountId));
  const creditAccount = accounts.find((account) => account._id.equals(creditAccountId));
  if (!expenseAccount || expenseAccount.type !== "expense") {
    throw new ExpenseOperationError(400, "INVALID_EXPENSE_CATEGORY", "Choose an active expense category.");
  }
  if (!creditAccount || !["asset", "liability"].includes(creditAccount.type)) {
    throw new ExpenseOperationError(400, "INVALID_EXPENSE_CREDIT_ACCOUNT", "Choose an active cash, bank, or liability account.");
  }
  return { expenseAccount, creditAccount };
}

function makeExpenseJournalEntry({
  expenseDate,
  description,
  vendor,
  amountCents,
  expenseAccountId,
  creditAccountId,
  createdBy,
  sourceKey = null
}) {
  const memo = vendor ? `${description} — ${vendor}` : description;
  return {
    entryDate: expenseDate,
    memo,
    lines: [
      { accountId: expenseAccountId, description, debitCents: amountCents, creditCents: 0 },
      { accountId: creditAccountId, description: vendor ? `Paid to ${vendor}` : "Payment or liability", debitCents: 0, creditCents: amountCents }
    ],
    status: "draft",
    source: "expense",
    dataset: "operational",
    sourceKey,
    createdBy
  };
}

function manilaDate(year, month, day) {
  return new Date(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T00:00:00+08:00`);
}

function monthParts(month) {
  const [year, value] = month.split("-").map(Number);
  return { year, month: value };
}

export async function getExpenseOptions() {
  const session = await ChartOfAccount.startSession();
  try {
    await session.withTransaction(async () => ensureDefaultAccounts(session));
  } finally {
    await session.endSession();
  }
  const accounts = await ChartOfAccount.find({
    dataset: "operational",
    isActive: true,
    type: { $in: ["expense", "asset", "liability"] }
  }).sort({ code: 1 }).lean();
  return {
    expenseCategories: accounts.filter((account) => account.type === "expense").map(accountRef),
    creditAccounts: accounts.filter((account) => ["asset", "liability"].includes(account.type)).map(accountRef)
  };
}

export async function createExpenseCategory({ name, description }) {
  const [existingCodes, existingCategories] = await Promise.all([
    ChartOfAccount.find({
      dataset: "operational",
      code: { $regex: /^5[1-9]\d\d$/ }
    }).select("code").lean(),
    ChartOfAccount.find({ dataset: "operational", type: "expense" }).select("name").lean()
  ]);
  if (existingCategories.some((category) => category.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new ExpenseOperationError(409, "EXPENSE_CATEGORY_EXISTS", "An expense category with that name already exists.");
  }
  const usedCodes = new Set(existingCodes.map((account) => account.code));
  let code = null;
  for (let value = 5100; value <= 5999; value += 1) {
    const candidate = String(value);
    if (!usedCodes.has(candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new ExpenseOperationError(409, "EXPENSE_CATEGORY_LIMIT", "No more expense category codes are available.");
  }
  try {
    const account = await ChartOfAccount.create({
      code,
      name,
      description,
      type: "expense",
      dataset: "operational"
    });
    return accountRef(account);
  } catch (error) {
    if (error.code === 11000) {
      throw new ExpenseOperationError(409, "EXPENSE_CATEGORY_CODE_CONFLICT", "Another expense category was added at the same time. Refresh and try again.");
    }
    throw error;
  }
}

function accountRef(account) {
  return {
    id: account._id.toString(),
    code: account.code,
    name: account.name,
    type: account.type
  };
}

export function expenseRef(expense) {
  const entry = expense.journalEntryId && typeof expense.journalEntryId === "object"
    ? expense.journalEntryId
    : null;
  const schedule = expense.recurringScheduleId && typeof expense.recurringScheduleId === "object"
    ? expense.recurringScheduleId
    : null;
  if (!entry || !["draft", "posted"].includes(entry.status)) {
    throw new TypeError("Expense record is missing its valid journal entry.");
  }
  if (!expense.expenseAccountId || !expense.creditAccountId) {
    throw new TypeError("Expense record is missing an accounting account.");
  }
  return {
    id: expense._id.toString(),
    expenseDate: expense.expenseDate,
    description: expense.description,
    vendor: expense.vendor,
    amountCents: expense.amountCents,
    status: entry.status,
    journalEntryId: entry?._id?.toString() || expense.journalEntryId?.toString() || null,
    expenseAccount: expense.expenseAccountId ? accountRef(expense.expenseAccountId) : null,
    creditAccount: expense.creditAccountId ? accountRef(expense.creditAccountId) : null,
    recurringScheduleId: schedule?._id?.toString() || expense.recurringScheduleId?.toString() || null,
    scheduledMonth: expense.scheduledMonth,
    hasReceipt: Boolean(expense.receipt?.data),
    receiptUrl: expense.receipt?.data ? `/api/v1/admin/accounting/expenses/${expense._id}/receipt` : null
  };
}

export async function createExpense(input, { createdBy, receipt = null }) {
  const session = await Expense.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      await assertAndTouchOpenAccountingPeriod(input.expenseDate, session);
      await validateExpenseAccounts(input, session);
      const [entry] = await JournalEntry.create([
        makeExpenseJournalEntry({ ...input, createdBy })
      ], { session });
      [created] = await Expense.create([{
        ...input,
        journalEntryId: entry._id,
        receipt
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  await created.populate("expenseAccountId", "code name type");
  await created.populate("creditAccountId", "code name type");
  await created.populate("journalEntryId", "status");
  return expenseRef(created);
}

export async function listExpenses({ from, to, limit = 100 } = {}) {
  const filter = {};
  if (from) filter.expenseDate = { $gte: from };
  if (to) {
    filter.expenseDate = { ...(filter.expenseDate || {}), $lt: to };
  }
  const expenses = await Expense.find(filter)
    .sort({ expenseDate: -1, createdAt: -1 })
    .limit(limit)
    .populate("expenseAccountId", "code name type")
    .populate("creditAccountId", "code name type")
    .populate("journalEntryId", "status")
    .populate("recurringScheduleId", "description")
    .lean();
  return expenses.map(expenseRef);
}

export async function postExpenseDraft({ expenseId, postedBy }) {
  if (!mongoose.isValidObjectId(expenseId)) {
    throw new ExpenseOperationError(400, "INVALID_EXPENSE_ID", "Invalid expense ID.");
  }
  const expense = await Expense.findById(expenseId).populate("journalEntryId", "status source dataset");
  if (!expense) throw new ExpenseOperationError(404, "EXPENSE_NOT_FOUND", "Expense record not found.");
  if (expense.journalEntryId?.source !== "expense" || expense.journalEntryId?.dataset !== "operational") {
    throw new ExpenseOperationError(409, "INVALID_EXPENSE_ENTRY", "Expense is not linked to an operational expense journal entry.");
  }
  if (expense.journalEntryId.status !== "draft") {
    throw new ExpenseOperationError(409, "EXPENSE_ALREADY_POSTED", "This expense has already been posted.");
  }
  return postOperationalDraft({ entryId: expense.journalEntryId._id, postedBy });
}

export async function cancelExpenseDraft(expenseId) {
  if (!mongoose.isValidObjectId(expenseId)) {
    throw new ExpenseOperationError(400, "INVALID_EXPENSE_ID", "Invalid expense ID.");
  }
  const session = await Expense.startSession();
  try {
    await session.withTransaction(async () => {
      const expense = await Expense.findById(expenseId).session(session);
      if (!expense) throw new ExpenseOperationError(404, "EXPENSE_NOT_FOUND", "Expense record not found.");
      const entry = await JournalEntry.findOne({
        _id: expense.journalEntryId,
        dataset: "operational",
        source: "expense",
        status: "draft"
      }).session(session);
      if (!entry) {
        throw new ExpenseOperationError(409, "EXPENSE_NOT_DRAFT", "Only an unposted expense draft can be cancelled.");
      }
      const removedEntry = await JournalEntry.deleteOne({
        _id: entry._id,
        dataset: "operational",
        source: "expense",
        status: "draft"
      }, { session });
      if (removedEntry.deletedCount !== 1) {
        throw new ExpenseOperationError(409, "EXPENSE_NOT_DRAFT", "The expense was posted or changed before it could be cancelled.");
      }
      await Expense.deleteOne({ _id: expense._id }, { session });
    });
  } finally {
    await session.endSession();
  }
}

export async function attachExpenseReceipt(expenseId, receipt) {
  if (!mongoose.isValidObjectId(expenseId)) {
    throw new ExpenseOperationError(400, "INVALID_EXPENSE_ID", "Invalid expense ID.");
  }
  if (!receipt) throw new ExpenseOperationError(400, "RECEIPT_REQUIRED", "Choose a receipt file to upload.");
  const expense = await Expense.findByIdAndUpdate(
    expenseId,
    { $set: { receipt } },
    { returnDocument: "after", runValidators: true }
  )
    .populate("expenseAccountId", "code name type")
    .populate("creditAccountId", "code name type")
    .populate("journalEntryId", "status");
  if (!expense) throw new ExpenseOperationError(404, "EXPENSE_NOT_FOUND", "Expense record not found.");
  return expenseRef(expense);
}

export async function createRecurringExpenseSchedule(input, createdBy) {
  const session = await RecurringExpenseSchedule.startSession();
  let schedule;
  try {
    await session.withTransaction(async () => {
      await validateExpenseAccounts(input, session);
      [schedule] = await RecurringExpenseSchedule.create([{ ...input, createdBy }], { session });
    });
  } finally {
    await session.endSession();
  }
  return schedule;
}

export async function listRecurringExpenseSchedules() {
  const schedules = await RecurringExpenseSchedule.find()
    .sort({ isActive: -1, startMonth: 1, description: 1 })
    .populate("expenseAccountId", "code name type")
    .populate("creditAccountId", "code name type")
    .lean();
  return schedules.map((schedule) => ({
    id: schedule._id.toString(),
    description: schedule.description,
    vendor: schedule.vendor,
    amountCents: schedule.amountCents,
    expenseAccount: accountRef(schedule.expenseAccountId),
    creditAccount: accountRef(schedule.creditAccountId),
    startMonth: schedule.startMonth,
    dayOfMonth: schedule.dayOfMonth,
    isActive: schedule.isActive
  }));
}

export async function setRecurringExpenseScheduleStatus(scheduleId, isActive) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new ExpenseOperationError(400, "INVALID_SCHEDULE_ID", "Invalid recurring expense schedule ID.");
  }
  const schedule = await RecurringExpenseSchedule.findByIdAndUpdate(
    scheduleId,
    { $set: { isActive } },
    { returnDocument: "after", runValidators: true }
  );
  if (!schedule) throw new ExpenseOperationError(404, "SCHEDULE_NOT_FOUND", "Recurring expense schedule not found.");
  return schedule;
}

export async function generateRecurringExpenseDrafts(monthValue, createdBy) {
  const month = validateRecurringExpenseMonth(monthValue);
  const { year, month: monthNumber } = monthParts(month);
  const session = await Expense.startSession();
  const createdIds = [];
  try {
    await session.withTransaction(async () => {
      const schedules = await RecurringExpenseSchedule.find({
        isActive: true,
        startMonth: { $lte: month }
      }).session(session).lean();
      if (!schedules.length) return;
      const date = manilaDate(year, monthNumber, 1);
      await assertAndTouchOpenAccountingPeriod(date, session);
      for (const schedule of schedules) {
        const sourceKey = `recurring-expense:${schedule._id.toString()}:${month}`;
        const existing = await Expense.findOne({
          recurringScheduleId: schedule._id,
          scheduledMonth: month
        }).session(session);
        if (existing) continue;

        await validateExpenseAccounts(schedule, session);
        const expenseDate = manilaDate(year, monthNumber, schedule.dayOfMonth);
        const [entry] = await JournalEntry.create([
          makeExpenseJournalEntry({
            ...schedule,
            expenseDate,
            createdBy,
            sourceKey
          })
        ], { session });
        const [expense] = await Expense.create([{
          expenseDate,
          description: schedule.description,
          vendor: schedule.vendor,
          amountCents: schedule.amountCents,
          expenseAccountId: schedule.expenseAccountId,
          creditAccountId: schedule.creditAccountId,
          journalEntryId: entry._id,
          recurringScheduleId: schedule._id,
          scheduledMonth: month
        }], { session });
        createdIds.push(expense._id);
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new JournalEntryOperationError(409, "RECURRING_DRAFT_CONFLICT", "A recurring expense draft was generated by another request. Refresh the expense list.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return Expense.find({ _id: { $in: createdIds } })
    .populate("expenseAccountId", "code name type")
    .populate("creditAccountId", "code name type")
    .populate("journalEntryId", "status")
    .lean()
    .then((expenses) => expenses.map(expenseRef));
}
