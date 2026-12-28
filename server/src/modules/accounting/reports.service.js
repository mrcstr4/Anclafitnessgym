import mongoose from "mongoose";
import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { JournalEntry } from "../../models/JournalEntry.js";

const DATASET = "operational";

function isCashAccount(account) {
  return account.type === "asset" && /^10/.test(account.code);
}

function normalBalance(account, totals = {}) {
  const debitCents = totals.debitCents || 0;
  const creditCents = totals.creditCents || 0;
  return account.type === "asset" || account.type === "expense"
    ? debitCents - creditCents
    : creditCents - debitCents;
}

function accountTotalsById(rows) {
  return new Map(rows.map((row) => [row._id.toString(), row]));
}

async function getAccounts() {
  return ChartOfAccount.find({ dataset: DATASET }).sort({ code: 1 }).lean();
}

async function aggregateAccountTotals({ endBefore, startAt, accountIds }) {
  if (accountIds && accountIds.length === 0) return [];
  const entryDate = { $lt: endBefore };
  if (startAt) entryDate.$gte = startAt;
  const pipeline = [
    { $match: { dataset: DATASET, status: "posted", entryDate } },
    { $unwind: "$lines" }
  ];
  if (accountIds?.length) {
    pipeline.push({ $match: { "lines.accountId": { $in: accountIds } } });
  }
  pipeline.push({
    $group: {
      _id: "$lines.accountId",
      debitCents: { $sum: "$lines.debitCents" },
      creditCents: { $sum: "$lines.creditCents" }
    }
  });
  return JournalEntry.aggregate(pipeline);
}

export function calculateTrialBalance(accounts, totals) {
  const totalsById = accountTotalsById(totals);
  const rows = accounts.map((account) => {
    const values = totalsById.get(account._id.toString()) || {};
    const netDebitCents = (values.debitCents || 0) - (values.creditCents || 0);
    return {
      id: account._id.toString(),
      code: account.code,
      name: account.name,
      type: account.type,
      debitCents: Math.max(netDebitCents, 0),
      creditCents: Math.max(-netDebitCents, 0)
    };
  });
  return {
    accounts: rows,
    totals: rows.reduce((result, row) => ({
      debitCents: result.debitCents + row.debitCents,
      creditCents: result.creditCents + row.creditCents
    }), { debitCents: 0, creditCents: 0 })
  };
}

export async function getTrialBalance({ asOf, endBefore }) {
  const [accounts, totals] = await Promise.all([
    getAccounts(),
    aggregateAccountTotals({ endBefore })
  ]);
  return {
    asOf,
    ...calculateTrialBalance(accounts, totals)
  };
}

export function calculateIncomeStatement(accounts, totals) {
  const totalsById = accountTotalsById(totals);
  const revenueAccounts = [];
  const expenseAccounts = [];
  for (const account of accounts) {
    if (account.type !== "revenue" && account.type !== "expense") continue;
    const values = totalsById.get(account._id.toString()) || {};
    const amountCents = account.type === "revenue"
      ? (values.creditCents || 0) - (values.debitCents || 0)
      : (values.debitCents || 0) - (values.creditCents || 0);
    const row = {
      id: account._id.toString(),
      code: account.code,
      name: account.name,
      amountCents
    };
    if (account.type === "revenue") revenueAccounts.push(row);
    else expenseAccounts.push(row);
  }
  const revenueCents = revenueAccounts.reduce((sum, account) => sum + account.amountCents, 0);
  const expenseCents = expenseAccounts.reduce((sum, account) => sum + account.amountCents, 0);
  return {
    revenueAccounts,
    expenseAccounts,
    revenueCents,
    expenseCents,
    netIncomeCents: revenueCents - expenseCents
  };
}

export async function getIncomeStatement({ from, to, startAt, endBefore }) {
  const [accounts, totals] = await Promise.all([
    getAccounts(),
    aggregateAccountTotals({ startAt, endBefore })
  ]);
  return {
    from,
    to,
    ...calculateIncomeStatement(accounts, totals)
  };
}

export function calculateBalanceSheet(accounts, totals) {
  const totalsById = accountTotalsById(totals);
  const assets = [];
  const liabilities = [];
  const equityAccounts = [];
  let revenueCents = 0;
  let expenseCents = 0;
  for (const account of accounts) {
    const values = totalsById.get(account._id.toString()) || {};
    if (account.type === "revenue") {
      revenueCents += (values.creditCents || 0) - (values.debitCents || 0);
      continue;
    }
    if (account.type === "expense") {
      expenseCents += (values.debitCents || 0) - (values.creditCents || 0);
      continue;
    }
    const row = {
      id: account._id.toString(),
      code: account.code,
      name: account.name,
      balanceCents: normalBalance(account, values)
    };
    if (account.type === "asset") assets.push(row);
    else if (account.type === "liability") liabilities.push(row);
    else if (account.type === "equity") equityAccounts.push(row);
  }
  const assetsCents = assets.reduce((sum, account) => sum + account.balanceCents, 0);
  const liabilitiesCents = liabilities.reduce((sum, account) => sum + account.balanceCents, 0);
  const equityCents = equityAccounts.reduce((sum, account) => sum + account.balanceCents, 0);
  const currentEarningsCents = revenueCents - expenseCents;
  const liabilitiesAndEquityCents = liabilitiesCents + equityCents + currentEarningsCents;
  return {
    assets,
    liabilities,
    equityAccounts,
    currentEarningsCents,
    assetsCents,
    liabilitiesCents,
    equityCents,
    liabilitiesAndEquityCents,
    differenceCents: assetsCents - liabilitiesAndEquityCents,
    isBalanced: assetsCents === liabilitiesAndEquityCents
  };
}

export async function getBalanceSheet({ asOf, endBefore }) {
  const [accounts, totals] = await Promise.all([
    getAccounts(),
    aggregateAccountTotals({ endBefore })
  ]);
  return {
    asOf,
    ...calculateBalanceSheet(accounts, totals)
  };
}

function cashFlowCategory(account) {
  if (account.type === "asset" && /^15/.test(account.code)) return "investing";
  if (account.type === "equity") return "financing";
  if (account.type === "liability" && account.code !== "2010") return "financing";
  return "operating";
}

export function calculateCashFlow(entries, openingCashCents, closingCashCents) {
  const flows = {
    operating: { inflowsCents: 0, outflowsCents: 0 },
    investing: { inflowsCents: 0, outflowsCents: 0 },
    financing: { inflowsCents: 0, outflowsCents: 0 }
  };
  for (const entry of entries) {
    if (!entry.lines.some(isCashAccount)) continue;
    for (const account of entry.lines.filter((line) => !isCashAccount(line))) {
      const amountCents = account.creditCents - account.debitCents;
      const section = flows[cashFlowCategory(account)];
      if (amountCents >= 0) section.inflowsCents += amountCents;
      else section.outflowsCents -= amountCents;
    }
  }
  for (const section of Object.values(flows)) {
    section.netCents = section.inflowsCents - section.outflowsCents;
  }
  const classifiedNetCents = Object.values(flows).reduce((sum, section) => sum + section.netCents, 0);
  const netChangeCents = closingCashCents - openingCashCents;
  return {
    openingCashCents,
    closingCashCents,
    netChangeCents,
    operating: flows.operating,
    investing: flows.investing,
    financing: flows.financing,
    reconciliationDifferenceCents: netChangeCents - classifiedNetCents,
    reconciles: netChangeCents === classifiedNetCents
  };
}

export async function getCashFlow({ from, to, startAt, endBefore }) {
  const accounts = await getAccounts();
  const cashAccounts = accounts.filter(isCashAccount);
  const cashAccountIds = cashAccounts.map((account) => account._id);
  const [openingRows, closingRows, entryRows] = await Promise.all([
    aggregateAccountTotals({ endBefore: startAt, accountIds: cashAccountIds }),
    aggregateAccountTotals({ endBefore, accountIds: cashAccountIds }),
    JournalEntry.aggregate([
      { $match: { dataset: DATASET, status: "posted", entryDate: { $gte: startAt, $lt: endBefore } } },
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
      { $match: { "account.dataset": DATASET } },
      {
        $group: {
          _id: "$_id",
          lines: {
            $push: {
              code: "$account.code",
              type: "$account.type",
              debitCents: "$lines.debitCents",
              creditCents: "$lines.creditCents"
            }
          }
        }
      }
    ])
  ]);
  const openingTotals = accountTotalsById(openingRows);
  const closingTotals = accountTotalsById(closingRows);
  const cashBalance = (totals) => cashAccounts.reduce((sum, account) => (
    sum + normalBalance(account, totals.get(account._id.toString()))
  ), 0);
  return {
    from,
    to,
    ...calculateCashFlow(entryRows, cashBalance(openingTotals), cashBalance(closingTotals))
  };
}

export function buildGeneralLedger(account, openingBalanceCents, entries) {
  let runningBalanceCents = openingBalanceCents;
  const lines = [];
  for (const entry of entries) {
    for (const [index, line] of entry.lines.entries()) {
      if (line.accountId.toString() !== account._id.toString()) continue;
      runningBalanceCents += line.debitCents - line.creditCents;
      lines.push({
        id: `${entry._id.toString()}-${index}`,
        entryDate: entry.entryDate,
        memo: entry.memo,
        description: line.description,
        debitCents: line.debitCents,
        creditCents: line.creditCents,
        runningBalanceCents
      });
    }
  }
  return { lines, closingBalanceCents: runningBalanceCents };
}

export async function getGeneralLedger({ accountId, from, to, startAt, endBefore }) {
  const accountObjectId = new mongoose.Types.ObjectId(accountId);
  const account = await ChartOfAccount.findOne({ _id: accountObjectId, dataset: DATASET }).lean();
  if (!account) return null;
  const [openingRows, entries] = await Promise.all([
    aggregateAccountTotals({ endBefore: startAt, accountIds: [accountObjectId] }),
    JournalEntry.find({
      dataset: DATASET,
      status: "posted",
      entryDate: { $gte: startAt, $lt: endBefore },
      "lines.accountId": accountObjectId
    }).sort({ entryDate: 1, _id: 1 }).select("entryDate memo lines").lean()
  ]);
  const openingBalanceCents = (openingRows[0]?.debitCents || 0) - (openingRows[0]?.creditCents || 0);
  return {
    account: {
      id: account._id.toString(),
      code: account.code,
      name: account.name,
      type: account.type
    },
    from,
    to,
    openingBalanceCents,
    ...buildGeneralLedger(account, openingBalanceCents, entries)
  };
}
