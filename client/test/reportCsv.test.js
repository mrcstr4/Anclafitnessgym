import test from "node:test";
import assert from "node:assert/strict";
import { buildReportCsv, reportCsvFilename } from "../src/features/analytics/reportCsv.js";

test("exports each accounting report with its metadata and summary values", () => {
  const reports = {
    "general-ledger": {
      account: { code: "1010", name: "Cash on Hand", type: "asset" },
      from: "2026-12-01",
      to: "2026-12-31",
      openingBalanceCents: 50000,
      lines: [{
        entryDate: "2026-12-16T16:00:00.000Z",
        memo: "Cash deposit",
        description: "Daily receipts",
        debitCents: 12000,
        creditCents: 0,
        runningBalanceCents: 62000
      }],
      closingBalanceCents: 62000
    },
    "trial-balance": {
      asOf: "2026-12-31",
      accounts: [{ code: "1010", name: "Cash on Hand", type: "asset", debitCents: 620, creditCents: 0 }],
      totals: { debitCents: 620, creditCents: 620 }
    },
    "income-statement": {
      from: "2026-12-01",
      to: "2026-12-31",
      revenueAccounts: [{ code: "4010", name: "Membership Revenue", amountCents: 620 }],
      expenseAccounts: [{ code: "5010", name: "Utilities Expense", amountCents: 120 }],
      revenueCents: 620,
      expenseCents: 120,
      netIncomeCents: 500
    },
    "balance-sheet": {
      asOf: "2026-12-31",
      assets: [{ code: "1010", name: "Cash on Hand", balanceCents: 620 }],
      liabilities: [],
      equityAccounts: [{ code: "3010", name: "Owner Capital", balanceCents: 500 }],
      assetsCents: 620,
      liabilitiesCents: 0,
      equityCents: 500,
      currentEarningsCents: 120,
      liabilitiesAndEquityCents: 620,
      differenceCents: 0,
      isBalanced: true
    },
    "cash-flow": {
      from: "2026-12-01",
      to: "2026-12-31",
      operating: { inflowsCents: 620, outflowsCents: 120, netCents: 500 },
      investing: { inflowsCents: 0, outflowsCents: 0, netCents: 0 },
      financing: { inflowsCents: 0, outflowsCents: 0, netCents: 0 },
      openingCashCents: 0,
      netChangeCents: 500,
      closingCashCents: 500,
      reconciliationDifferenceCents: 0,
      reconciles: true
    }
  };
  const expectedContent = {
    "general-ledger": ["Account code", "Opening balance (PHP)", "2026-12-17", "120"],
    "trial-balance": ["Trial Balance", "2026-12-31", "Totals"],
    "income-statement": ["Revenue", "Expense", "Net income"],
    "balance-sheet": ["Current earnings (unclosed)", "Liabilities + equity", "Balanced"],
    "cash-flow": ["Operating activities", "Total classified cash flows", "Reconciles"]
  };

  for (const [reportType, report] of Object.entries(reports)) {
    const csv = buildReportCsv(reportType, report);
    assert.ok(csv.startsWith("\uFEFF"));
    for (const expected of expectedContent[reportType]) {
      assert.ok(csv.includes(expected), `${reportType} CSV should include ${expected}`);
    }
  }
});

test("quotes CSV fields, neutralizes formula-like text, and names files by report filters", () => {
  const csv = buildReportCsv("general-ledger", {
    account: { code: "5200", name: '=HYPERLINK("https://example.test","open")', type: "expense" },
    from: "2026-12-01",
    to: "2026-12-31",
    openingBalanceCents: -123,
    lines: [{
      entryDate: "2026-12-01T16:00:00.000Z",
      memo: 'Bill, "December"',
      description: "\t=1+1",
      debitCents: 0,
      creditCents: 123,
      runningBalanceCents: -123
    }],
    closingBalanceCents: -123
  });

  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.test"",""open"")"`));
  assert.ok(csv.includes(`"Bill, ""December"""`));
  assert.ok(csv.includes(`"'\t=1+1"`));
  assert.ok(csv.includes('"-1.23"'));
  assert.equal(
    reportCsvFilename("general-ledger", { account: { code: "5200" }, from: "2026-12-01", to: "2026-12-31" }),
    "ancla-general-ledger-5200-2026-12-01-to-2026-12-31.csv"
  );
  assert.equal(
    reportCsvFilename("trial-balance", { asOf: "2026-12-31" }),
    "ancla-trial-balance-as-of-2026-12-31.csv"
  );
});

test("rejects unsupported report types and missing report data", () => {
  assert.throws(() => buildReportCsv("unknown", {}), RangeError);
  assert.throws(() => buildReportCsv("trial-balance", null), TypeError);
  assert.throws(() => reportCsvFilename("unknown", {}), RangeError);
});
