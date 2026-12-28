import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { useAuth } from "../auth/AuthContext.jsx";
import { getActivityAnalytics, getFinancialAnalytics } from "./analyticsApi.js";
import { getPresetDateRange, getPreviousPeriodRange } from "./analyticsPeriods.js";
import { analyticsCsvFilename, buildAnalyticsCsv } from "./analyticsCsv.js";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});
const compactCurrency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  notation: "compact",
  maximumFractionDigits: 1
});

function percentLabel(value) {
  return value === null ? "Unavailable" : `${value.toFixed(2)}%`;
}

function currencyLabel(value) {
  return value === null || value === undefined ? "Unavailable" : currency.format(value / 100);
}

function currencyChange(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) {
    return "Unavailable";
  }
  const difference = current - previous;
  const sign = difference > 0 ? "+" : difference < 0 ? "-" : "";
  return `${sign}${currency.format(Math.abs(difference) / 100)}`;
}

function percentagePointChange(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) {
    return "Unavailable";
  }
  const difference = current - previous;
  return `${difference > 0 ? "+" : ""}${difference.toFixed(2)} pp`;
}

function toChartData(monthly) {
  return monthly.map((month) => ({
    ...month,
    revenue: month.revenueCents / 100,
    expenses: month.expenseCents / 100,
    netIncome: month.netIncomeCents / 100
  }));
}

function downloadAnalyticsCsv(csv, filename) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PeriodComparison({ current, previous, previousRange, error }) {
  const rows = [
    ["Posted revenue", current.revenueCents, previous?.revenueCents, currencyLabel, currencyChange],
    ["Posted expenses", current.expenseCents, previous?.expenseCents, currencyLabel, currencyChange],
    ["Net income", current.netIncomeCents, previous?.netIncomeCents, currencyLabel, currencyChange],
    ["Operating margin", current.operatingMarginPercent, previous?.operatingMarginPercent, percentLabel, percentagePointChange],
    ["ROI", current.roiPercent, previous?.roiPercent, percentLabel, percentagePointChange],
    ["Cash collections", current.collectionsCents, previous?.collectionsCents, currencyLabel, currencyChange]
  ];

  return (
    <section className="plan-list analytics-comparison-panel" aria-label="Previous-period financial comparison">
      <div className="section-heading">
        <div>
          <h2>Financial period comparison</h2>
          <p>Current financial totals compared with the immediately preceding period of equal length.</p>
        </div>
        <span className="analytics-unit">
          Previous: {previousRange.from} to {previousRange.to}
        </span>
      </div>
      {error ? (
        <p className="plans-error" role="alert">{error}</p>
      ) : previous ? (
        <div className="analytics-comparison-table-wrap">
          <table className="analytics-comparison-table">
            <thead>
              <tr><th scope="col">Metric</th><th scope="col">Current</th><th scope="col">Previous</th><th scope="col">Change</th></tr>
            </thead>
            <tbody>
              {rows.map(([label, currentValue, previousValue, formatValue, formatChange]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{formatValue(currentValue)}</td>
                  <td>{formatValue(previousValue)}</td>
                  <td>{formatChange(currentValue, previousValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="plans-message" role="status">No comparison data is available for this period.</p>
      )}
    </section>
  );
}

function ExpenseBreakdown({ accounts, totalExpenseCents }) {
  const expenses = accounts.filter((account) => account.type === "expense");

  return (
    <section className="plan-list analytics-panel analytics-expense-panel" aria-label="Expense breakdown">
      <div className="section-heading">
        <h2>Expense breakdown</h2>
        <span className="analytics-unit">
          {expenses.length} accounts · {currency.format(totalExpenseCents / 100)} net expenses
        </span>
      </div>
      {expenses.length === 0 ? (
        <p className="plans-message">No expense account activity in this date range.</p>
      ) : (
        <div className="analytics-expense-list">
          {expenses.map((account) => {
            const share = totalExpenseCents > 0
              ? (account.amountCents / totalExpenseCents) * 100
              : null;
            const barWidth = share !== null && share > 0 ? Math.min(share, 100) : 0;
            return (
              <div className="analytics-expense-row" key={account.code}>
                <div className="analytics-expense-heading">
                  <span>
                    <strong>{account.name}</strong>
                    <small>{account.code} · expense</small>
                  </span>
                  <b>{currency.format(account.amountCents / 100)}</b>
                </div>
                <div className="analytics-expense-share">
                  <div className="analytics-expense-track" aria-hidden="true">
                    <span style={{ width: `${barWidth}%` }} />
                  </div>
                  <small>{share === null ? "Share unavailable" : `${share.toFixed(1)}% of net expenses`}</small>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function AdminAnalyticsPage() {
  const { logout } = useAuth();
  const [dataset, setDataset] = useState(import.meta.env.DEV ? "demo" : "operational");
  const [dateRange, setDateRange] = useState(() => getPresetDateRange("last-6-months"));
  const [periodPreset, setPeriodPreset] = useState("last-6-months");
  const [comparePreviousPeriod, setComparePreviousPeriod] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [comparisonAnalytics, setComparisonAnalytics] = useState(null);
  const [activity, setActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [comparisonError, setComparisonError] = useState("");
  const [exportError, setExportError] = useState("");
  const requestSequence = useRef(0);
  const comparisonRange = useMemo(() => {
    if (!comparePreviousPeriod || !dateRange.from || !dateRange.to || dateRange.from > dateRange.to) return null;
    return getPreviousPeriodRange(dateRange);
  }, [comparePreviousPeriod, dateRange]);

  const loadAnalytics = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError("");
    setActivityError("");
    setComparisonError("");
    const [financialResult, activityResult, comparisonResult] = await Promise.allSettled([
      getFinancialAnalytics({ dataset, ...dateRange }),
      getActivityAnalytics(dateRange),
      comparePreviousPeriod && comparisonRange
        ? getFinancialAnalytics({ dataset, ...comparisonRange })
        : Promise.resolve(null)
    ]);
    if (requestId !== requestSequence.current) return;
    if (financialResult.status === "fulfilled") setAnalytics(financialResult.value);
    else {
      setAnalytics(null);
      setError(financialResult.reason.message);
    }
    if (activityResult.status === "fulfilled") setActivity(activityResult.value);
    else {
      setActivity(null);
      setActivityError(activityResult.reason.message);
    }
    if (!comparePreviousPeriod) {
      setComparisonAnalytics(null);
    } else if (!comparisonRange) {
      setComparisonAnalytics(null);
      setComparisonError("Choose a valid start and end date before comparing periods.");
    } else if (comparisonResult.status === "fulfilled") {
      setComparisonAnalytics(comparisonResult.value);
    } else {
      setComparisonAnalytics(null);
      setComparisonError(comparisonResult.reason.message);
    }
    setLoading(false);
  }, [comparePreviousPeriod, comparisonRange, dataset, dateRange]);

  useEffect(() => {
    loadAnalytics();
    return () => {
      requestSequence.current += 1;
    };
  }, [loadAnalytics]);

  function choosePeriod(event) {
    const preset = event.target.value;
    setPeriodPreset(preset);
    if (preset !== "custom") setDateRange(getPresetDateRange(preset));
  }

  function updateDateRange(key, value) {
    setPeriodPreset("custom");
    setDateRange((current) => ({ ...current, [key]: value }));
  }

  function exportAnalytics() {
    setExportError("");
    try {
      const csv = buildAnalyticsCsv({
        analytics,
        activity,
        activityError,
        comparisonAnalytics: comparePreviousPeriod ? comparisonAnalytics : null,
        comparisonRange: comparePreviousPeriod ? comparisonRange : null,
        comparisonError: comparePreviousPeriod ? comparisonError : ""
      });
      downloadAnalyticsCsv(csv, analyticsCsvFilename(analytics));
    } catch (exportFailure) {
      setExportError(exportFailure instanceof Error
        ? exportFailure.message
        : "Analytics CSV could not be generated.");
    }
  }

  const chartData = analytics ? toChartData(analytics.monthly) : [];
  const hasLedgerActivity = chartData.some((month) => month.revenue !== 0 || month.expenses !== 0);

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Admin analytics navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/payments">Payments</Link>
          <Link className="button button-quiet" to="/admin/expenses">Manage expenses</Link>
          <Link className="button button-quiet" to="/admin/finance">Capital &amp; balances</Link>
          <Link className="button button-quiet" to="/admin/reports">Accounting reports</Link>
          <Link className="button button-quiet" to="/admin/attendance">Attendance</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content analytics-content">
        <p className="eyebrow">ADMIN · BUSINESS ANALYTICS</p>
        <h1>Financial analytics</h1>
        <p className="plans-intro">Figures are calculated from posted double-entry journal records. Draft entries are excluded. In development, choose “Actual accounting records” to view real confirmed payments; demo examples remain separate.</p>

        <div className="analytics-filters">
          <label>
            Data source
            <select value={dataset} onChange={(event) => setDataset(event.target.value)}>
              <option value="demo">Demo examples</option>
              <option value="operational">Actual accounting records</option>
            </select>
          </label>
          <label>
            Period
            <select onChange={choosePeriod} value={periodPreset}>
              <option value="month-to-date">Month to date</option>
              <option value="previous-month">Previous month</option>
              <option value="last-90-days">Last 90 days</option>
              <option value="last-6-months">Last 6 months</option>
              <option value="year-to-date">Year to date</option>
              <option value="custom">Custom date range</option>
            </select>
          </label>
          <label>
            From
            <input
              max={dateRange.to}
              onChange={(event) => updateDateRange("from", event.target.value)}
              type="date"
              value={dateRange.from}
            />
          </label>
          <label>
            To
            <input
              min={dateRange.from}
              onChange={(event) => updateDateRange("to", event.target.value)}
              type="date"
              value={dateRange.to}
            />
          </label>
          <label className="analytics-compare-control">
            <input
              checked={comparePreviousPeriod}
              onChange={(event) => setComparePreviousPeriod(event.target.checked)}
              type="checkbox"
            />
            <span>Compare with previous equal-length period</span>
          </label>
          <button className="button button-quiet" disabled={loading} onClick={loadAnalytics} type="button">
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button className="button button-quiet" disabled={loading || !analytics} onClick={exportAnalytics} type="button">
            Export CSV (Excel-compatible)
          </button>
          <button className="button button-quiet" disabled={loading || !analytics} onClick={() => window.print()} type="button">
            Print / Save as PDF
          </button>
        </div>

        {exportError && <p className="plans-error" role="alert">{exportError}</p>}
        {analytics?.demoNotice && <p className="analytics-demo-notice" role="note">{analytics.demoNotice}</p>}
        {error && <p className="plans-error" role="alert">{error}</p>}
        {loading && <p className="plans-message" role="status">Calculating reports from the journal ledger…</p>}

        {!loading && analytics && (
          <>
            <p className="analytics-period">
              Showing {analytics.dateRange.from} to {analytics.dateRange.to} · business timezone {analytics.timeZone}
            </p>
            <div className="analytics-kpis">
              <article className="analytics-kpi">
                <span>Posted revenue</span>
                <strong>{currency.format(analytics.summary.revenueCents / 100)}</strong>
              </article>
              <article className="analytics-kpi">
                <span>Posted expenses</span>
                <strong>{currency.format(analytics.summary.expenseCents / 100)}</strong>
              </article>
              <article className="analytics-kpi">
                <span>Net income</span>
                <strong>{currency.format(analytics.summary.netIncomeCents / 100)}</strong>
              </article>
              <article className="analytics-kpi">
                <span>Operating margin</span>
                <strong>{percentLabel(analytics.summary.operatingMarginPercent)}</strong>
                <small>Net income ÷ posted revenue</small>
              </article>
              <article className="analytics-kpi analytics-kpi-muted">
                <span>ROI</span>
                <strong>{analytics.summary.roiPercent === null ? "Not configured" : percentLabel(analytics.summary.roiPercent)}</strong>
                {analytics.summary.roiInvestedCapitalCents === null ? (
                  <small>{analytics.summary.roiUnavailableReason}</small>
                ) : (
                  <>
                    <small>Invested capital: {currency.format(analytics.summary.roiInvestedCapitalCents / 100)}</small>
                    <small>Selected-period net income: {currency.format(analytics.summary.netIncomeCents / 100)}</small>
                  </>
                )}
              </article>
              <article className="analytics-kpi analytics-kpi-muted">
                <span>Cash collections</span>
                <strong>{analytics.summary.collectionsCents === null
                  ? "Not in demo data"
                  : currency.format(analytics.summary.collectionsCents / 100)}</strong>
                {analytics.summary.collectionsCents !== null && (
                  <small>Recorded payments and sales; ledger reversals are separate.</small>
                )}
                {analytics.summary.collectionsUnavailableReason && <small>{analytics.summary.collectionsUnavailableReason}</small>}
              </article>
            </div>

            {comparePreviousPeriod && comparisonRange && (
              <PeriodComparison
                current={analytics.summary}
                error={comparisonError}
                previous={comparisonAnalytics?.summary}
                previousRange={comparisonRange}
              />
            )}

            <ExpenseBreakdown
              accounts={analytics.accounts}
              totalExpenseCents={analytics.summary.expenseCents}
            />

            {!hasLedgerActivity ? (
              <p className="plans-message analytics-empty">
                {dataset === "demo"
                  ? "No demo accounting entries were found. Run the documented development seed command to add clearly labeled examples."
                  : "No posted operational journal entries were found for this date range."}
              </p>
            ) : (
              <>
                <section className="plan-list analytics-panel" aria-label="Monthly revenue and expenses chart">
                  <div className="section-heading">
                    <h2>Revenue vs expenses</h2>
                    <span className="analytics-unit">PHP · monthly</span>
                  </div>
                  <div className="analytics-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 10, right: 12, left: 8, bottom: 4 }}>
                        <CartesianGrid stroke="rgba(245,245,245,.1)" strokeDasharray="3 3" />
                        <XAxis dataKey="label" stroke="#a6a8ad" tickLine={false} />
                        <YAxis stroke="#a6a8ad" tickFormatter={compactCurrency.format} tickLine={false} />
                        <Tooltip
                          contentStyle={{ background: "#1c2027", border: "1px solid rgba(245,245,245,.18)", color: "#f5f5f5" }}
                          formatter={(value, name) => [currency.format(Number(value)), name]}
                        />
                        <Legend />
                        <Bar dataKey="revenue" fill="#a6f35c" name="Revenue" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="expenses" fill="#e6c269" name="Expenses" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <div className="analytics-lower-grid">
                  <section className="plan-list analytics-panel" aria-label="Monthly net income chart">
                    <div className="section-heading">
                      <h2>Net income trend</h2>
                      <span className="analytics-unit">PHP · monthly</span>
                    </div>
                    <div className="analytics-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 12, left: 8, bottom: 4 }}>
                          <CartesianGrid stroke="rgba(245,245,245,.1)" strokeDasharray="3 3" />
                          <XAxis dataKey="label" stroke="#a6a8ad" tickLine={false} />
                          <YAxis stroke="#a6a8ad" tickFormatter={compactCurrency.format} tickLine={false} />
                          <Tooltip
                            contentStyle={{ background: "#1c2027", border: "1px solid rgba(245,245,245,.18)", color: "#f5f5f5" }}
                            formatter={(value) => [currency.format(Number(value)), "Net income"]}
                          />
                          <Line dataKey="netIncome" name="Net income" stroke="#a6f35c" strokeWidth={3} dot={{ fill: "#a6f35c" }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="plan-list analytics-panel" aria-label="Revenue and expense accounts">
                    <div className="section-heading">
                      <h2>Ledger breakdown</h2>
                      <span className="analytics-unit">{analytics.accounts.length} accounts</span>
                    </div>
                    {analytics.accounts.length === 0
                      ? <p className="plans-message">No revenue or expense account activity in this range.</p>
                      : (
                        <div className="analytics-account-list">
                          {analytics.accounts.map((account) => (
                            <div className="analytics-account-row" key={`${account.type}-${account.code}`}>
                              <span>
                                <strong>{account.name}</strong>
                                <small>{account.code} · {account.type}</small>
                              </span>
                              <b>{currency.format(account.amountCents / 100)}</b>
                            </div>
                          ))}
                        </div>
                      )}
                  </section>
                </div>
                {dataset === "operational" && (
                  <section className="plan-list analytics-panel" aria-label="Collections by payment method">
                    <div className="section-heading">
                      <h2>Confirmed collections by method</h2>
                      <span className="analytics-unit">verified membership payments + daily passes</span>
                    </div>
                    {analytics.collectionsByMethod.length === 0
                      ? <p className="plans-message">No confirmed collections in this date range.</p>
                      : (
                        <div className="analytics-account-list">
                          {analytics.collectionsByMethod.map((method) => (
                            <div className="analytics-account-row" key={method.name}>
                              <span>
                                <strong>{method.name}</strong>
                                <small>{method.transactionCount} confirmed transactions</small>
                              </span>
                              <b>{currency.format(method.amountCents / 100)}</b>
                            </div>
                          ))}
                        </div>
                      )}
                  </section>
                )}
              </>
            )}

            <section className="analytics-activity" aria-label="Member and daily pass activity">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">OPERATIONAL RECORDS · NOT DEMO DATA</p>
                  <h2>Members and gym visits</h2>
                </div>
                {activity && <span className="analytics-unit">{activity.dateRange.from} to {activity.dateRange.to}</span>}
              </div>
              {activityError && <p className="plans-error" role="alert">{activityError}</p>}
              {!activity && !activityError && <p className="plans-message" role="status">Loading member and visit records…</p>}
              {activity && (
                <>
                  <div className="analytics-kpis analytics-activity-kpis">
                    <article className="analytics-kpi">
                      <span>Registered member accounts</span>
                      <strong>{activity.summary.registeredMemberAccounts}</strong>
                    </article>
                    <article className="analytics-kpi">
                      <span>Members with active subscriptions</span>
                      <strong>{activity.summary.activeMembers}</strong>
                      <small>{activity.summary.activeSubscriptions} active subscription records</small>
                    </article>
                    <article className="analytics-kpi">
                      <span>Daily-pass admissions</span>
                      <strong>{activity.summary.dailyPassAdmissions}</strong>
                      <small>{activity.summary.dailyPassSales} recorded daily-pass sales</small>
                    </article>
                    <article className="analytics-kpi">
                      <span>Total gym admissions</span>
                      <strong>{activity.summary.totalAdmissions}</strong>
                      <small>Successful member check-ins plus daily-pass admissions</small>
                    </article>
                    <article className="analytics-kpi">
                      <span>Unique account members attended</span>
                      <strong>{activity.summary.uniqueAccountMembersAttended}</strong>
                      <small>Daily walk-ins without accounts are counted in admissions, not unique accounts.</small>
                    </article>
                    <article className="analytics-kpi">
                      <span>New memberships</span>
                      <strong>{activity.summary.newMemberships}</strong>
                      <small>{activity.summary.renewals} renewals in the selected date range</small>
                    </article>
                    <article className="analytics-kpi">
                      <span>Membership expirations</span>
                      <strong>{activity.summary.membershipExpirations}</strong>
                      <small>Renewed memberships still count when the previous term ends.</small>
                    </article>
                  </div>
                  <div className="analytics-lower-grid">
                    <section className="plan-list analytics-panel" aria-label="Monthly membership trends">
                      <div className="section-heading">
                        <h2>Membership growth &amp; renewals</h2>
                        <span className="analytics-unit">confirmed operational records · monthly</span>
                      </div>
                      <div className="analytics-chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={activity.monthly} margin={{ top: 10, right: 12, left: 8, bottom: 4 }}>
                            <CartesianGrid stroke="rgba(245,245,245,.1)" strokeDasharray="3 3" />
                            <XAxis dataKey="label" stroke="#a6a8ad" tickLine={false} />
                            <YAxis stroke="#a6a8ad" allowDecimals={false} tickLine={false} />
                            <Tooltip contentStyle={{ background: "#1c2027", border: "1px solid rgba(245,245,245,.18)", color: "#f5f5f5" }} />
                            <Legend />
                            <Bar dataKey="newMemberAccounts" fill="#79b8ff" name="New member accounts" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="newMemberships" fill="#a6f35c" name="New memberships" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="renewals" fill="#e6c269" name="Renewals" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="membershipExpirations" fill="#ef8c74" name="Membership expirations" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>

                    <section className="plan-list analytics-panel" aria-label="Membership purchases by plan">
                      <div className="section-heading">
                        <h2>Membership purchases by plan</h2>
                        <span className="analytics-unit">{activity.planBreakdown.length} plans</span>
                      </div>
                      {activity.planBreakdown.length === 0
                        ? <p className="plans-message">No confirmed membership purchases in this date range.</p>
                        : (
                          <div className="analytics-account-list">
                            {activity.planBreakdown.map((plan) => (
                              <div className="analytics-account-row" key={`${plan.planId}-${plan.name}-${plan.type}`}>
                                <span>
                                  <strong>{plan.name}</strong>
                                  <small>{plan.type} · {plan.memberships} confirmed purchases · {plan.renewals} renewals</small>
                                </span>
                                <b>{currency.format(plan.revenueCents / 100)}</b>
                              </div>
                            ))}
                          </div>
                        )}
                    </section>
                  </div>
                  <section className="plan-list analytics-panel" aria-label="Member check-ins and daily pass admissions">
                    <div className="section-heading">
                      <h2>Member and daily-pass visits</h2>
                      <span className="analytics-unit">admissions · monthly</span>
                    </div>
                    <div className="analytics-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activity.monthly} margin={{ top: 10, right: 12, left: 8, bottom: 4 }}>
                          <CartesianGrid stroke="rgba(245,245,245,.1)" strokeDasharray="3 3" />
                          <XAxis dataKey="label" stroke="#a6a8ad" tickLine={false} />
                          <YAxis stroke="#a6a8ad" allowDecimals={false} tickLine={false} />
                          <Tooltip contentStyle={{ background: "#1c2027", border: "1px solid rgba(245,245,245,.18)", color: "#f5f5f5" }} />
                          <Legend />
                          <Bar dataKey="memberCheckIns" fill="#a6f35c" name="Member check-ins" radius={[3, 3, 0, 0]} />
                          <Bar dataKey="dailyPassAdmissions" fill="#79b8ff" name="Daily-pass admissions" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                </>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
