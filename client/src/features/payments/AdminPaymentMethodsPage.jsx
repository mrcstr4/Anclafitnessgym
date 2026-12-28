import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { createPaymentMethod, getAdminPaymentMethods, updatePaymentMethod } from "../memberships/membershipPlansApi.js";

const emptyForm = { name: "", instructions: "", requiresProofImage: true, isActive: false };

export default function AdminPaymentMethodsPage() {
  const { logout } = useAuth();
  const [methods, setMethods] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMethods = useCallback(async () => {
    try {
      setError("");
      const result = await getAdminPaymentMethods();
      setMethods(result.methods);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMethods();
  }, [loadMethods]);

  function editMethod(method) {
    setEditingId(method.id);
    setForm({
      name: method.name,
      instructions: method.instructions,
      requiresProofImage: method.requiresProofImage,
      isActive: method.isActive
    });
  }

  function resetForm() {
    setEditingId("");
    setForm(emptyForm);
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = editingId
        ? await updatePaymentMethod(editingId, form)
        : await createPaymentMethod(form);
      setMethods((current) => editingId
        ? current.map((item) => item.id === result.method.id ? result.method : item)
        : [...current, result.method].sort((a, b) => a.name.localeCompare(b.name)));
      setNotice(editingId ? "Payment method updated." : "Payment method added.");
      resetForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(method) {
    setError("");
    setNotice("");
    try {
      const result = await updatePaymentMethod(method.id, { isActive: !method.isActive });
      setMethods((current) => current.map((item) => item.id === method.id ? result.method : item));
      setNotice(result.method.isActive ? "Payment method enabled." : "Payment method disabled.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Admin navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/payments">Review payments</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · PAYMENT SETTINGS</p>
        <h1>Payment methods</h1>
        <p className="plans-intro">Add only payment methods and instructions confirmed by the gym. Enabling a method makes it available to members.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}
        <div className="admin-plans-layout">
          <form className="plan-editor" onSubmit={submit}>
            <div className="section-heading">
              <h2>{editingId ? "Edit method" : "Add a method"}</h2>
              {editingId && <button className="text-button" onClick={resetForm} type="button">Cancel edit</button>}
            </div>
            <label>
              Method name
              <input maxLength="80" onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} required value={form.name} />
            </label>
            <label>
              Payment instructions
              <textarea maxLength="1000" onChange={(event) => setForm((value) => ({ ...value, instructions: event.target.value }))} rows="4" value={form.instructions} />
            </label>
            <label className="checkbox-label">
              <input checked={form.requiresProofImage} onChange={(event) => setForm((value) => ({ ...value, requiresProofImage: event.target.checked }))} type="checkbox" />
              Require transaction screenshot or photo
            </label>
            <label className="checkbox-label">
              <input checked={form.isActive} onChange={(event) => setForm((value) => ({ ...value, isActive: event.target.checked }))} type="checkbox" />
              Make available to members
            </label>
            <button className="button button-accent button-large submit-button" disabled={saving} type="submit">
              {saving ? "Saving…" : editingId ? "Save method" : "Add payment method"}
            </button>
          </form>
          <section className="plan-list" aria-labelledby="payment-method-list-heading">
            <div className="section-heading">
              <h2 id="payment-method-list-heading">Configured methods</h2>
              <button className="text-button" onClick={loadMethods} type="button">Refresh</button>
            </div>
            {loading && <p className="plans-message" role="status">Loading payment methods…</p>}
            {!loading && methods.length === 0 && <p className="plans-message">No payment methods configured yet.</p>}
            <div className="admin-plan-items">
              {methods.map((method) => (
                <article className="admin-plan-item" key={method.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <h3>{method.name}</h3>
                      <span className={`plan-status ${method.isActive ? "status-active" : "status-inactive"}`}>{method.isActive ? "available" : "disabled"}</span>
                    </div>
                    <p>{method.requiresProofImage ? "Transaction image required" : "Transaction image optional"}</p>
                    {method.instructions && <p className="instruction-preview">{method.instructions}</p>}
                  </div>
                  <div className="plan-item-actions">
                    <button className="text-button" onClick={() => editMethod(method)} type="button">Edit</button>
                    <button className="text-button" onClick={() => toggleActive(method)} type="button">{method.isActive ? "Disable" : "Enable"}</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
