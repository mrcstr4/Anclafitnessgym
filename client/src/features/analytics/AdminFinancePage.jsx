import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  cancelFinanceDraft,
  createCapitalContribution,
  createFixedAsset,
  createLiabilityTransaction,
  createOpeningBalances,
  getFinanceJournalEntries,
  getFinanceOverview,
  getFixedAssets,
  postFinanceDraft
} from "./financeApi.js";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});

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

function toCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function emptyOpeningLine() {
  return { accountId: "", debit: "", credit: "" };
}

function accountOptions(accounts) {
  return accounts.map((account) => (
    <option key={account.id} value={account.id}>{account.code} · {account.name}</option>
  ));
}

function entryDateLabel(value) {
  return dateFormatter.format(new Date(value));
}

function entryAmount(line) {
  const amountCents = line.debitCents || line.creditCents;
  return `${line.debitCents ? "Dr" : "Cr"} ${currency.format(amountCents / 100)}`;
}

export default function AdminFinancePage() {
  const { logout } = useAuth();
  const today = manilaDate();
  const [overview, setOverview] = useState(null);
  const [fixedAssets, setFixedAssets] = useState([]);
  const [entries, setEntries] = useState([]);
  const [capitalForm, setCapitalForm] = useState({
    entryDate: today,
    description: "",
    amount: "",
    assetAccountId: ""
  });
  const [assetForm, setAssetForm] = useState({
    purchaseDate: today,
    name: "",
    description: "",
    cost: "",
    assetAccountId: "",
    creditAccountId: ""
  });
  const [liabilityForm, setLiabilityForm] = useState({
    entryDate: today,
    transactionType: "proceeds",
    description: "",
    amount: "",
    liabilityAccountId: "",
    assetAccountId: ""
  });
  const [openingDate, setOpeningDate] = useState(today);
  const [openingLines, setOpeningLines] = useState([emptyOpeningLine(), emptyOpeningLine()]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [overviewResult, assetResult, entryResult] = await Promise.all([
        getFinanceOverview(),
        getFixedAssets(),
        getFinanceJournalEntries()
      ]);
      setOverview(overviewResult.overview);
      setFixedAssets(assetResult.fixedAssets);
      setEntries(entryResult.journalEntries);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openingTotals = useMemo(() => openingLines.reduce((totals, line) => ({
    debitCents: totals.debitCents + (toCents(line.debit) || 0),
    creditCents: totals.creditCents + (toCents(line.credit) || 0)
  }), { debitCents: 0, creditCents: 0 }), [openingLines]);
  const openingLinesValid = openingLines
    .filter((line) => line.accountId || line.debit || line.credit)
    .length >= 2
    && openingLines
      .filter((line) => line.accountId || line.debit || line.credit)
      .every((line) => {
        const hasDebit = (toCents(line.debit) || 0) > 0;
        const hasCredit = (toCents(line.credit) || 0) > 0;
        return Boolean(line.accountId) && hasDebit !== hasCredit;
      });

  function updateForm(setter, event) {
    setter((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submitDraft(createRequest, payload, successMessage) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createRequest(payload);
      setNotice(`${successMessage} Saved as a draft. Review and post it to update balances.`);
      await loadData();
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitCapital(event) {
    event.preventDefault();
    const amountCents = toCents(capitalForm.amount);
    if (!amountCents) return setError("Enter a contribution amount greater than zero.");
    const saved = await submitDraft(createCapitalContribution, {
      entryDate: capitalForm.entryDate,
      description: capitalForm.description,
      amountCents,
      assetAccountId: capitalForm.assetAccountId
    }, "Owner contribution.");
    if (saved) setCapitalForm({ entryDate: today, description: "", amount: "", assetAccountId: "" });
  }

  async function submitAsset(event) {
    event.preventDefault();
    const costCents = toCents(assetForm.cost);
    if (!costCents) return setError("Enter an asset cost greater than zero.");
    const saved = await submitDraft(createFixedAsset, {
      purchaseDate: assetForm.purchaseDate,
      name: assetForm.name,
      description: assetForm.description,
      costCents,
      assetAccountId: assetForm.assetAccountId,
      creditAccountId: assetForm.creditAccountId
    }, "Fixed asset.");
    if (saved) {
      setAssetForm({
        purchaseDate: today,
        name: "",
        description: "",
        cost: "",
        assetAccountId: "",
        creditAccountId: ""
      });
    }
  }

  async function submitLiability(event) {
    event.preventDefault();
    const amountCents = toCents(liabilityForm.amount);
    if (!amountCents) return setError("Enter a liability amount greater than zero.");
    const saved = await submitDraft(createLiabilityTransaction, {
      entryDate: liabilityForm.entryDate,
      transactionType: liabilityForm.transactionType,
      description: liabilityForm.description,
      amountCents,
      liabilityAccountId: liabilityForm.liabilityAccountId,
      assetAccountId: liabilityForm.assetAccountId
    }, "Liability transaction.");
    if (saved) {
      setLiabilityForm({
        entryDate: today,
        transactionType: "proceeds",
        description: "",
        amount: "",
        liabilityAccountId: "",
        assetAccountId: ""
      });
    }
  }

  function updateOpeningLine(index, event) {
    setOpeningLines((current) => current.map((line, lineIndex) => (
      lineIndex === index ? { ...line, [event.target.name]: event.target.value } : line
    )));
  }

  async function submitOpeningBalances(event) {
    event.preventDefault();
    const lines = openingLines
      .filter((line) => line.accountId || line.debit || line.credit)
      .map((line) => ({
        accountId: line.accountId,
        debitCents: toCents(line.debit) || 0,
        creditCents: toCents(line.credit) || 0
      }));
    if (!openingLinesValid || openingTotals.debitCents <= 0 || openingTotals.debitCents !== openingTotals.creditCents) {
      setError("Opening balance debits and credits must match and be greater than zero.");
      return;
    }
    await submitDraft(createOpeningBalances, { entryDate: openingDate, lines }, "Opening balances.");
  }

  async function postDraft(entry) {
    if (!window.confirm(`Post “${entry.memo}”? This records it in the ledger and updates account balances.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postFinanceDraft(entry.id);
      setNotice("Journal entry posted. Account balances are updated.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft(entry) {
    if (!window.confirm(`Cancel “${entry.memo}”? The draft and any linked fixed-asset record will be removed.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cancelFinanceDraft(entry.id);
      setNotice("Draft cancelled; it was not included in account balances.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const assetFundingAccounts = overview
    ? [...overview.cashAccounts, ...overview.liabilityAccounts]
    : [];
  const openingBalanced = openingLinesValid
    && openingTotals.debitCents > 0
    && openingTotals.debitCents === openingTotals.creditCents;

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Finance navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/analytics">Analytics</Link>
          <Link className="button button-quiet" to="/admin/expenses">Expenses</Link>
          <Link className="button button-quiet" to="/admin/chart-of-accounts">Accounts</Link>
          <Link className="button button-quiet" to="/admin/accounting">Accounting</Link>
          <Link className="button button-quiet" to="/admin/reports">Reports</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content accounting-content">
        <p className="eyebrow">ADMIN · CAPITAL AND BALANCES</p>
        <h1>Manage gym finances.</h1>
        <p className="plans-intro">Record owner contributions, equipment purchases, loan proceeds and repayments, and initial account balances. Each transaction is a draft until reviewed and posted. No depreciation is calculated in this version.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}
        {loading && <p className="plans-message" role="status">Loading financial accounts…</p>}

        {overview && (
          <>
            <section className="finance-balance-panel plan-list" aria-label="Current balance sheet account balances">
              <div className="section-heading">
                <div><p className="eyebrow">POSTED BALANCES</p><h2>Assets, liabilities, and equity</h2></div>
                <button className="text-button" disabled={busy || loading} onClick={loadData} type="button">Refresh</button>
              </div>
              <p className="accounting-help">Balances include posted operational entries only. These are account totals, not a complete financial statement.</p>
              <div className="finance-total-grid">
                <article><span>Assets</span><strong>{currency.format(overview.totals.assetsCents / 100)}</strong></article>
                <article><span>Liabilities</span><strong>{currency.format(overview.totals.liabilitiesCents / 100)}</strong></article>
                <article><span>Equity accounts</span><strong>{currency.format(overview.totals.equityCents / 100)}</strong></article>
              </div>
              <div className="finance-account-groups">
                {[["Assets", overview.assetAccounts], ["Liabilities", overview.liabilityAccounts], ["Equity", overview.equityAccounts]].map(([label, accounts]) => (
                  <section key={label}>
                    <h3>{label}</h3>
                    {accounts.map((account) => (
                      <div className="finance-balance-row" key={account.id}>
                        <span>{account.code} · {account.name}</span>
                        <strong>{currency.format(account.balanceCents / 100)}</strong>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </section>

            <div className="accounting-controls-grid finance-forms-grid">
              <form className="plan-list plan-editor finance-form" onSubmit={submitCapital}>
                <div className="section-heading"><div><p className="eyebrow">OWNER EQUITY</p><h2>Record a capital contribution</h2></div></div>
                <p className="accounting-help">Debits the asset account receiving the funds and credits Owner Capital. This ledger record does not change `ROI_INVESTED_CAPITAL_PHP`; keep that setting aligned with your confirmed total investment.</p>
                <label>Date<input name="entryDate" onChange={(event) => updateForm(setCapitalForm, event)} required type="date" value={capitalForm.entryDate} /></label>
                <label>Description<input maxLength="200" name="description" onChange={(event) => updateForm(setCapitalForm, event)} required value={capitalForm.description} placeholder="Initial owner contribution" /></label>
                <label>Amount (PHP)<input min="0.01" name="amount" onChange={(event) => updateForm(setCapitalForm, event)} required step="0.01" type="number" value={capitalForm.amount} /></label>
                <label>Received into
                  <select name="assetAccountId" onChange={(event) => updateForm(setCapitalForm, event)} required value={capitalForm.assetAccountId}>
                    <option value="">Select cash or bank account</option>{accountOptions(overview.cashAccounts)}
                  </select>
                </label>
                <button className="button button-accent submit-button" disabled={busy || loading} type="submit">Save contribution draft</button>
              </form>

              <form className="plan-list plan-editor finance-form" onSubmit={submitAsset}>
                <div className="section-heading"><div><p className="eyebrow">FIXED ASSETS · NO DEPRECIATION</p><h2>Record equipment or an asset</h2></div></div>
                <p className="accounting-help">Purchases are recorded as assets, not operating expenses. Track purchase cost and date; depreciation is not calculated automatically.</p>
                <label>Asset name<input maxLength="120" name="name" onChange={(event) => updateForm(setAssetForm, event)} required value={assetForm.name} placeholder="Treadmill, weights, air conditioner" /></label>
                <label>Description (optional)<input maxLength="300" name="description" onChange={(event) => updateForm(setAssetForm, event)} value={assetForm.description} /></label>
                <div className="finance-field-row">
                  <label>Purchase date<input name="purchaseDate" onChange={(event) => updateForm(setAssetForm, event)} required type="date" value={assetForm.purchaseDate} /></label>
                  <label>Cost (PHP)<input min="0.01" name="cost" onChange={(event) => updateForm(setAssetForm, event)} required step="0.01" type="number" value={assetForm.cost} /></label>
                </div>
                <label>Asset category
                  <select name="assetAccountId" onChange={(event) => updateForm(setAssetForm, event)} required value={assetForm.assetAccountId}>
                    <option value="">Select fixed-asset category</option>{accountOptions(overview.fixedAssetAccounts)}
                  </select>
                </label>
                <label>Paid from / liability
                  <select name="creditAccountId" onChange={(event) => updateForm(setAssetForm, event)} required value={assetForm.creditAccountId}>
                    <option value="">Select funding account</option>{accountOptions(assetFundingAccounts)}
                  </select>
                </label>
                <button className="button button-accent submit-button" disabled={busy || loading} type="submit">Save asset draft</button>
              </form>

              <form className="plan-list plan-editor finance-form" onSubmit={submitLiability}>
                <div className="section-heading"><div><p className="eyebrow">LIABILITIES</p><h2>Record loan proceeds or repayment</h2></div></div>
                <p className="accounting-help">Unpaid operating bills can be entered on the Expenses page using Accounts Payable. Use this form for loan proceeds and repayments.</p>
                <label>Transaction
                  <select name="transactionType" onChange={(event) => updateForm(setLiabilityForm, event)} value={liabilityForm.transactionType}>
                    <option value="proceeds">Loan proceeds received</option>
                    <option value="repayment">Repayment</option>
                  </select>
                </label>
                <label>Date<input name="entryDate" onChange={(event) => updateForm(setLiabilityForm, event)} required type="date" value={liabilityForm.entryDate} /></label>
                <label>Description<input maxLength="200" name="description" onChange={(event) => updateForm(setLiabilityForm, event)} required value={liabilityForm.description} placeholder="Loan from lender" /></label>
                <label>Amount (PHP)<input min="0.01" name="amount" onChange={(event) => updateForm(setLiabilityForm, event)} required step="0.01" type="number" value={liabilityForm.amount} /></label>
                <label>Liability account
                  <select name="liabilityAccountId" onChange={(event) => updateForm(setLiabilityForm, event)} required value={liabilityForm.liabilityAccountId}>
                    <option value="">Select liability account</option>{accountOptions(overview.liabilityAccounts)}
                  </select>
                </label>
                <label>{liabilityForm.transactionType === "proceeds" ? "Deposited into" : "Paid from"}
                  <select name="assetAccountId" onChange={(event) => updateForm(setLiabilityForm, event)} required value={liabilityForm.assetAccountId}>
                    <option value="">Select cash or bank account</option>{accountOptions(overview.cashAccounts)}
                  </select>
                </label>
                <button className="button button-accent submit-button" disabled={busy || loading} type="submit">Save liability draft</button>
              </form>
            </div>

            <section className="plan-list plan-editor finance-opening-form">
              <div className="section-heading"><div><p className="eyebrow">INITIAL SETUP · ONE TIME</p><h2>Enter opening balances</h2></div></div>
              <p className="accounting-help">Enter confirmed asset, liability, and equity balances as of the selected date. Total debits must equal total credits. You can only create one initial opening-balance entry; correct a posted entry with a reversal and a new journal entry.</p>
              {overview.openingBalancesExists ? (
                <p className="plans-notice" role="status">Initial opening balances already have a ledger entry. Review it in the journal history below.</p>
              ) : (
                <form className="opening-balance-editor" onSubmit={submitOpeningBalances}>
                  <label>Opening balance date<input onChange={(event) => setOpeningDate(event.target.value)} required type="date" value={openingDate} /></label>
                  <div className="opening-balance-lines">
                    {openingLines.map((line, index) => (
                      <div className="opening-balance-line" key={index}>
                        <label>Account<select name="accountId" onChange={(event) => updateOpeningLine(index, event)} required value={line.accountId}>
                          <option value="">Select account</option>{accountOptions(overview.openingBalanceAccounts)}
                        </select></label>
                        <label>Debit (PHP)<input min="0" name="debit" onChange={(event) => updateOpeningLine(index, event)} step="0.01" type="number" value={line.debit} /></label>
                        <label>Credit (PHP)<input min="0" name="credit" onChange={(event) => updateOpeningLine(index, event)} step="0.01" type="number" value={line.credit} /></label>
                        <button className="button button-quiet" disabled={openingLines.length <= 2} onClick={() => setOpeningLines((current) => current.filter((_, lineIndex) => lineIndex !== index))} type="button">Remove</button>
                      </div>
                    ))}
                  </div>
                  <div className="opening-balance-actions">
                    <button className="button button-quiet" onClick={() => setOpeningLines((current) => [...current, emptyOpeningLine()])} type="button">Add account line</button>
                    <p className={openingBalanced ? "opening-balanced" : "opening-unbalanced"}>
                      Debits {currency.format(openingTotals.debitCents / 100)} · Credits {currency.format(openingTotals.creditCents / 100)}
                    </p>
                    <button className="button button-accent" disabled={busy || loading || !openingBalanced} type="submit">Save opening-balance draft</button>
                  </div>
                </form>
              )}
            </section>

            <section className="plan-list accounting-entry-list">
              <div className="section-heading"><div><p className="eyebrow">ASSET REGISTER</p><h2>Fixed assets at purchase cost</h2></div></div>
              {!fixedAssets.length && <p className="plans-message">No fixed assets have been recorded.</p>}
              <div className="admin-plan-items">
                {fixedAssets.map((asset) => (
                  <article className="accounting-entry-card" key={asset.id}>
                    <div className="accounting-entry-heading">
                      <div><strong>{asset.name}</strong><span>{entryDateLabel(asset.purchaseDate)} · {asset.assetAccount.name} · no depreciation</span></div>
                      <div className="expense-entry-actions"><strong>{currency.format(asset.costCents / 100)}</strong><span className={`plan-status ${asset.status === "posted" ? "status-active" : "status-pending_verification"}`}>{asset.status}</span></div>
                    </div>
                    {asset.description && <p className="accounting-help">{asset.description}</p>}
                  </article>
                ))}
              </div>
            </section>

            <section className="plan-list accounting-entry-list">
              <div className="section-heading"><div><p className="eyebrow">FINANCE JOURNAL</p><h2>Capital, liability, and opening entries</h2></div></div>
              {!entries.length && <p className="plans-message">No capital, liability, or opening-balance entries yet.</p>}
              <div className="admin-plan-items">
                {entries.map((entry) => (
                  <article className="accounting-entry-card" key={entry.id}>
                    <div className="accounting-entry-heading">
                      <div><strong>{entry.memo}</strong><span>{entryDateLabel(entry.entryDate)} · {entry.source.replaceAll("_", " ")} · {entry.status}</span></div>
                      <div className="expense-entry-actions">
                        {entry.status === "draft" && <button className="button button-accent" disabled={busy} onClick={() => postDraft(entry)} type="button">Review &amp; post</button>}
                        {entry.status === "draft" && <button className="button button-quiet" disabled={busy} onClick={() => cancelDraft(entry)} type="button">Cancel draft</button>}
                      </div>
                    </div>
                    <div className="accounting-line-list">
                      {entry.lines.map((line, index) => (
                        <div className="accounting-line-row" key={`${entry.id}-${index}`}>
                          <span>{line.account?.code} · {line.account?.name} {line.description && `· ${line.description}`}</span>
                          <span>{entryAmount(line)}</span>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </section>
    </main>
  );
}
