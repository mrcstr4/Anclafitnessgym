import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  buildGeneralLedger,
  calculateBalanceSheet,
  calculateCashFlow,
  calculateIncomeStatement,
  calculateTrialBalance
} from "../src/modules/accounting/reports.service.js";

function account(code, type, id = new mongoose.Types.ObjectId()) {
  return { _id: id, code, name: code, type };
}

function totals(account, debitCents, creditCents) {
  return { _id: account._id, debitCents, creditCents };
}

test("trial balance includes posted debit- and credit-normal account balances", () => {
  const accounts = [
    account("1010", "asset"),
    account("2020", "liability"),
    account("3010", "equity"),
    account("4010", "revenue"),
    account("5010", "expense")
  ];
  const result = calculateTrialBalance(accounts, [
    totals(accounts[0], 100000, 20000),
    totals(accounts[1], 10000, 30000),
    totals(accounts[2], 0, 30000),
    totals(accounts[3], 0, 50000),
    totals(accounts[4], 20000, 0)
  ]);
  assert.deepEqual(result.totals, { debitCents: 100000, creditCents: 100000 });
  assert.equal(result.accounts.find((row) => row.type === "asset").debitCents, 80000);
  assert.equal(result.accounts.find((row) => row.type === "liability").creditCents, 20000);
});

test("income statement totals revenue and expenses for the selected period", () => {
  const accounts = [
    account("4010", "revenue"),
    account("5010", "expense"),
    account("1010", "asset")
  ];
  const result = calculateIncomeStatement(accounts, [
    totals(accounts[0], 1000, 20000),
    totals(accounts[1], 8000, 1000)
  ]);
  assert.equal(result.revenueCents, 19000);
  assert.equal(result.expenseCents, 7000);
  assert.equal(result.netIncomeCents, 12000);
  assert.equal(result.revenueAccounts.length, 1);
  assert.equal(result.expenseAccounts.length, 1);
});

test("balance sheet includes unclosed earnings to reconcile assets with liabilities and equity", () => {
  const accounts = [
    account("1010", "asset"),
    account("2020", "liability"),
    account("3010", "equity"),
    account("4010", "revenue"),
    account("5010", "expense")
  ];
  const result = calculateBalanceSheet(accounts, [
    totals(accounts[0], 100000, 20000),
    totals(accounts[1], 10000, 30000),
    totals(accounts[2], 0, 30000),
    totals(accounts[3], 0, 50000),
    totals(accounts[4], 20000, 0)
  ]);
  assert.equal(result.assetsCents, 80000);
  assert.equal(result.currentEarningsCents, 30000);
  assert.equal(result.liabilitiesAndEquityCents, 80000);
  assert.equal(result.differenceCents, 0);
  assert.equal(result.isBalanced, true);
});

test("cash flow classifies operating, investing, and financing cash movements", () => {
  const entries = [
    { lines: [
      { code: "1010", type: "asset", debitCents: 50000, creditCents: 0 },
      { code: "4010", type: "revenue", debitCents: 0, creditCents: 50000 }
    ] },
    { lines: [
      { code: "5010", type: "expense", debitCents: 20000, creditCents: 0 },
      { code: "1010", type: "asset", debitCents: 0, creditCents: 20000 }
    ] },
    { lines: [
      { code: "1510", type: "asset", debitCents: 10000, creditCents: 0 },
      { code: "1010", type: "asset", debitCents: 0, creditCents: 10000 }
    ] },
    { lines: [
      { code: "1010", type: "asset", debitCents: 30000, creditCents: 0 },
      { code: "2020", type: "liability", debitCents: 0, creditCents: 30000 }
    ] },
    { lines: [
      { code: "2020", type: "liability", debitCents: 5000, creditCents: 0 },
      { code: "1010", type: "asset", debitCents: 0, creditCents: 5000 }
    ] },
    { lines: [
      { code: "1010", type: "asset", debitCents: 10000, creditCents: 0 },
      { code: "1020", type: "asset", debitCents: 0, creditCents: 10000 }
    ] }
  ];
  const result = calculateCashFlow(entries, 10000, 55000);
  assert.equal(result.operating.netCents, 30000);
  assert.equal(result.investing.netCents, -10000);
  assert.equal(result.financing.netCents, 25000);
  assert.equal(result.netChangeCents, 45000);
  assert.equal(result.reconciles, true);
});

test("general ledger carries opening balance through chronological debit and credit lines", () => {
  const cash = account("1010", "asset");
  const other = account("4010", "revenue");
  const result = buildGeneralLedger(cash, 1000, [
    {
      _id: new mongoose.Types.ObjectId(),
      entryDate: new Date("2026-12-01T16:00:00.000Z"),
      memo: "Cash received",
      lines: [
        { accountId: cash._id, description: "Cash", debitCents: 5000, creditCents: 0 },
        { accountId: other._id, description: "Revenue", debitCents: 0, creditCents: 5000 }
      ]
    },
    {
      _id: new mongoose.Types.ObjectId(),
      entryDate: new Date("2026-12-02T16:00:00.000Z"),
      memo: "Cash paid",
      lines: [
        { accountId: other._id, description: "Expense", debitCents: 2000, creditCents: 0 },
        { accountId: cash._id, description: "Cash", debitCents: 0, creditCents: 2000 }
      ]
    }
  ]);
  assert.equal(result.lines.length, 2);
  assert.equal(result.lines[0].runningBalanceCents, 6000);
  assert.equal(result.lines[1].runningBalanceCents, 4000);
  assert.equal(result.closingBalanceCents, 4000);
});
