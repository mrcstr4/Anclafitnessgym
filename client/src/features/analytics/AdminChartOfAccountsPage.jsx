import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  createChartOfAccount,
  getChartOfAccounts,
  setChartOfAccountActive
} from "./chartOfAccountsApi.js";

const initialForm = {
  code: "",
  name: "",
  type: "expense",
  description: ""
};

const accountTypes = ["asset", "liability", "equity", "revenue", "expense"];

export default function AdminChartOfAccountsPage() {
  const { logout } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getChartOfAccounts();
      setAccounts(result.accounts);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submitAccount(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { account } = await createChartOfAccount(form);
      setForm(initialForm);
      setNotice(`${account.code} · ${account.name} added to the chart of accounts.`);
      await loadAccounts();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleAccount(account) {
    const isActive = !account.isActive;
    if (!isActive && !window.confirm(
      `Deactivate ${account.code} · ${account.name}? It will remain in historical reports but will no longer be selectable for new entries or expense schedules.`
    )) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await setChartOfAccountActive(account.id, isActive);
      setNotice(`${account.code} · ${account.name} ${isActive ? "activated" : "deactivated"}.`);
      await loadAccounts();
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
        <nav className="header-actions" aria-label="Chart of accounts navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/expenses">Expenses</Link>
          <Link className="button button-quiet" to="/admin/finance">Finance</Link>
          <Link className="button button-quiet" to="/admin/reports">Reports</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content accounting-content">
        <p className="eyebrow">ADMIN · ACCOUNTING SETUP</p>
        <h1>Chart of accounts</h1>
        <p className="plans-intro">Create operational accounts and deactivate unused custom accounts. Deactivated accounts remain in historical reports; posted journal history is never deleted.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}

        <form className="plan-list plan-editor expense-form chart-account-form" onSubmit={submitAccount}>
          <div className="section-heading">
            <div><p className="eyebrow">NEW OPERATIONAL ACCOUNT</p><h2>Add an account</h2></div>
          </div>
          <p className="accounting-help">Account codes must be unique. For cash-flow classification, use 10xx for cash/bank accounts, 15xx for fixed assets, and 2010 for Accounts Payable. Other liabilities and equity are classified as financing.</p>
          <div className="expense-field-row">
            <label>Account code
              <input
                autoComplete="off"
                maxLength="20"
                name="code"
                onChange={updateField}
                pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){1,19}"
                placeholder="e.g. 5080"
                required
                value={form.code}
              />
            </label>
            <label>Account type
              <select name="type" onChange={updateField} value={form.type}>
                {accountTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
          </div>
          <label>Account name
            <input maxLength="120" name="name" onChange={updateField} placeholder="e.g. Water Expense" required value={form.name} />
          </label>
          <label>Description (optional)
            <input maxLength="300" name="description" onChange={updateField} value={form.description} />
          </label>
          <button className="button button-accent submit-button" disabled={busy || loading} type="submit">
            {busy ? "Saving…" : "Add account"}
          </button>
        </form>

        <section className="plan-list accounting-entry-list" aria-label="Operational chart of accounts">
          <div className="section-heading">
            <div><p className="eyebrow">OPERATIONAL ACCOUNTS</p><h2>Manage accounts</h2></div>
            <button className="text-button" disabled={busy || loading} onClick={loadAccounts} type="button">Refresh</button>
          </div>
          <p className="accounting-help">Core accounts are protected because finance and expense workflows depend on them. Accounts used by drafts or active recurring schedules must be resolved before they can be deactivated.</p>
          {loading && <p className="plans-message" role="status">Loading chart of accounts…</p>}
          {!loading && accounts.length === 0 && <p className="plans-message">No operational accounts found.</p>}
          {!loading && accounts.length > 0 && (
            <div className="chart-account-table-wrap">
              <table className="chart-account-table">
                <thead>
                  <tr><th>Code</th><th>Name</th><th>Type</th><th>Description</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id}>
                      <td className="chart-account-code">{account.code}</td>
                      <td><strong>{account.name}</strong></td>
                      <td>{account.type}</td>
                      <td className="chart-account-description">{account.description || "—"}</td>
                      <td>
                        <span className={`plan-status ${account.isActive ? "status-active" : "status-inactive"}`}>
                          {account.isActive ? "active" : "inactive"}
                        </span>
                      </td>
                      <td>
                        <div className="chart-account-row-actions">
                          <button
                            className="button button-quiet"
                            disabled={busy || (account.isActive && !account.canDeactivate)}
                            onClick={() => toggleAccount(account)}
                            type="button"
                          >
                            {account.isActive ? "Deactivate" : "Activate"}
                          </button>
                          {account.isActive && !account.canDeactivate && <small className="chart-account-required">Core</small>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
