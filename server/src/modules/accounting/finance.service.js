import mongoose from "mongoose";
import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { FixedAsset } from "../../models/FixedAsset.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { FINANCE_DEFAULT_ACCOUNTS } from "./accounting.defaults.js";
import { assertAndTouchOpenAccountingPeriod } from "./accountingPeriod.service.js";
import { AccountingValidationError } from "./accounting.validation.js";
import { JournalEntryOperationError } from "./journalEntry.service.js";

const OPENING_BALANCE_SOURCE_KEY = "initial-opening-balances";

export class FinanceOperationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function ensureDefaultAccounts(session) {
  for (const definition of FINANCE_DEFAULT_ACCOUNTS) {
    const account = await ChartOfAccount.findOneAndUpdate(
      { dataset: "operational", code: definition.code },
      { $setOnInsert: definition },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, session }
    );
    if (!account || account.type !== definition.type || !account.isActive) {
      throw new FinanceOperationError(409, "DEFAULT_ACCOUNT_UNAVAILABLE", `Accounting account ${definition.code} is unavailable or has the wrong type.`);
    }
  }
}

async function ensureAccountsOutsideTransaction() {
  const session = await ChartOfAccount.startSession();
  try {
    await session.withTransaction(async () => ensureDefaultAccounts(session));
  } finally {
    await session.endSession();
  }
}

function accountRef(account) {
  return {
    id: account._id.toString(),
    code: account.code,
    name: account.name,
    type: account.type,
    balanceCents: account.balanceCents ?? 0
  };
}

export function normalBalanceCents(account, totals = {}) {
  const debitCents = totals.debitCents || 0;
  const creditCents = totals.creditCents || 0;
  return account.type === "asset"
    ? debitCents - creditCents
    : creditCents - debitCents;
}

export function liabilityBalanceDateFilter(entryDate) {
  return { $lt: new Date(entryDate.getTime() + 24 * 60 * 60 * 1000) };
}

export async function getFinanceOverview() {
  await ensureAccountsOutsideTransaction();
  const asOf = new Date();
  const [accounts, balances, openingBalanceEntry] = await Promise.all([
    ChartOfAccount.find({
      dataset: "operational",
      isActive: true,
      type: { $in: ["asset", "liability", "equity"] }
    }).sort({ code: 1 }).lean(),
    JournalEntry.aggregate([
      {
        $match: {
          dataset: "operational",
          status: "posted",
          entryDate: { $lte: asOf }
        }
      },
      { $unwind: "$lines" },
      {
        $lookup: {
          from: ChartOfAccount.collection.name,
          localField: "lines.accountId",
          foreignField: "_id",
          as: "account"
        }
      },
      { $unwind: "$account" },
      {
        $match: {
          "account.dataset": "operational",
          "account.type": { $in: ["asset", "liability", "equity"] }
        }
      },
      {
        $group: {
          _id: "$lines.accountId",
          debitCents: { $sum: "$lines.debitCents" },
          creditCents: { $sum: "$lines.creditCents" }
        }
      }
    ]),
    JournalEntry.exists({
      dataset: "operational",
      source: "opening_balance",
      sourceKey: OPENING_BALANCE_SOURCE_KEY
    })
  ]);
  const balanceByAccount = new Map(balances.map((row) => [row._id.toString(), row]));
  const accountRows = accounts.map((account) => ({
    ...account,
    balanceCents: normalBalanceCents(account, balanceByAccount.get(account._id.toString()))
  }));
  const assets = accountRows.filter((account) => account.type === "asset");
  const liabilities = accountRows.filter((account) => account.type === "liability");
  const equity = accountRows.filter((account) => account.type === "equity");
  return {
    assetAccounts: assets.map(accountRef),
    cashAccounts: assets.filter((account) => /^10/.test(account.code)).map(accountRef),
    fixedAssetAccounts: assets.filter((account) => /^15/.test(account.code)).map(accountRef),
    liabilityAccounts: liabilities.map(accountRef),
    equityAccounts: equity.map(accountRef),
    openingBalanceAccounts: accountRows.map(accountRef),
    totals: {
      assetsCents: assets.reduce((sum, account) => sum + account.balanceCents, 0),
      liabilitiesCents: liabilities.reduce((sum, account) => sum + account.balanceCents, 0),
      equityCents: equity.reduce((sum, account) => sum + account.balanceCents, 0)
    },
    openingBalancesExists: Boolean(openingBalanceEntry)
  };
}

async function validateAccounts(accountIds, validate, session) {
  const uniqueIds = [...new Set(accountIds.map((id) => id.toString()))];
  const accounts = await ChartOfAccount.find({
    _id: { $in: uniqueIds },
    dataset: "operational",
    isActive: true
  }).select("_id code name type").session(session).lean();
  if (accounts.length !== uniqueIds.length) {
    throw new JournalEntryOperationError(400, "INVALID_FINANCIAL_ACCOUNT", "Choose active operational chart-of-account records.");
  }
  const accountById = new Map(accounts.map((account) => [account._id.toString(), account]));
  await validate(accountById, session);
  return accountById;
}

function makeLine(accountId, description, debitCents, creditCents) {
  return { accountId, description, debitCents, creditCents };
}

async function createFinanceDraft({
  entryDate,
  memo,
  lines,
  source = "capital",
  sourceKey = null,
  createdBy,
  validate
}) {
  const session = await JournalEntry.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      await ensureDefaultAccounts(session);
      await assertAndTouchOpenAccountingPeriod(entryDate, session);
      await validateAccounts(
        lines.map((line) => line.accountId),
        (accountById, activeSession) => validate(accountById, activeSession),
        session
      );
      if (sourceKey) {
        const duplicate = await JournalEntry.exists({
          dataset: "operational",
          sourceKey
        }).session(session);
        if (duplicate) {
          throw new FinanceOperationError(409, "OPENING_BALANCES_ALREADY_RECORDED", "Initial opening balances already exist. Use a new journal entry or reverse the posted entry to correct them.");
        }
      }
      [created] = await JournalEntry.create([{
        entryDate,
        memo,
        lines,
        status: "draft",
        source,
        sourceKey,
        dataset: "operational",
        createdBy
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  await created.populate("lines.accountId", "code name type");
  return created;
}

function validateAccountTypes(accountById, checks) {
  for (const [id, predicate, error] of checks) {
    const account = accountById.get(id.toString());
    if (!account || !predicate(account)) {
      throw new FinanceOperationError(400, error.code, error.message);
    }
  }
}

export async function createCapitalContribution(input, createdBy) {
  await ensureAccountsOutsideTransaction();
  const equity = await ChartOfAccount.findOne({
    dataset: "operational",
    code: "3010",
    type: "equity",
    isActive: true
  }).select("_id").lean();
  if (!equity) {
    throw new FinanceOperationError(409, "OWNER_CAPITAL_ACCOUNT_UNAVAILABLE", "Owner Capital account is not available.");
  }
  return createFinanceDraft({
    entryDate: input.entryDate,
    memo: `Owner capital contribution: ${input.description}`,
    lines: [
      makeLine(input.assetAccountId, input.description, input.amountCents, 0),
      makeLine(equity._id, input.description, 0, input.amountCents)
    ],
    createdBy,
    validate(accountById) {
      validateAccountTypes(accountById, [[
        input.assetAccountId,
        (account) => account.type === "asset" && /^10/.test(account.code),
        { code: "INVALID_CAPITAL_ASSET_ACCOUNT", message: "Capital contributions must be received into a cash or bank account." }
      ]]);
    }
  });
}

export async function createFixedAsset(input, createdBy) {
  const session = await FixedAsset.startSession();
  let entry;
  try {
    await session.withTransaction(async () => {
      await ensureDefaultAccounts(session);
      await assertAndTouchOpenAccountingPeriod(input.purchaseDate, session);
      await validateAccounts(
        [input.assetAccountId, input.creditAccountId],
        (accountById) => validateAccountTypes(accountById, [
          [
            input.assetAccountId,
            (account) => account.type === "asset" && /^15/.test(account.code),
            { code: "INVALID_FIXED_ASSET_ACCOUNT", message: "Choose an active fixed-asset category account." }
          ],
          [
            input.creditAccountId,
            (account) => ((account.type === "asset" && /^10/.test(account.code)) || account.type === "liability")
              && !account._id.equals(input.assetAccountId),
            { code: "INVALID_ASSET_FUNDING_ACCOUNT", message: "Choose a different cash, bank, or liability account to fund the asset." }
          ]
        ]),
        session
      );
      const memo = `Fixed asset purchase: ${input.name}`;
      [entry] = await JournalEntry.create([{
        entryDate: input.purchaseDate,
        memo,
        lines: [
          makeLine(input.assetAccountId, input.name, input.costCents, 0),
          makeLine(input.creditAccountId, input.description || `Funding for ${input.name}`, 0, input.costCents)
        ],
        status: "draft",
        source: "capital",
        dataset: "operational",
        createdBy
      }], { session });
      await FixedAsset.create([{
        ...input,
        journalEntryId: entry._id,
        createdBy
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  await entry.populate("lines.accountId", "code name type");
  return entry;
}

export async function createLiabilityTransaction(input, createdBy) {
  const isProceeds = input.transactionType === "proceeds";
  const debitAccountId = isProceeds ? input.assetAccountId : input.liabilityAccountId;
  const creditAccountId = isProceeds ? input.liabilityAccountId : input.assetAccountId;
  const action = isProceeds ? "Liability proceeds" : "Liability repayment";
  return createFinanceDraft({
    entryDate: input.entryDate,
    memo: `${action}: ${input.description}`,
    lines: [
      makeLine(debitAccountId, input.description, input.amountCents, 0),
      makeLine(creditAccountId, input.description, 0, input.amountCents)
    ],
    createdBy,
    async validate(accountById, session) {
      validateAccountTypes(accountById, [
        [
          input.liabilityAccountId,
          (account) => account.type === "liability"
            && (input.transactionType === "repayment" || account.code !== "2010"),
          { code: "INVALID_LIABILITY_ACCOUNT", message: "Choose an active liability account." }
        ],
        [
          input.assetAccountId,
          (account) => account.type === "asset" && /^10/.test(account.code),
          { code: "INVALID_LIABILITY_ASSET_ACCOUNT", message: "Choose an active cash or bank asset account." }
        ]
      ]);
      if (input.transactionType === "repayment") {
        const [balance] = await JournalEntry.aggregate([
          {
            $match: {
              dataset: "operational",
              status: "posted",
              entryDate: liabilityBalanceDateFilter(input.entryDate)
            }
          },
          { $unwind: "$lines" },
          { $match: { "lines.accountId": new mongoose.Types.ObjectId(input.liabilityAccountId) } },
          {
            $group: {
              _id: null,
              debitCents: { $sum: "$lines.debitCents" },
              creditCents: { $sum: "$lines.creditCents" }
            }
          }
        ]).session(session);
        const availableCents = (balance?.creditCents || 0) - (balance?.debitCents || 0);
        if (input.amountCents > availableCents) {
          throw new FinanceOperationError(409, "REPAYMENT_EXCEEDS_LIABILITY", "Repayment cannot exceed the posted liability balance.");
        }
      }
    }
  });
}

export async function createOpeningBalances(input, createdBy) {
  const accountIds = input.lines.map((line) => line.accountId);
  return createFinanceDraft({
    entryDate: input.entryDate,
    memo: "Initial opening balances",
    lines: input.lines,
    source: "opening_balance",
    sourceKey: OPENING_BALANCE_SOURCE_KEY,
    createdBy,
    validate(accountById) {
      validateAccountTypes(accountById, accountIds.map((id) => [
        id,
        (account) => ["asset", "liability", "equity"].includes(account.type),
        { code: "INVALID_OPENING_BALANCE_ACCOUNT", message: "Opening balances can use asset, liability, and equity accounts only." }
      ]));
    }
  });
}

export async function listFixedAssets() {
  const assets = await FixedAsset.find()
    .sort({ purchaseDate: -1, createdAt: -1 })
    .populate("assetAccountId", "code name type")
    .populate("creditAccountId", "code name type")
    .populate("journalEntryId", "status")
    .lean();
  return assets.map((asset) => {
    if (!asset.journalEntryId || !["draft", "posted"].includes(asset.journalEntryId.status)) {
      throw new TypeError("Fixed asset is missing its valid journal entry.");
    }
    return {
      id: asset._id.toString(),
      name: asset.name,
      description: asset.description,
      purchaseDate: asset.purchaseDate,
      costCents: asset.costCents,
      status: asset.journalEntryId.status,
      assetAccount: accountRef(asset.assetAccountId),
      creditAccount: accountRef(asset.creditAccountId),
      journalEntryId: asset.journalEntryId._id.toString()
    };
  });
}

export async function listFinanceEntries(limit = 100) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new AccountingValidationError("Limit must be between 1 and 100.");
  }
  const entries = await JournalEntry.find({
    dataset: "operational",
    source: { $in: ["capital", "opening_balance"] }
  })
    .sort({ entryDate: -1, createdAt: -1 })
    .limit(limit)
    .populate("lines.accountId", "code name type")
    .lean();
  return entries;
}

export async function cancelFinanceDraft(entryId) {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new FinanceOperationError(400, "INVALID_JOURNAL_ENTRY_ID", "Invalid journal entry ID.");
  }
  const session = await JournalEntry.startSession();
  try {
    await session.withTransaction(async () => {
      const entry = await JournalEntry.findOne({
        _id: entryId,
        dataset: "operational",
        source: { $in: ["capital", "opening_balance"] },
        status: "draft"
      }).session(session);
      if (!entry) {
        throw new FinanceOperationError(404, "FINANCIAL_DRAFT_NOT_FOUND", "Unposted capital, asset, liability, or opening-balance draft not found.");
      }
      await FixedAsset.deleteOne({ journalEntryId: entry._id }, { session });
      const result = await JournalEntry.deleteOne({
        _id: entry._id,
        dataset: "operational",
        status: "draft"
      }, { session });
      if (result.deletedCount !== 1) {
        throw new FinanceOperationError(409, "FINANCIAL_DRAFT_CHANGED", "This draft was posted or changed before it could be cancelled.");
      }
    });
  } finally {
    await session.endSession();
  }
}
