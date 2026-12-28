import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  closeAccountingPeriod,
  getAccountingPeriods,
  getJournalEntries,
  reverseJournalEntry
} from "./accountingApi.js";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const monthFormatter = new Intl.DateTimeFormat("en-PH", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Manila"
});
const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});

function currentManilaMonth() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit"
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
  return `${year}-${month}`;
}

function previousManilaMonth() {
  const current = currentManilaMonth().split("-").map(Number);
  const previous = new Date(Date.UTC(current[0], current[1] - 2, 1, 12));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(year, month) {
  return monthFormatter.format(new Date(Date.UTC(year, month - 1, 15, 12)));
}

function entryIsReversible(entry) {
  return entry.status === "posted" && entry.source !== "reversal" && !entry.reversalOf;
}

function isAlreadyReversed(entry, entries) {
  return entries.some((candidate) => candidate.reversalOf === entry.id);
}

export default function AdminAccountingPage() {
  const { logout } = useAuth();
  const [entries, setEntries] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [month, setMonth] = useState(previousManilaMonth);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAccountingData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [entryResult, periodResult] = await Promise.all([
        getJournalEntries(),
        getAccountingPeriods()
      ]);
      setEntries(entryResult.journalEntries);
      setPeriods(periodResult.periods);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountingData();
  }, [loadAccountingData]);

  async function submitReversal(event) {
    event.preventDefault();
    if (!selectedEntry || !reason.trim()) return;
    if (!window.confirm("This creates a permanent reversal entry in the current open month. The original entry will not be changed. Continue?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await reverseJournalEntry(selectedEntry.id, reason.trim());
      setSelectedEntry(null);
      setReason("");
      setNotice("Reversal posted. The original journal entry remains unchanged.");
      await loadAccountingData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitPeriodClose(event) {
    event.preventDefault();
    if (!window.confirm(`Close ${month}? Closed months cannot be reopened. Any corrections must be posted as reversals in an open month.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await closeAccountingPeriod(month);
      setNotice(`${formatMonth(result.period.year, result.period.month)} is now permanently closed.`);
      await loadAccountingData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Accounting navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/analytics">Analytics</Link>
          <Link className="button button-quiet" to="/admin/reports">Reports</Link>
          <Link className="button button-quiet" to="/admin/chart-of-accounts">Accounts</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content accounting-content">
        <p className="eyebrow">ADMIN · ACCOUNTING CONTROLS</p>
        <h1>Protect posted records.</h1>
        <p className="plans-intro">Posted entries cannot be edited or deleted. Correct a posted entry with a reversal, or permanently close a completed month to prevent new entries from being created or posted in it.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}
        {loading && <p className="plans-message" role="status">Loading accounting records…</p>}

        <div className="accounting-controls-grid">
          <section className="plan-list">
            <div className="section-heading">
              <div>
                <p className="eyebrow">PERIOD MANAGEMENT</p>
                <h2>Close a completed month</h2>
              </div>
            </div>
            <p className="accounting-help">Closed months are immutable. Resolve all drafts first; reversals and new transactions must be posted in an open month.</p>
            <form className="period-close-form" onSubmit={submitPeriodClose}>
              <label>
                Accounting month
                <input
                  max={previousManilaMonth()}
                  onChange={(event) => setMonth(event.target.value)}
                  required
                  type="month"
                  value={month}
                />
              </label>
              <button className="button button-accent" disabled={busy || loading || month >= currentManilaMonth()} type="submit">
                Close month permanently
              </button>
            </form>
            <div className="accounting-period-list">
              <h3>Recorded periods</h3>
              {periods.length === 0
                ? <p className="plans-message">No accounting periods have been closed yet.</p>
                : periods.map((period) => (
                  <div className="accounting-period-row" key={period.id}>
                    <span><strong>{formatMonth(period.year, period.month)}</strong><small>{period.closedAt ? `Closed ${dateFormatter.format(new Date(period.closedAt))}` : "Open"}</small></span>
                    <span className={`plan-status ${period.status === "closed" ? "status-expired" : "status-active"}`}>{period.status}</span>
                  </div>
                ))}
            </div>
          </section>

          <section className="plan-list">
            <div className="section-heading">
              <div>
                <p className="eyebrow">CORRECTIONS</p>
                <h2>Reverse a posted entry</h2>
              </div>
            </div>
            {selectedEntry ? (
              <form className="plan-editor accounting-reversal-form" onSubmit={submitReversal}>
                <p>Reversing: <strong>{selectedEntry.memo}</strong></p>
                <label>
                  Reason for reversal
                  <textarea maxLength="400" onChange={(event) => setReason(event.target.value)} required rows="3" value={reason} />
                </label>
                <div className="accounting-form-actions">
                  <button className="button button-accent" disabled={busy || !reason.trim()} type="submit">{busy ? "Posting reversal…" : "Post reversal"}</button>
                  <button className="button button-quiet" disabled={busy} onClick={() => { setSelectedEntry(null); setReason(""); }} type="button">Cancel</button>
                </div>
              </form>
            ) : (
              <p className="accounting-help">Choose a posted operational entry below. The reversal copies its lines with debits and credits swapped and records your reason.</p>
            )}
          </section>
        </div>

        <section className="plan-list accounting-entry-list">
          <div className="section-heading">
            <div>
              <p className="eyebrow">OPERATIONAL LEDGER</p>
              <h2>Recent journal entries</h2>
            </div>
            <button className="text-button" disabled={loading} onClick={loadAccountingData} type="button">Refresh</button>
          </div>
          {!loading && entries.length === 0 && <p className="plans-message">No operational journal entries found.</p>}
          <div className="admin-plan-items">
            {entries.map((entry) => {
              const hasReversal = isAlreadyReversed(entry, entries);
              return (
                <article className="accounting-entry-card" key={entry.id}>
                  <div className="accounting-entry-heading">
                    <div>
                      <strong>{entry.memo}</strong>
                      <span>{dateFormatter.format(new Date(entry.entryDate))} · {entry.source.replaceAll("_", " ")} · {entry.status}</span>
                    </div>
                    {entryIsReversible(entry) && !hasReversal && (
                      <button className="text-button" disabled={busy} onClick={() => { setSelectedEntry(entry); setReason(""); }} type="button">Reverse</button>
                    )}
                    {hasReversal && <span className="plan-status status-expired">reversed</span>}
                    {entry.source === "reversal" && <span className="plan-status status-scheduled">reversal</span>}
                  </div>
                  {entry.reversalOf && <p className="accounting-reversal-reference">Reverses entry {entry.reversalOf}</p>}
                  <div className="accounting-line-list">
                    {entry.lines.map((line, index) => (
                      <div className="accounting-line-row" key={`${entry.id}-${line.account?.id || index}`}>
                        <span>{line.account?.code} · {line.account?.name}</span>
                        <span>{line.debitCents > 0 ? `Dr ${currency.format(line.debitCents / 100)}` : `Cr ${currency.format(line.creditCents / 100)}`}</span>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </section>
    </main>
  );
}
