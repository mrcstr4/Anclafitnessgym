import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getAdminSubscriptions, grantSubscriptionBonusDays } from "./membershipPlansApi.js";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});

function displayStatus(status) {
  return status.replaceAll("_", " ");
}

function durationLabel(plan) {
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[plan.type];
  return `${plan.durationCount} ${unit}${plan.durationCount === 1 ? "" : "s"}`;
}

export default function AdminSubscriptionsPage() {
  const { user, logout } = useAuth();
  const [status, setStatus] = useState("active");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ subscriptions: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bonusDaysFor, setBonusDaysFor] = useState("");
  const [bonusSaving, setBonusSaving] = useState(false);
  const [bonusNotice, setBonusNotice] = useState("");
  const [bonusError, setBonusError] = useState("");

  const loadSubscriptions = useCallback(async () => {
    setError("");
    try {
      const data = await getAdminSubscriptions({ status, page });
      setResult(data);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    loadSubscriptions();
  }, [loadSubscriptions]);

  function changeStatus(event) {
    setLoading(true);
    setPage(1);
    setStatus(event.target.value);
  }

  async function submitBonusDays(event, subscription) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const days = Number(formData.get("days"));
    const reason = String(formData.get("reason") || "");
    setBonusSaving(true);
    setBonusError("");
    setBonusNotice("");

    try {
      const result = await grantSubscriptionBonusDays(subscription.id, { days, reason });
      setResult((current) => ({
        ...current,
        subscriptions: current.subscriptions.map((item) =>
          item.id === subscription.id
            ? {
              ...item,
              expiresAt: result.subscription.expiresAt,
              bonusAdjustments: [
                { ...result.adjustment, adminName: user.fullName },
                ...(item.bonusAdjustments || [])
              ]
            }
            : item
        )
      }));
      setBonusNotice(
        `${days} bonus ${days === 1 ? "day" : "days"} added to ${subscription.member?.fullName || "the membership"}.` +
        (result.shiftedRenewals > 0
          ? ` Shifted ${result.shiftedRenewals} approved early ${result.shiftedRenewals === 1 ? "renewal" : "renewals"}.`
          : "")
      );
      setBonusDaysFor("");
    } catch (requestError) {
      setBonusError(requestError.message);
    } finally {
      setBonusSaving(false);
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
        <p className="eyebrow">ADMIN · MEMBERSHIPS</p>
        <h1>Member subscriptions</h1>
        <p className="plans-intro">Review approved, pending, expired, and other membership subscriptions. Counts distinguish subscription records from unique members.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {bonusNotice && <p className="plans-notice" role="status">{bonusNotice}</p>}
        {bonusError && <p className="plans-error" role="alert">{bonusError}</p>}
        <section className="plan-list" aria-label="Member subscriptions">
          <div className="subscription-list-toolbar">
            <div>
              <label className="filter-label" htmlFor="subscription-status">Show</label>
              <select id="subscription-status" onChange={changeStatus} value={status}>
                <option value="active">Active now</option>
                <option value="scheduled">Upcoming</option>
                <option value="pending_verification">Pending verification</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
                <option value="cancelled">Cancelled</option>
                <option value="all">All subscriptions</option>
              </select>
            </div>
            <button className="text-button" onClick={loadSubscriptions} type="button">Refresh</button>
          </div>
          {result.pagination && !loading && (
            <p className="subscription-count">
              {result.pagination.uniqueMembers} unique {result.pagination.uniqueMembers === 1 ? "member" : "members"} · {result.pagination.total} subscription {result.pagination.total === 1 ? "record" : "records"}
            </p>
          )}
          {loading && <p className="plans-message" role="status">Loading subscriptions…</p>}
          {!loading && result.subscriptions.length === 0 && <p className="plans-message">No subscriptions match this filter.</p>}
          {!loading && result.subscriptions.length > 0 && (
            <div className="admin-plan-items">
              {result.subscriptions.map((subscription) => (
                <article className="admin-plan-item" key={subscription.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <h3>{subscription.member?.fullName || "Member account unavailable"}</h3>
                      <span className={`plan-status status-${subscription.status}`}>{displayStatus(subscription.status)}</span>
                    </div>
                    <p>{subscription.member?.email || ""}</p>
                    <strong>{subscription.plan.name} · {currency.format(subscription.plan.priceCents / 100)}</strong>
                    <p>{durationLabel(subscription.plan)}</p>
                    {subscription.startsAt && <p>Starts: {dateFormatter.format(new Date(subscription.startsAt))}</p>}
                    {subscription.expiresAt && <p>Expires: {dateFormatter.format(new Date(subscription.expiresAt))}</p>}
                    {subscription.payment && (
                      <p>
                        Payment: {displayStatus(subscription.payment.status)} · {subscription.payment.methodName}
                        {subscription.payment.transactionReference ? ` · Ref: ${subscription.payment.transactionReference}` : ""}
                      </p>
                    )}
                    {subscription.payment?.hasProofImage && <p>Transaction screenshot submitted</p>}
                    {["active", "scheduled"].includes(subscription.status) && (
                      <div className="bonus-days-controls">
                        {bonusDaysFor !== subscription.id ? (
                          <button
                            className="text-button"
                            onClick={() => {
                              setBonusError("");
                              setBonusNotice("");
                              setBonusDaysFor(subscription.id);
                            }}
                            type="button"
                          >
                            Grant bonus days
                          </button>
                        ) : (
                          <form className="bonus-days-form" onSubmit={(event) => submitBonusDays(event, subscription)}>
                            <label>
                              Additional days
                              <input name="days" type="number" min="1" max="365" step="1" required />
                            </label>
                            <label>
                              Reason (required)
                              <textarea name="reason" maxLength="500" required rows="2" />
                            </label>
                            <div className="form-actions">
                              <button className="button button-accent" disabled={bonusSaving} type="submit">
                                {bonusSaving ? "Applying…" : "Apply bonus days"}
                              </button>
                              <button
                                className="button button-quiet"
                                disabled={bonusSaving}
                                onClick={() => setBonusDaysFor("")}
                                type="button"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                    {subscription.bonusAdjustments?.length > 0 && (
                      <div className="bonus-days-history" aria-label="Bonus-day adjustment history">
                        <strong>Bonus-day history</strong>
                        {subscription.bonusAdjustments.map((adjustment) => (
                          <p key={adjustment.id}>
                            {adjustment.days} {adjustment.days === 1 ? "day" : "days"} · {dateFormatter.format(new Date(adjustment.createdAt))} · {adjustment.adminName}
                            <span>{adjustment.reason}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
          {result.pagination && result.pagination.totalPages > 1 && (
            <div className="pagination-controls">
              <button className="button button-quiet" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((value) => value - 1); }} type="button">Previous</button>
              <span>Page {page} of {result.pagination.totalPages}</span>
              <button className="button button-quiet" disabled={page >= result.pagination.totalPages || loading} onClick={() => { setLoading(true); setPage((value) => value + 1); }} type="button">Next</button>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
