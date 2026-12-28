import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  createMembershipPlan,
  getAdminMembershipPlans,
  updateMembershipPlan
} from "./membershipPlansApi.js";

const initialForm = {
  name: "",
  description: "",
  type: "monthly",
  durationCount: "1",
  pricePesos: "",
  status: "draft"
};

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});

function durationLabel(plan) {
  const unitLabel = plan.type === "daily" ? "day"
    : plan.type === "weekly" ? "week"
      : plan.type === "monthly" ? "month" : "year";
  return `${plan.durationCount} ${unitLabel}${plan.durationCount === 1 ? "" : "s"}`;
}

export default function AdminMembershipPlansPage() {
  const { user, logout } = useAuth();
  const [plans, setPlans] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPlans = useCallback(async () => {
    setError("");
    try {
      const result = await getAdminMembershipPlans();
      setPlans(result.plans);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function editPlan(plan) {
    setEditingId(plan.id);
    setNotice("");
    setError("");
    setForm({
      name: plan.name,
      description: plan.description || "",
      type: plan.type,
      durationCount: String(plan.durationCount),
      pricePesos: plan.priceCents === null ? "" : (plan.priceCents / 100).toFixed(2),
      status: plan.status
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditingId("");
    setForm(initialForm);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = editingId
        ? await updateMembershipPlan(editingId, form)
        : await createMembershipPlan(form);

      setPlans((current) => editingId
        ? current.map((plan) => plan.id === result.plan.id ? result.plan : plan)
        : [result.plan, ...current]);
      setNotice(editingId ? "Membership plan updated." : "Membership plan created.");
      resetForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(plan, status) {
    setError("");
    setNotice("");
    try {
      const result = await updateMembershipPlan(plan.id, { status });
      setPlans((current) => current.map((item) => item.id === plan.id ? result.plan : item));
      setNotice(status === "active" ? "Plan published." : "Plan unpublished.");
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
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>

      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · MEMBERSHIPS</p>
        <h1>Membership plans</h1>
        <p className="plans-intro">Set the real plan details and price. Only published plans with a configured price are shown publicly.</p>

        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}

        <div className="admin-plans-layout">
          <form className="plan-editor" onSubmit={submit}>
            <div className="section-heading">
              <h2>{editingId ? "Edit plan" : "Create a plan"}</h2>
              {editingId && <button className="text-button" onClick={resetForm} type="button">Cancel edit</button>}
            </div>
            <label>
              Plan name
              <input maxLength="100" name="name" onChange={updateField} required value={form.name} />
            </label>
            <label>
              Plan type
              <select name="type" onChange={updateField} value={form.type}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </label>
            <label>
              Duration ({form.type === "daily" ? "days" : form.type === "weekly" ? "weeks" : form.type === "monthly" ? "months" : "years"})
              <input max="365" min="1" name="durationCount" onChange={updateField} required type="number" value={form.durationCount} />
            </label>
            <label>
              Price (PHP)
              <input
                autoComplete="off"
                inputMode="decimal"
                maxLength="11"
                name="pricePesos"
                onChange={updateField}
                placeholder="Enter confirmed price"
                value={form.pricePesos}
              />
              <span className="field-note">Leave blank to save as a draft without a price.</span>
            </label>
            <label>
              Description (optional)
              <textarea maxLength="500" name="description" onChange={updateField} rows="3" value={form.description} />
            </label>
            <label>
              Publication status
              <select name="status" onChange={updateField} value={form.status}>
                <option value="draft">Draft</option>
                <option value="active">Published</option>
                <option value="inactive">Unpublished</option>
              </select>
            </label>
            <button className="button button-accent button-large submit-button" disabled={saving} type="submit">
              {saving ? "Saving…" : editingId ? "Save changes" : "Create plan"}
            </button>
          </form>

          <section className="plan-list" aria-labelledby="plan-list-heading">
            <div className="section-heading">
              <h2 id="plan-list-heading">All plans</h2>
              <button className="text-button" onClick={loadPlans} type="button">Refresh</button>
            </div>
            {loading && <p className="plans-message" role="status">Loading plans…</p>}
            {!loading && plans.length === 0 && <p className="plans-message">No plans created yet.</p>}
            <div className="admin-plan-items">
              {plans.map((plan) => (
                <article className="admin-plan-item" key={plan.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <h3>{plan.name}</h3>
                      <span className={`plan-status status-${plan.status}`}>{plan.status}</span>
                    </div>
                    <p>{plan.type} · {durationLabel(plan)}</p>
                    <strong>{plan.priceCents === null ? "Price not set" : currency.format(plan.priceCents / 100)}</strong>
                  </div>
                  <div className="plan-item-actions">
                    <button className="text-button" onClick={() => editPlan(plan)} type="button">Edit</button>
                    {plan.status === "active" ? (
                      <button className="text-button" onClick={() => changeStatus(plan, "inactive")} type="button">Unpublish</button>
                    ) : (
                      <button className="text-button" onClick={() => changeStatus(plan, "active")} type="button">Publish</button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
        <p className="admin-greeting">Signed in as {user.fullName}</p>
      </section>
    </main>
  );
}
