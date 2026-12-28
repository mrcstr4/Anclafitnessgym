import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  getBalanceSheet,
  getCashFlow,
  getGeneralLedger,
  getIncomeStatement,
  getReportAccounts,
  getTrialBalance
} from "./reportsApi.js";
import { buildReportCsv, reportCsvFilename, reportXlsxFilename } from "./reportCsv.js";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});

const reportTabs = [
  { id: "general-ledger", label: "General Ledger" },
  { id: "trial-balance", label: "Trial Balance" },
  { id: "income-statement", label: "Income Statement" },
  { id: "balance-sheet", label: "Balance Sheet" },
  { id: "cash-flow", label: "Cash Flow" }
];

function manilaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function defaultFromDate(today) {
  const [year, month] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1 - 5, 1));
  return `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function formatAmount(amountCents) {
  return currency.format(amountCents / 100);
}

function formatDebitCreditBalance(balanceCents) {
  if (balanceCents > 0) return `Dr ${formatAmount(balanceCents)}`;
  if (balanceCents < 0) return `Cr ${formatAmount(Math.abs(balanceCents))}`;
  return formatAmount(0);
}

function downloadReportCsv(reportType, report) {
  downloadReportFile(
    new Blob([buildReportCsv(reportType, report)], { type: "text/csv;charset=utf-8" }),
    reportCsvFilename(reportType, report)
  );
}

function downloadReportFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AccountTable({ rows, amountKey = "balanceCents", amountLabel = "Balance" }) {
  const reportRows = Array.isArray(rows) ? rows : [];
  if (!reportRows.length) return <p className="plans-message">No accounts in this report.</p>;
  return (
    <div className="reports-table-wrap">
      <table className="reports-table">
        <thead><tr><th>Account</th><th>{amountLabel}</th></tr></thead>
        <tbody>
          {reportRows.map((row) => (
            <tr key={row.id}>
              <td><strong>{row.code} · {row.name}</strong></td>
              <td>{formatAmount(row[amountKey])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportTotal({ label, cents, emphasis = false }) {
  return (
    <div className={`reports-total${emphasis ? " reports-total-emphasis" : ""}`}>
      <span>{label}</span>
      <strong>{formatAmount(cents)}</strong>
    </div>
  );
}

function GeneralLedgerReport({ report }) {
  return (
    <>
      <div className="reports-summary-grid">
        <ReportTotal label="Opening balance" cents={report.openingBalanceCents} />
        <ReportTotal label="Closing balance" cents={report.closingBalanceCents} emphasis />
      </div>
      <div className="reports-table-wrap">
        <table className="reports-table reports-ledger-table">
          <thead>
            <tr><th>Date</th><th>Entry</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr>
          </thead>
          <tbody>
            {report.lines.length ? report.lines.map((line) => (
              <tr key={line.id}>
                <td>{dateFormatter.format(new Date(line.entryDate))}</td>
                <td>{line.memo}</td>
                <td>{line.description || "—"}</td>
                <td>{line.debitCents ? formatAmount(line.debitCents) : "—"}</td>
                <td>{line.creditCents ? formatAmount(line.creditCents) : "—"}</td>
                <td>{formatDebitCreditBalance(line.runningBalanceCents)}</td>
              </tr>
            )) : <tr><td colSpan="6">No posted entries for this account and date range.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TrialBalanceReport({ report }) {
  return (
    <>
      <div className="reports-table-wrap">
        <table className="reports-table reports-trial-table">
          <thead><tr><th>Account</th><th>Type</th><th>Debit</th><th>Credit</th></tr></thead>
          <tbody>
            {report.accounts.map((account) => (
              <tr key={account.id}>
                <td><strong>{account.code} · {account.name}</strong></td>
                <td>{account.type}</td>
                <td>{account.debitCents ? formatAmount(account.debitCents) : "—"}</td>
                <td>{account.creditCents ? formatAmount(account.creditCents) : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th colSpan="2">Totals</th><th>{formatAmount(report.totals.debitCents)}</th><th>{formatAmount(report.totals.creditCents)}</th></tr>
          </tfoot>
        </table>
      </div>
      <p className={report.totals.debitCents === report.totals.creditCents ? "reports-status reports-status-ok" : "reports-status reports-status-error"} role="status">
        {report.totals.debitCents === report.totals.creditCents
          ? "Trial balance is balanced."
          : `Out of balance by ${formatAmount(Math.abs(report.totals.debitCents - report.totals.creditCents))}.`}
      </p>
    </>
  );
}

function IncomeStatementReport({ report }) {
  return (
    <div className="reports-statement-grid">
      <section>
        <h3>Revenue</h3>
        <AccountTable rows={report.revenueAccounts} amountKey="amountCents" />
        <ReportTotal label="Total revenue" cents={report.revenueCents} />
      </section>
      <section>
        <h3>Expenses</h3>
        <AccountTable rows={report.expenseAccounts} amountKey="amountCents" />
        <ReportTotal label="Total expenses" cents={report.expenseCents} />
      </section>
      <ReportTotal label="Net income" cents={report.netIncomeCents} emphasis />
    </div>
  );
}

function BalanceSheetReport({ report }) {
  return (
    <>
      <div className="reports-statement-grid">
        <section>
          <h3>Assets</h3>
          <AccountTable rows={report.assets} />
          <ReportTotal label="Total assets" cents={report.assetsCents} />
        </section>
        <section>
          <h3>Liabilities</h3>
          <AccountTable rows={report.liabilities} />
          <ReportTotal label="Total liabilities" cents={report.liabilitiesCents} />
        </section>
        <section>
          <h3>Equity</h3>
          <AccountTable rows={report.equityAccounts} />
          <ReportTotal label="Current earnings (unclosed)" cents={report.currentEarningsCents} />
          <ReportTotal label="Total equity including earnings" cents={report.equityCents + report.currentEarningsCents} />
        </section>
      </div>
      <div className="reports-summary-grid">
        <ReportTotal label="Assets" cents={report.assetsCents} />
        <ReportTotal label="Liabilities + equity" cents={report.liabilitiesAndEquityCents} emphasis />
      </div>
      <p className={report.isBalanced ? "reports-status reports-status-ok" : "reports-status reports-status-error"} role="status">
        {report.isBalanced
          ? "Balance sheet is balanced."
          : `Balance sheet difference: ${formatAmount(Math.abs(report.differenceCents))}. Review opening balances and posted journal entries; do not enter a balancing amount without support.`}
      </p>
      <p className="accounting-help">Current earnings include posted revenue less posted expenses through this date. They are shown in equity because the ledger does not automatically close income and expense accounts.</p>
    </>
  );
}

function CashFlowReport({ report }) {
  const sections = [
    { key: "operating", label: "Operating activities" },
    { key: "investing", label: "Investing activities" },
    { key: "financing", label: "Financing activities" }
  ];
  return (
    <>
      <div className="reports-table-wrap">
        <table className="reports-table reports-cash-table">
          <thead><tr><th>Cash flow</th><th>Inflows</th><th>Outflows</th><th>Net</th></tr></thead>
          <tbody>
            {sections.map(({ key, label }) => (
              <tr key={key}>
                <td><strong>{label}</strong></td>
                <td>{formatAmount(report[key].inflowsCents)}</td>
                <td>{formatAmount(report[key].outflowsCents)}</td>
                <td>{formatAmount(report[key].netCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="reports-summary-grid">
        <ReportTotal label="Opening cash" cents={report.openingCashCents} />
        <ReportTotal label="Net change" cents={report.netChangeCents} />
        <ReportTotal label="Closing cash" cents={report.closingCashCents} emphasis />
      </div>
      <p className={report.reconciles ? "reports-status reports-status-ok" : "reports-status reports-status-error"} role="status">
        {report.reconciles
          ? "Cash flow reconciles to the change in cash accounts."
          : `Cash flow does not reconcile by ${formatAmount(Math.abs(report.reconciliationDifferenceCents))}. Review cash-account coding and journal entries.`}
      </p>
      <p className="accounting-help">Cash includes active and inactive operational asset accounts with codes starting 10. Transfers between those accounts are excluded from net cash flow.</p>
    </>
  );
}

export default function AdminReportsPage() {
  const { logout } = useAuth();
  const today = manilaDate();
  const [reportType, setReportType] = useState("trial-balance");
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState(() => defaultFromDate(today));
  const [to, setTo] = useState(today);
  const [asOf, setAsOf] = useState(today);
  const [loadedReport, setLoadedReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const requestSequence = useRef(0);

  useEffect(() => {
    let active = true;
    getReportAccounts()
      .then((result) => {
        if (!active) return;
        const operationalAccounts = result.accounts.filter((account) => account.dataset === "operational");
        setAccounts(operationalAccounts);
        setAccountId(operationalAccounts[0]?.id || "");
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setAccountsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadReport = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (reportType === "general-ledger" && !accountId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setLoadedReport(null);
    try {
      let result;
      if (reportType === "general-ledger") result = await getGeneralLedger({ accountId, from, to });
      else if (reportType === "trial-balance") result = await getTrialBalance(asOf);
      else if (reportType === "income-statement") result = await getIncomeStatement({ from, to });
      else if (reportType === "balance-sheet") result = await getBalanceSheet(asOf);
      else result = await getCashFlow({ from, to });
      if (requestId === requestSequence.current) {
        setLoadedReport({ reportType, report: result.report });
      }
    } catch (requestError) {
      if (requestId === requestSequence.current) setError(requestError.message);
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [accountId, asOf, from, reportType, to]);

  useEffect(() => {
    loadReport();
    return () => {
      requestSequence.current += 1;
    };
  }, [loadReport]);

  const usesDateRange = reportType === "general-ledger"
    || reportType === "income-statement"
    || reportType === "cash-flow";
  const usesAsOf = reportType === "trial-balance" || reportType === "balance-sheet";
  const selectedTab = reportTabs.find((tab) => tab.id === reportType);
  const report = loadedReport?.reportType === reportType ? loadedReport.report : null;

  async function exportReportXlsx() {
    setExportError("");
    setExportingXlsx(true);
    try {
      const { buildReportXlsx } = await import("./reportWorkbook.js");
      const workbook = buildReportXlsx(reportType, report);
      downloadReportFile(
        new Blob([workbook], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        }),
        reportXlsxFilename(reportType, report)
      );
    } catch (exportFailure) {
      setExportError(exportFailure instanceof Error
        ? exportFailure.message
        : "The Excel workbook could not be generated.");
    } finally {
      setExportingXlsx(false);
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Accounting reports navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/accounting">Accounting</Link>
          <Link className="button button-quiet" to="/admin/chart-of-accounts">Accounts</Link>
          <Link className="button button-quiet" to="/admin/finance">Finance</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content analytics-content">
        <p className="eyebrow">ADMIN · FINANCIAL REPORTS</p>
        <h1>Accounting reports</h1>
        <p className="plans-intro">Reports include posted operational journal entries only and use Asia/Manila business dates. Drafts and demo records are excluded.</p>

        <div className="reports-tabs" role="tablist" aria-label="Accounting reports">
          {reportTabs.map((tab) => (
            <button
              aria-selected={reportType === tab.id}
              className={reportType === tab.id ? "reports-tab reports-tab-active" : "reports-tab"}
              id={`report-tab-${tab.id}`}
              key={tab.id}
              onClick={() => {
                setLoading(true);
                setError("");
                setExportError("");
                setReportType(tab.id);
              }}
              role="tab"
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="analytics-filters reports-filters">
          {reportType === "general-ledger" && (
            <label>
              Account
              <select disabled={accountsLoading} onChange={(event) => setAccountId(event.target.value)} value={accountId}>
                <option value="">Select an account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.code} · {account.name}</option>
                ))}
              </select>
            </label>
          )}
          {usesDateRange && (
            <>
              <label>From<input max={to} onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
              <label>To<input min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
            </>
          )}
          {usesAsOf && (
            <label>As of<input onChange={(event) => setAsOf(event.target.value)} type="date" value={asOf} /></label>
          )}
          <button className="button button-quiet" disabled={loading || accountsLoading} onClick={loadReport} type="button">
            {loading ? "Loading…" : "Run report"}
          </button>
        </div>

        {error && <p className="plans-error" role="alert">{error}</p>}
        <section className="plan-list reports-panel" aria-labelledby={`report-tab-${reportType}`} role="tabpanel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">POSTED OPERATIONAL LEDGER</p>
              <h2>{selectedTab?.label}</h2>
            </div>
            <div className="reports-panel-actions">
              {report?.from && <span className="analytics-unit">{report.from} to {report.to}</span>}
              {report?.asOf && <span className="analytics-unit">As of {report.asOf}</span>}
              <button
                className="button button-quiet"
                disabled={!report || loading}
                onClick={() => downloadReportCsv(reportType, report)}
                type="button"
              >
                Export CSV
              </button>
              <button
                className="button button-quiet"
                disabled={!report || loading || exportingXlsx}
                onClick={exportReportXlsx}
                type="button"
              >
                {exportingXlsx ? "Building Excel…" : "Export Excel (.xlsx)"}
              </button>
              <button
                className="button button-quiet"
                disabled={!report || loading}
                onClick={() => window.print()}
                type="button"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
          {exportError && <p className="plans-error" role="alert">{exportError}</p>}
          {loading && <p className="plans-message" role="status">Calculating report from posted journal entries…</p>}
          {!loading && report && reportType === "general-ledger" && <GeneralLedgerReport report={report} />}
          {!loading && report && reportType === "trial-balance" && <TrialBalanceReport report={report} />}
          {!loading && report && reportType === "income-statement" && <IncomeStatementReport report={report} />}
          {!loading && report && reportType === "balance-sheet" && <BalanceSheetReport report={report} />}
          {!loading && report && reportType === "cash-flow" && <CashFlowReport report={report} />}
        </section>
      </section>
    </main>
  );
}
