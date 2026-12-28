const reportLabels = {
  "general-ledger": "General Ledger",
  "trial-balance": "Trial Balance",
  "income-statement": "Income Statement",
  "balance-sheet": "Balance Sheet",
  "cash-flow": "Cash Flow"
};

function amountInPesos(cents) {
  return cents / 100;
}

function businessDate(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

function escapeCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(value)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function serializeCsvRows(rows) {
  return `\uFEFF${rows.map((row) => row.map(escapeCell).join(",")).join("\r\n")}\r\n`;
}

function generalLedgerRows(report) {
  return [
    ["Report", reportLabels["general-ledger"]],
    ["Account code", report.account.code],
    ["Account name", report.account.name],
    ["Account type", report.account.type],
    ["From", report.from],
    ["To", report.to],
    [],
    ["Date", "Entry", "Description", "Debit (PHP)", "Credit (PHP)", "Running balance (PHP)"],
    ...report.lines.map((line) => [
      businessDate(line.entryDate),
      line.memo,
      line.description,
      amountInPesos(line.debitCents),
      amountInPesos(line.creditCents),
      amountInPesos(line.runningBalanceCents)
    ]),
    [],
    ["Opening balance (PHP)", amountInPesos(report.openingBalanceCents)],
    ["Closing balance (PHP)", amountInPesos(report.closingBalanceCents)]
  ];
}

function trialBalanceRows(report) {
  return [
    ["Report", reportLabels["trial-balance"]],
    ["As of", report.asOf],
    [],
    ["Account code", "Account name", "Type", "Debit (PHP)", "Credit (PHP)"],
    ...report.accounts.map((account) => [
      account.code,
      account.name,
      account.type,
      amountInPesos(account.debitCents),
      amountInPesos(account.creditCents)
    ]),
    ["Totals", "", "", amountInPesos(report.totals.debitCents), amountInPesos(report.totals.creditCents)]
  ];
}

function incomeStatementRows(report) {
  return [
    ["Report", reportLabels["income-statement"]],
    ["From", report.from],
    ["To", report.to],
    [],
    ["Section", "Account code", "Account name", "Amount (PHP)"],
    ...report.revenueAccounts.map((account) => [
      "Revenue",
      account.code,
      account.name,
      amountInPesos(account.amountCents)
    ]),
    ["Total revenue", "", "", amountInPesos(report.revenueCents)],
    ...report.expenseAccounts.map((account) => [
      "Expense",
      account.code,
      account.name,
      amountInPesos(account.amountCents)
    ]),
    ["Total expenses", "", "", amountInPesos(report.expenseCents)],
    ["Net income", "", "", amountInPesos(report.netIncomeCents)]
  ];
}

function balanceSheetRows(report) {
  return [
    ["Report", reportLabels["balance-sheet"]],
    ["As of", report.asOf],
    [],
    ["Section", "Account code", "Account name", "Balance (PHP)"],
    ...report.assets.map((account) => [
      "Assets",
      account.code,
      account.name,
      amountInPesos(account.balanceCents)
    ]),
    ["Total assets", "", "", amountInPesos(report.assetsCents)],
    ...report.liabilities.map((account) => [
      "Liabilities",
      account.code,
      account.name,
      amountInPesos(account.balanceCents)
    ]),
    ["Total liabilities", "", "", amountInPesos(report.liabilitiesCents)],
    ...report.equityAccounts.map((account) => [
      "Equity",
      account.code,
      account.name,
      amountInPesos(account.balanceCents)
    ]),
    ["Current earnings (unclosed)", "", "", amountInPesos(report.currentEarningsCents)],
    ["Total equity including earnings", "", "", amountInPesos(report.equityCents + report.currentEarningsCents)],
    [],
    ["Balance check", "Amount (PHP)"],
    ["Assets", amountInPesos(report.assetsCents)],
    ["Liabilities + equity", amountInPesos(report.liabilitiesAndEquityCents)],
    ["Difference", amountInPesos(report.differenceCents)],
    ["Balanced", report.isBalanced ? "Yes" : "No"]
  ];
}

function cashFlowRows(report) {
  const sections = [
    ["Operating activities", report.operating],
    ["Investing activities", report.investing],
    ["Financing activities", report.financing]
  ];
  const classifiedNetCents = sections.reduce((sum, [, section]) => sum + section.netCents, 0);
  return [
    ["Report", reportLabels["cash-flow"]],
    ["From", report.from],
    ["To", report.to],
    [],
    ["Cash flow", "Inflows (PHP)", "Outflows (PHP)", "Net (PHP)"],
    ...sections.map(([label, section]) => [
      label,
      amountInPesos(section.inflowsCents),
      amountInPesos(section.outflowsCents),
      amountInPesos(section.netCents)
    ]),
    ["Total classified cash flows", "", "", amountInPesos(classifiedNetCents)],
    ["Opening cash", "", "", amountInPesos(report.openingCashCents)],
    ["Net change in cash", "", "", amountInPesos(report.netChangeCents)],
    ["Closing cash", "", "", amountInPesos(report.closingCashCents)],
    ["Reconciliation difference", "", "", amountInPesos(report.reconciliationDifferenceCents)],
    ["Reconciles", "", "", report.reconciles ? "Yes" : "No"]
  ];
}

const rowBuilders = {
  "general-ledger": generalLedgerRows,
  "trial-balance": trialBalanceRows,
  "income-statement": incomeStatementRows,
  "balance-sheet": balanceSheetRows,
  "cash-flow": cashFlowRows
};

export function buildReportRows(reportType, report) {
  const buildRows = rowBuilders[reportType];
  if (!buildRows) throw new RangeError("Choose a supported accounting report.");
  if (!report || typeof report !== "object") throw new TypeError("A report is required for CSV export.");
  return buildRows(report);
}

export function buildReportCsv(reportType, report) {
  return serializeCsvRows(buildReportRows(reportType, report));
}

export function reportCsvFilename(reportType, report) {
  if (!reportLabels[reportType]) throw new RangeError("Choose a supported accounting report.");
  const period = report.asOf ? `as-of-${report.asOf}` : `${report.from}-to-${report.to}`;
  const account = reportType === "general-ledger" ? `-${report.account.code}` : "";
  return `ancla-${reportType}${account}-${period}.csv`;
}

export function reportXlsxFilename(reportType, report) {
  return reportCsvFilename(reportType, report).replace(/\.csv$/, ".xlsx");
}
