import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  cancelExpenseDraft,
  createExpense,
  createExpenseCategory,
  createRecurringExpenseSchedule,
  generateRecurringExpenseDrafts,
  getExpenseOptions,
  getExpenses,
  getRecurringExpenseSchedules,
  postExpenseDraft,
  setRecurringExpenseActive,
  uploadExpenseReceipt
} from "./expenseApi.js";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

function currentManilaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function currentManilaMonth() {
  return currentManilaDate().slice(0, 7);
}

function monthRange(month) {
  const [year, value] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
  return { from: `${month}-01`, to: end };
}

function initialExpenseForm() {
  return {
    expenseDate: currentManilaDate(),
    description: "",
    vendor: "",
    amount: "",
    expenseAccountId: "",
    creditAccountId: "",
    receipt: null
  };
}

function initialScheduleForm() {
  return {
    description: "",
    vendor: "",
    amount: "",
    expenseAccountId: "",
    creditAccountId: "",
    startMonth: currentManilaMonth(),
    dayOfMonth: "1"
  };
}

function toCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export default function AdminExpensesPage() {
  const { logout } = useAuth();
  const [month, setMonth] = useState(currentManilaMonth);
  const [expenseForm, setExpenseForm] = useState(initialExpenseForm);
  const [scheduleForm, setScheduleForm] = useState(initialScheduleForm);
  const [categoryForm, setCategoryForm] = useState({ name: "", description: "" });
  const [options, setOptions] = useState({ expenseCategories: [], creditAccounts: [] });
  const [expenses, setExpenses] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { from, to } = monthRange(month);
      const [expenseOptions, expenseResult, scheduleResult] = await Promise.all([
        getExpenseOptions(),
        getExpenses({ from, to }),
        getRecurringExpenseSchedules()
      ]);
      setOptions(expenseOptions);
      setExpenses(expenseResult.expenses);
      setSchedules(scheduleResult.schedules);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeScheduleCount = useMemo(
    () => schedules.filter((schedule) => schedule.isActive && schedule.startMonth <= month).length,
    [month, schedules]
  );

  function updateExpenseField(event) {
    const { name, value, files } = event.target;
    setExpenseForm((current) => ({ ...current, [name]: name === "receipt" ? files?.[0] || null : value }));
  }

  function updateScheduleField(event) {
    setScheduleForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submitExpense(event) {
    event.preventDefault();
    const amountCents = toCents(expenseForm.amount);
    if (!amountCents) {
      setError("Enter an expense amount greater than zero.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createExpense({
        expenseDate: expenseForm.expenseDate,
        description: expenseForm.description,
        vendor: expenseForm.vendor,
        amountCents: String(amountCents),
        expenseAccountId: expenseForm.expenseAccountId,
        creditAccountId: expenseForm.creditAccountId,
        receipt: expenseForm.receipt
      });
      setExpenseForm(initialExpenseForm());
      setNotice("Expense saved as a draft. Review it and post it to include it in analytics.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitSchedule(event) {
    event.preventDefault();
    const amountCents = toCents(scheduleForm.amount);
    if (!amountCents) {
      setError("Enter a recurring expense amount greater than zero.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createRecurringExpenseSchedule({
        description: scheduleForm.description,
        vendor: scheduleForm.vendor,
        amountCents,
        expenseAccountId: scheduleForm.expenseAccountId,
        creditAccountId: scheduleForm.creditAccountId,
        startMonth: scheduleForm.startMonth,
        dayOfMonth: Number(scheduleForm.dayOfMonth)
      });
      setScheduleForm(initialScheduleForm());
      setNotice("Monthly schedule saved. Generate drafts for a month when you are ready to review them.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCategory(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { category } = await createExpenseCategory(categoryForm);
      setCategoryForm({ name: "", description: "" });
      setNotice(`${category.name} added as an expense category.`);
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function generateDrafts() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await generateRecurringExpenseDrafts(month);
      setNotice(result.generatedCount
        ? `${result.generatedCount} recurring expense draft${result.generatedCount === 1 ? "" : "s"} created for ${month}.`
        : `No new drafts were created for ${month}; they may already exist or no active schedules apply.`);
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function postDraft(expense) {
    if (!window.confirm(`Post ${currency.format(expense.amountCents / 100)} for ${expense.description}? It will be included in financial analytics.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postExpenseDraft(expense.id);
      setNotice("Expense posted and included in financial analytics.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft(expense) {
    if (!window.confirm(`Cancel the unposted draft for ${expense.description}? It will be removed and will not affect analytics.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cancelExpenseDraft(expense.id);
      setNotice("Expense draft cancelled. It was not included in analytics.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function attachReceipt(expense, receipt) {
    if (!receipt) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await uploadExpenseReceipt(expense.id, receipt);
      setNotice("Receipt uploaded to the expense record.");
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleSchedule(schedule) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await setRecurringExpenseActive(schedule.id, !schedule.isActive);
      setNotice(schedule.isActive ? "Recurring expense schedule paused." : "Recurring expense schedule resumed.");
      await loadData();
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
        <nav className="header-actions" aria-label="Expense navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/analytics">Analytics</Link>
          <Link className="button button-quiet" to="/admin/finance">Capital &amp; balances</Link>
          <Link className="button button-quiet" to="/admin/chart-of-accounts">Accounts</Link>
          <Link className="button button-quiet" to="/admin/accounting">Accounting</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content accounting-content">
        <p className="eyebrow">ADMIN · EXPENSE MANAGEMENT</p>
        <h1>Record gym expenses.</h1>
        <p className="plans-intro">Record bills, caretaker salary, maintenance, rent, supplies, and other costs. New expenses are drafts; only reviewed and posted expenses appear in analytics. Receipts stay private to admins.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}

        <div className="accounting-controls-grid expense-forms-grid">
          <form className="plan-list plan-editor expense-form" onSubmit={submitExpense}>
            <div className="section-heading">
              <div><p className="eyebrow">ONE-TIME EXPENSE</p><h2>Record an expense</h2></div>
            </div>
            <label>Description<input maxLength="200" name="description" onChange={updateExpenseField} required value={expenseForm.description} placeholder="Electric bill, caretaker salary, treadmill repair" /></label>
            <label>Vendor or recipient<input maxLength="120" name="vendor" onChange={updateExpenseField} value={expenseForm.vendor} placeholder="Utility provider or staff name" /></label>
            <div className="expense-field-row">
              <label>Amount (PHP)<input min="0.01" name="amount" onChange={updateExpenseField} required step="0.01" type="number" value={expenseForm.amount} /></label>
              <label>Date<input name="expenseDate" onChange={updateExpenseField} required type="date" value={expenseForm.expenseDate} /></label>
            </div>
            <label>Expense category
              <select name="expenseAccountId" onChange={updateExpenseField} required value={expenseForm.expenseAccountId}>
                <option value="">Select a category</option>
                {options.expenseCategories.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
            <label>Paid from / liability account
              <select name="creditAccountId" onChange={updateExpenseField} required value={expenseForm.creditAccountId}>
                <option value="">Select cash, bank, or payable</option>
                {options.creditAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
            <label>Receipt (PDF, JPG, PNG, or WebP; up to 5 MB)<input accept="application/pdf,image/jpeg,image/png,image/webp" name="receipt" onChange={updateExpenseField} type="file" /></label>
            <button className="button button-accent submit-button" disabled={busy || loading || options.expenseCategories.length === 0 || options.creditAccounts.length === 0} type="submit">{busy ? "Saving…" : "Save expense draft"}</button>
          </form>

          <form className="plan-list plan-editor expense-form" onSubmit={submitSchedule}>
            <div className="section-heading">
              <div><p className="eyebrow">RECURRING MONTHLY</p><h2>Create a schedule</h2></div>
            </div>
            <p className="accounting-help">Schedules create a draft only when you choose “Generate drafts.” Nothing is automatically posted to the ledger.</p>
            <label>Description<input maxLength="200" name="description" onChange={updateScheduleField} required value={scheduleForm.description} placeholder="Monthly caretaker salary" /></label>
            <label>Vendor or recipient<input maxLength="120" name="vendor" onChange={updateScheduleField} value={scheduleForm.vendor} placeholder="Staff name or service provider" /></label>
            <div className="expense-field-row">
              <label>Amount (PHP)<input min="0.01" name="amount" onChange={updateScheduleField} required step="0.01" type="number" value={scheduleForm.amount} /></label>
              <label>Day of month<input max="28" min="1" name="dayOfMonth" onChange={updateScheduleField} required type="number" value={scheduleForm.dayOfMonth} /></label>
            </div>
            <label>First month<input min="2000-01" name="startMonth" onChange={updateScheduleField} required type="month" value={scheduleForm.startMonth} /></label>
            <label>Expense category
              <select name="expenseAccountId" onChange={updateScheduleField} required value={scheduleForm.expenseAccountId}>
                <option value="">Select a category</option>
                {options.expenseCategories.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
            <label>Paid from / liability account
              <select name="creditAccountId" onChange={updateScheduleField} required value={scheduleForm.creditAccountId}>
                <option value="">Select cash, bank, or payable</option>
                {options.creditAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
            <button className="button button-accent submit-button" disabled={busy || loading || options.expenseCategories.length === 0 || options.creditAccounts.length === 0} type="submit">{busy ? "Saving…" : "Save monthly schedule"}</button>
          </form>
        </div>

        <form className="plan-list plan-editor expense-category-form" onSubmit={submitCategory}>
          <div className="section-heading">
            <div><p className="eyebrow">CUSTOM CATEGORIES</p><h2>Add an expense category</h2></div>
          </div>
          <p className="accounting-help">Create additional categories for expenses not already listed. Categories are chart-of-account entries used in reports.</p>
          <label>Category name<input maxLength="120" onChange={(event) => setCategoryForm((current) => ({ ...current, name: event.target.value }))} required value={categoryForm.name} placeholder="Internet, permits, equipment, etc." /></label>
          <label>Description (optional)<input maxLength="300" onChange={(event) => setCategoryForm((current) => ({ ...current, description: event.target.value }))} value={categoryForm.description} /></label>
          <button className="button button-quiet submit-button" disabled={busy || loading} type="submit">{busy ? "Saving…" : "Add category"}</button>
        </form>

        <section className="plan-list accounting-entry-list">
          <div className="section-heading expense-history-heading">
            <div><p className="eyebrow">EXPENSE HISTORY</p><h2>Review and post expenses</h2></div>
            <div className="expense-month-actions">
              <label>Month<input onChange={(event) => setMonth(event.target.value)} type="month" value={month} /></label>
              <button className="button button-quiet" disabled={busy || loading || activeScheduleCount === 0} onClick={generateDrafts} type="button">
                Generate monthly drafts
              </button>
              <button className="text-button" disabled={busy || loading} onClick={loadData} type="button">Refresh</button>
            </div>
          </div>
          {loading && <p className="plans-message" role="status">Loading expense records…</p>}
          {!loading && expenses.length === 0 && <p className="plans-message">No expenses recorded for {month}.</p>}
          <div className="admin-plan-items">
            {expenses.map((expense) => (
              <article className="accounting-entry-card" key={expense.id}>
                <div className="accounting-entry-heading">
                  <div>
                    <strong>{expense.description}</strong>
                    <span>{expense.expenseDate.slice(0, 10)} · {expense.expenseAccount?.name} · {expense.vendor || "No vendor/recipient"}</span>
                  </div>
                  <div className="expense-entry-actions">
                    <strong>{currency.format(expense.amountCents / 100)}</strong>
                    <span className={`plan-status ${expense.status === "posted" ? "status-active" : "status-pending_verification"}`}>{expense.status}</span>
                    {expense.hasReceipt && <a className="text-link" href={expense.receiptUrl} rel="noreferrer" target="_blank">View receipt</a>}
                    {!expense.hasReceipt && (
                      <label className="button button-quiet receipt-upload-button">
                        Add receipt
                        <input
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          disabled={busy}
                          onChange={(event) => attachReceipt(expense, event.target.files?.[0])}
                          type="file"
                        />
                      </label>
                    )}
                    {expense.status === "draft" && (
                      <>
                        <button className="button button-accent" disabled={busy} onClick={() => postDraft(expense)} type="button">Review &amp; post</button>
                        <button className="button button-quiet" disabled={busy} onClick={() => cancelDraft(expense)} type="button">Cancel draft</button>
                      </>
                    )}
                  </div>
                </div>
                <p className="accounting-help">{expense.status === "draft" ? "Not included in analytics until posted." : `Paid from / credited to: ${expense.creditAccount?.name || "account"}`}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="plan-list accounting-entry-list">
          <div className="section-heading"><div><p className="eyebrow">MONTHLY SCHEDULES</p><h2>Recurring expenses</h2></div></div>
          {!schedules.length && <p className="plans-message">No recurring expense schedules yet.</p>}
          <div className="admin-plan-items">
            {schedules.map((schedule) => (
              <article className="accounting-entry-card recurring-expense-row" key={schedule.id}>
                <div className="accounting-entry-heading">
                  <div>
                    <strong>{schedule.description}</strong>
                    <span>{schedule.expenseAccount.name} · {schedule.vendor || "No vendor/recipient"} · day {schedule.dayOfMonth} · from {schedule.startMonth}</span>
                  </div>
                  <div className="expense-entry-actions">
                    <strong>{currency.format(schedule.amountCents / 100)}</strong>
                    <span className={`plan-status ${schedule.isActive ? "status-active" : "status-inactive"}`}>{schedule.isActive ? "active" : "paused"}</span>
                    <button className="button button-quiet" disabled={busy} onClick={() => toggleSchedule(schedule)} type="button">{schedule.isActive ? "Pause" : "Resume"}</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}
