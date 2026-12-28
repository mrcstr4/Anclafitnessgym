import { Router } from "express";
import mongoose from "mongoose";
import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { Expense } from "../../models/Expense.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { RecurringExpenseSchedule } from "../../models/RecurringExpenseSchedule.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import { REQUIRED_OPERATIONAL_ACCOUNT_CODES } from "./accounting.defaults.js";
import {
  AccountingPeriodError,
  closeAccountingPeriod,
  listAccountingPeriods
} from "./accountingPeriod.service.js";
import {
  AccountingValidationError,
  validateAccountInput,
  validateAccountStatusInput,
  validateJournalEntryInput
} from "./accounting.validation.js";
import {
  validateCapitalContributionInput,
  validateFixedAssetInput,
  validateLiabilityTransactionInput,
  validateOpeningBalancesInput
} from "./finance.validation.js";
import {
  parseExpenseDate,
  validateExpenseCategoryInput,
  validateExpenseInput,
  validateRecurringExpenseInput,
  validateRecurringExpenseMonth,
  validateRecurringExpenseStatus
} from "./expense.validation.js";
import {
  parseExpenseReceipt,
  receiveExpenseReceipt,
  toExpenseReceiptBuffer
} from "./expenseUpload.js";
import {
  attachExpenseReceipt,
  cancelExpenseDraft,
  createExpense,
  createExpenseCategory,
  createRecurringExpenseSchedule,
  ExpenseOperationError,
  generateRecurringExpenseDrafts,
  getExpenseOptions,
  listExpenses,
  listRecurringExpenseSchedules,
  postExpenseDraft,
  setRecurringExpenseScheduleStatus
} from "./expense.service.js";
import {
  cancelFinanceDraft,
  createCapitalContribution,
  createFixedAsset,
  createLiabilityTransaction,
  createOpeningBalances,
  FinanceOperationError,
  getFinanceOverview,
  listFinanceEntries,
  listFixedAssets
} from "./finance.service.js";
import {
  accountingPeriodRef,
  JournalEntryOperationError,
  createOperationalDraft,
  postOperationalDraft,
  reverseOperationalJournalEntry,
  validateReversalReason
} from "./journalEntry.service.js";

function parseDataset(value, nodeEnv) {
  if (value === undefined || value === "operational") return "operational";
  if (value === "demo" && nodeEnv !== "production") return "demo";
  if (value === "demo") throw new AccountingValidationError("Demo accounting data is disabled in production.");
  throw new AccountingValidationError("Dataset must be operational or demo.");
}

function accountResponse(account) {
  return {
    id: account._id.toString(),
    code: account.code,
    name: account.name,
    type: account.type,
    description: account.description,
    isActive: account.isActive,
    canDeactivate: !REQUIRED_OPERATIONAL_ACCOUNT_CODES.has(account.code),
    dataset: account.dataset
  };
}

function journalEntryResponse(entry) {
  const reversalOf = entry.reversalOf?._id || entry.reversalOf;
  return {
    id: entry._id.toString(),
    entryDate: entry.entryDate,
    memo: entry.memo,
    status: entry.status,
    source: entry.source,
    dataset: entry.dataset,
    postedAt: entry.postedAt,
    reversalOf: reversalOf?.toString() || null,
    lines: entry.lines.map((line) => ({
      account: line.accountId
        ? {
          id: line.accountId._id.toString(),
          code: line.accountId.code,
          name: line.accountId.name,
          type: line.accountId.type
        }
        : null,
      description: line.description,
      debitCents: line.debitCents,
      creditCents: line.creditCents
    }))
  };
}

function sendValidationError(error, res) {
  if (error instanceof AccountingValidationError || error.name === "ValidationError") {
    res.status(400).json({ error: { code: "INVALID_ACCOUNTING_INPUT", message: error.message } });
    return true;
  }
  return false;
}

function sendOperationError(error, res) {
  if (error instanceof AccountingPeriodError || error instanceof JournalEntryOperationError
    || error instanceof ExpenseOperationError || error instanceof FinanceOperationError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return true;
  }
  if (error.code === 11000 && error.keyPattern?.reversalOf) {
    res.status(409).json({ error: { code: "ENTRY_ALREADY_REVERSED", message: "This journal entry already has a reversal." } });
    return true;
  }
  if (error.code === 11000 && error.keyPattern?.sourceKey) {
    res.status(409).json({ error: { code: "OPENING_BALANCES_ALREADY_RECORDED", message: "Initial opening balances already exist." } });
    return true;
  }
  return sendValidationError(error, res);
}

export function createAccountingRoutes({ nodeEnv = "development" } = {}) {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get("/accounts", async (req, res, next) => {
    try {
      const dataset = parseDataset(req.query.dataset, nodeEnv);
      const accounts = await ChartOfAccount.find({ dataset }).sort({ code: 1 }).lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({ accounts: accounts.map(accountResponse) });
    } catch (error) {
      if (sendValidationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/accounts", async (req, res, next) => {
    try {
      const account = await ChartOfAccount.create(validateAccountInput(req.body));
      return res.status(201).json({ account: accountResponse(account) });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ error: { code: "ACCOUNT_CODE_EXISTS", message: "That account code already exists." } });
      }
      if (sendValidationError(error, res)) return;
      return next(error);
    }
  });

  router.patch("/accounts/:accountId", async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.accountId)) {
        throw new AccountingValidationError("Account ID is invalid.");
      }
      const isActive = validateAccountStatusInput(req.body);
      const account = await ChartOfAccount.findOne({
        _id: req.params.accountId,
        dataset: "operational"
      });
      if (!account) {
        return res.status(404).json({
          error: { code: "ACCOUNT_NOT_FOUND", message: "Operational chart-of-account record not found." }
        });
      }
      if (!isActive) {
        if (REQUIRED_OPERATIONAL_ACCOUNT_CODES.has(account.code)) {
          return res.status(409).json({
            error: { code: "ACCOUNT_REQUIRED", message: "This account is required by core finance and expense workflows." }
          });
        }
        const [hasDraftEntries, hasActiveSchedules] = await Promise.all([
          JournalEntry.exists({
            dataset: "operational",
            status: "draft",
            "lines.accountId": account._id
          }),
          RecurringExpenseSchedule.exists({
            isActive: true,
            $or: [
              { expenseAccountId: account._id },
              { creditAccountId: account._id }
            ]
          })
        ]);
        if (hasDraftEntries) {
          return res.status(409).json({
            error: { code: "ACCOUNT_HAS_DRAFT_ENTRIES", message: "Resolve draft journal entries using this account before deactivating it." }
          });
        }
        if (hasActiveSchedules) {
          return res.status(409).json({
            error: { code: "ACCOUNT_HAS_ACTIVE_SCHEDULES", message: "Pause recurring expense schedules using this account before deactivating it." }
          });
        }
      }
      const updatedAccount = await ChartOfAccount.findOneAndUpdate(
        { _id: req.params.accountId, dataset: "operational" },
        { $set: { isActive } },
        { returnDocument: "after", runValidators: true }
      );
      if (!updatedAccount) {
        return res.status(404).json({
          error: { code: "ACCOUNT_NOT_FOUND", message: "Operational chart-of-account record not found." }
        });
      }
      res.set("Cache-Control", "private, no-store");
      return res.json({ account: accountResponse(updatedAccount) });
    } catch (error) {
      if (sendValidationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/finance/overview", async (req, res, next) => {
    try {
      const overview = await getFinanceOverview();
      res.set("Cache-Control", "private, no-store");
      return res.json({ overview });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/finance/fixed-assets", async (req, res, next) => {
    try {
      const fixedAssets = await listFixedAssets();
      res.set("Cache-Control", "private, no-store");
      return res.json({ fixedAssets });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/finance/journal-entries", async (req, res, next) => {
    try {
      const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
      const entries = await listFinanceEntries(limit);
      res.set("Cache-Control", "private, no-store");
      return res.json({ journalEntries: entries.map(journalEntryResponse) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/finance/capital-contributions", async (req, res, next) => {
    try {
      const input = validateCapitalContributionInput({
        ...req.body,
        amountCents: Number(req.body?.amountCents)
      });
      const journalEntry = await createCapitalContribution(input, req.user._id);
      return res.status(201).json({ journalEntry: journalEntryResponse(journalEntry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/finance/fixed-assets", async (req, res, next) => {
    try {
      const input = validateFixedAssetInput({
        ...req.body,
        costCents: Number(req.body?.costCents)
      });
      const journalEntry = await createFixedAsset(input, req.user._id);
      return res.status(201).json({ journalEntry: journalEntryResponse(journalEntry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/finance/liabilities", async (req, res, next) => {
    try {
      const input = validateLiabilityTransactionInput({
        ...req.body,
        amountCents: Number(req.body?.amountCents)
      });
      const journalEntry = await createLiabilityTransaction(input, req.user._id);
      return res.status(201).json({ journalEntry: journalEntryResponse(journalEntry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/finance/opening-balances", async (req, res, next) => {
    try {
      const input = validateOpeningBalancesInput(req.body);
      const journalEntry = await createOpeningBalances(input, req.user._id);
      return res.status(201).json({ journalEntry: journalEntryResponse(journalEntry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.delete("/finance/journal-entries/:entryId/draft", async (req, res, next) => {
    try {
      await cancelFinanceDraft(req.params.entryId);
      return res.status(204).end();
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/expenses/options", async (req, res, next) => {
    try {
      const options = await getExpenseOptions();
      res.set("Cache-Control", "private, no-store");
      return res.json(options);
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/expenses/categories", async (req, res, next) => {
    try {
      const input = validateExpenseCategoryInput(req.body);
      const category = await createExpenseCategory(input);
      return res.status(201).json({ category });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/expenses", async (req, res, next) => {
    try {
      const allowed = new Set(["from", "to", "limit"]);
      if (Object.keys(req.query).some((field) => !allowed.has(field))) {
        throw new AccountingValidationError("Expense filters contain an unsupported field.");
      }
      const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
        throw new AccountingValidationError("Limit must be between 1 and 200.");
      }
      const from = req.query.from ? parseExpenseDate(req.query.from) : null;
      const to = req.query.to ? new Date(parseExpenseDate(req.query.to).getTime() + 24 * 60 * 60 * 1000) : null;
      if (from && to && from >= to) {
        throw new AccountingValidationError("Expense date range is invalid.");
      }
      const expenses = await listExpenses({ from, to, limit });
      res.set("Cache-Control", "private, no-store");
      return res.json({ expenses });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/expenses", receiveExpenseReceipt, async (req, res, next) => {
    try {
      const input = validateExpenseInput({
        ...req.body,
        amountCents: Number(req.body.amountCents)
      });
      const expense = await createExpense(input, {
        createdBy: req.user._id,
        receipt: parseExpenseReceipt(req.file)
      });
      return res.status(201).json({ expense });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/expenses/:expenseId/post", async (req, res, next) => {
    try {
      if (Object.keys(req.body || {}).length) {
        throw new AccountingValidationError("Posting an expense draft accepts no fields.");
      }
      const journalEntry = await postExpenseDraft({
        expenseId: req.params.expenseId,
        postedBy: req.user._id
      });
      return res.json({ journalEntry: journalEntryResponse(journalEntry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.delete("/expenses/:expenseId/draft", async (req, res, next) => {
    try {
      await cancelExpenseDraft(req.params.expenseId);
      return res.status(204).end();
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/expenses/:expenseId/receipt", receiveExpenseReceipt, async (req, res, next) => {
    try {
      const expense = await attachExpenseReceipt(
        req.params.expenseId,
        parseExpenseReceipt(req.file)
      );
      return res.json({ expense });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/expenses/:expenseId/receipt", async (req, res, next) => {
    try {
      if (!/^[a-f\d]{24}$/i.test(req.params.expenseId)) {
        throw new ExpenseOperationError(400, "INVALID_EXPENSE_ID", "Invalid expense ID.");
      }
      const expense = await Expense.findById(req.params.expenseId).select("receipt").lean();
      if (!expense) {
        throw new ExpenseOperationError(404, "EXPENSE_NOT_FOUND", "Expense record not found.");
      }
      if (!expense.receipt?.data) {
        throw new ExpenseOperationError(404, "RECEIPT_NOT_FOUND", "This expense has no receipt.");
      }
      const data = toExpenseReceiptBuffer(expense.receipt.data);
      res.set({
        "Cache-Control": "private, no-store",
        "Content-Type": expense.receipt.contentType,
        "Content-Length": String(data.length),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline"
      });
      return res.send(data);
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/recurring-expenses", async (req, res, next) => {
    try {
      const schedules = await listRecurringExpenseSchedules();
      res.set("Cache-Control", "private, no-store");
      return res.json({ schedules });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/recurring-expenses", async (req, res, next) => {
    try {
      const input = validateRecurringExpenseInput({
        ...req.body,
        amountCents: Number(req.body?.amountCents),
        dayOfMonth: Number(req.body?.dayOfMonth)
      });
      const schedule = await createRecurringExpenseSchedule(input, req.user._id);
      const schedules = await listRecurringExpenseSchedules();
      return res.status(201).json({
        schedule: schedules.find((item) => item.id === schedule._id.toString())
      });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.patch("/recurring-expenses/:scheduleId", async (req, res, next) => {
    try {
      const isActive = validateRecurringExpenseStatus(req.body);
      const schedule = await setRecurringExpenseScheduleStatus(req.params.scheduleId, isActive);
      return res.json({ schedule: { id: schedule._id.toString(), isActive: schedule.isActive } });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/recurring-expenses/generate-drafts", async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
        || Object.keys(req.body).some((field) => field !== "month")) {
        throw new AccountingValidationError("Provide only the month for draft generation.");
      }
      const month = validateRecurringExpenseMonth(req.body.month);
      const expenses = await generateRecurringExpenseDrafts(month, req.user._id);
      return res.status(201).json({ expenses, generatedCount: expenses.length });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/periods", async (req, res, next) => {
    try {
      const limit = req.query.limit === undefined ? 60 : Number(req.query.limit);
      const periods = await listAccountingPeriods({ limit });
      res.set("Cache-Control", "private, no-store");
      return res.json({ periods: periods.map(accountingPeriodRef) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/periods/close", async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
        || Object.keys(req.body).some((field) => field !== "month")) {
        throw new AccountingValidationError("Provide only the month to close.");
      }
      const period = await closeAccountingPeriod({
        month: req.body.month,
        adminId: req.user._id
      });
      await period.populate("closedBy", "fullName");
      return res.status(201).json({ period: accountingPeriodRef(period) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.get("/journal-entries", async (req, res, next) => {
    try {
      const dataset = parseDataset(req.query.dataset, nodeEnv);
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new AccountingValidationError("Limit must be between 1 and 100.");
      }
      const entries = await JournalEntry.find({ dataset })
        .sort({ entryDate: -1, createdAt: -1 })
        .limit(limit)
        .populate("lines.accountId", "code name type")
        .populate("reversalOf", "memo")
        .lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({ journalEntries: entries.map(journalEntryResponse) });
    } catch (error) {
      if (sendValidationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/journal-entries", async (req, res, next) => {
    try {
      const input = validateJournalEntryInput(req.body);
      const entry = await createOperationalDraft(input, req.user._id);
      return res.status(201).json({ journalEntry: journalEntryResponse(entry) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/journal-entries/:entryId/reverse", async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
        || Object.keys(req.body).some((field) => field !== "reason")) {
        throw new AccountingValidationError("Provide only a reversal reason.");
      }
      const reversal = await reverseOperationalJournalEntry({
        entryId: req.params.entryId,
        reason: validateReversalReason(req.body.reason),
        adminId: req.user._id
      });
      return res.status(201).json({ journalEntry: journalEntryResponse(reversal) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  router.post("/journal-entries/:entryId/post", async (req, res, next) => {
    try {
      const posted = await postOperationalDraft({
        entryId: req.params.entryId,
        postedBy: req.user._id
      });
      return res.json({ journalEntry: journalEntryResponse(posted) });
    } catch (error) {
      if (sendOperationError(error, res)) return;
      return next(error);
    }
  });

  return router;
}
