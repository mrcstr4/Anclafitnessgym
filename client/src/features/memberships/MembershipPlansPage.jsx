import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getMySubscriptions, getPublicMembershipPlans } from "./membershipPlansApi.js";
import MembershipExpiryNotices from "./MembershipExpiryNotices.jsx";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});
const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});
const monthFormatter = new Intl.DateTimeFormat("en-PH", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Manila"
});

function getManilaMonthWindow(offset) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "numeric"
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year").value);
  const month = Number(parts.find((part) => part.type === "month").value);
  const target = new Date(Date.UTC(year, month - 1 + offset, 15, 12));
  const start = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), 1) - 8 * 60 * 60 * 1000);
  const end = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 1) - 8 * 60 * 60 * 1000);
  return {
    label: monthFormatter.format(target),
    start,
    end
  };
}

function overlapsMonth(subscription, month) {
  if (!subscription.startsAt || !subscription.expiresAt) return false;
  const startsAt = new Date(subscription.startsAt);
  const expiresAt = new Date(subscription.expiresAt);
  return startsAt < month.end && expiresAt > month.start;
}

function statusLabel(status) {
  return status.replaceAll("_", " ");
}

function durationLabel(plan) {
  const unitLabel = plan.type === "daily" ? "day"
    : plan.type === "weekly" ? "week"
      : plan.type === "monthly" ? "month" : "year";
  return `${plan.durationCount} ${unitLabel}${plan.durationCount === 1 ? "" : "s"}`;
}

export default function MembershipPlansPage() {
  const { user, loading: authLoading } = useAuth();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [memberSubscriptions, setMemberSubscriptions] = useState([]);
  const [memberPayments, setMemberPayments] = useState([]);
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [membershipError, setMembershipError] = useState("");

  useEffect(() => {
    let active = true;
    getPublicMembershipPlans()
      .then((result) => {
        if (active) setPlans(result.plans);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authLoading || user?.role !== "member") return undefined;
    let active = true;

    async function loadMemberSubscriptions() {
      setMembershipLoading(true);
      setMembershipError("");
      try {
        const result = await getMySubscriptions();
        if (active) {
          setMemberSubscriptions(result.subscriptions);
          setMemberPayments(result.payments);
        }
      } catch (requestError) {
        if (active) setMembershipError(requestError.message);
      } finally {
        if (active) setMembershipLoading(false);
      }
    }

    const refreshIfVisible = () => {
      if (!document.hidden) loadMemberSubscriptions();
    };
    loadMemberSubscriptions();
    const intervalId = window.setInterval(refreshIfVisible, 15000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [authLoading, user?.role]);

  const rejectedPayments = new Map(memberPayments
    .filter((payment) => payment.status === "rejected")
    .map((payment) => [payment.subscriptionId, payment]));
  const rejectedSubscriptions = memberSubscriptions.filter((subscription) =>
    rejectedPayments.has(subscription.id)
  );
  const membershipMonths = [getManilaMonthWindow(0), getManilaMonthWindow(1)].map((month) => ({
    ...month,
    subscriptions: memberSubscriptions.filter((subscription) =>
      subscription.status !== "pending_verification" &&
      !rejectedPayments.has(subscription.id) &&
      overlapsMonth(subscription, month)
    ).sort((left, right) => new Date(left.startsAt) - new Date(right.startsAt))
  }));
  const pendingSubscriptions = memberSubscriptions.filter((subscription) =>
    subscription.status === "pending_verification"
  );

  return (
    <main className="plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Membership navigation">
          <Link className="button button-quiet" to="/">Home</Link>
          {user?.role === "member" && (
            <>
              <Link className="button button-quiet" to="/account">My account</Link>
              <Link className="button button-accent" to="/account/memberships">My memberships</Link>
            </>
          )}
          {user?.role === "admin" && <Link className="button button-accent" to="/admin">Admin console</Link>}
          {!user && <Link className="button button-accent" to="/register">Join the community</Link>}
        </nav>
      </header>
      <section className="plans-content">
        <p className="eyebrow">MEMBERSHIP OPTIONS</p>
        <h1>Find your pace.</h1>
        <p className="plans-intro">Choose from the membership plans currently offered by ANCLA Fitness Gym.</p>
        {user?.role === "member" && (
          <>
            <section className="member-plan-status" aria-label="Your membership status">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">MEMBER ACCOUNT</p>
                  <h2>Your membership status</h2>
                </div>
                {!membershipLoading && (
                  <button className="text-button" onClick={() => {
                    setMembershipError("");
                    setMembershipLoading(true);
                    getMySubscriptions()
                      .then((result) => {
                        setMemberSubscriptions(result.subscriptions);
                        setMemberPayments(result.payments);
                      })
                      .catch((requestError) => setMembershipError(requestError.message))
                      .finally(() => setMembershipLoading(false));
                  }} type="button">Refresh status</button>
                )}
              </div>
              {membershipLoading && <p className="plans-message" role="status">Checking your active and scheduled memberships…</p>}
              {membershipError && <p className="plans-error" role="alert">{membershipError}</p>}
              {!membershipLoading && !membershipError && (
                <>
                  <MembershipExpiryNotices subscriptions={memberSubscriptions} />
                  {rejectedSubscriptions.length > 0 && (
                    <div className="member-payment-rejections" aria-label="Rejected payment requests">
                      {rejectedSubscriptions.map((subscription) => {
                        const payment = rejectedPayments.get(subscription.id);
                        return (
                          <article className="member-payment-rejection" key={subscription.id} role="status">
                            <div className="plan-title-row">
                              <strong>{subscription.plan.name}</strong>
                              <span className="plan-status status-rejected">Payment rejected</span>
                            </div>
                            <p>This membership request is not active.</p>
                            <p>
                              {payment.verificationNote
                                ? `Admin note: ${payment.verificationNote}`
                                : "The gym could not verify this payment. Contact the gym if you need help."}
                            </p>
                            <Link className="text-link" to="/contact">Contact the gym <span aria-hidden="true">→</span></Link>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {pendingSubscriptions.length > 0 && (
                    <p className="plans-message membership-pending">
                      Awaiting payment verification: {pendingSubscriptions.map((subscription) => subscription.plan.name).join(", ")}. This request is not active yet.
                    </p>
                  )}
                  <div className="membership-months-grid">
                    {membershipMonths.map((month) => (
                      <article className="membership-month-card" key={month.label}>
                        <h3>{month.label}</h3>
                        {month.subscriptions.length === 0
                          ? <p className="plans-message">No membership plan overlaps this month.</p>
                          : month.subscriptions.map((subscription) => (
                            <div className="membership-month-plan" key={subscription.id}>
                              <div className="plan-title-row">
                                <strong>{subscription.plan.name}</strong>
                                <span className={`plan-status status-${subscription.status}`}>
                                  {statusLabel(subscription.status)}
                                </span>
                              </div>
                              <span>Starts {dateFormatter.format(new Date(subscription.startsAt))}</span>
                              <span>Expires {dateFormatter.format(new Date(subscription.expiresAt))}</span>
                            </div>
                          ))}
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>
            <p className="renewal-info">
              You can request an early renewal. If approved while your membership is active, it starts when your current membership expires.
            </p>
          </>
        )}

        {loading && <p className="plans-message" role="status">Loading available plans…</p>}
        {!loading && error && <p className="plans-error" role="alert">{error}</p>}
        {!loading && !error && plans.length === 0 && (
          <div className="plans-empty">
            <p className="eyebrow">COMING SOON</p>
            <h2>Plans are being prepared.</h2>
            <p>Membership options will appear here once they have been confirmed by the gym.</p>
            <Link className="text-link" to="/">Back to home <span aria-hidden="true">↗</span></Link>
          </div>
        )}
        {!loading && !error && plans.length > 0 && (
          <div className="plans-grid">
            {plans.map((plan) => (
              <article className="plan-card" key={plan.id}>
                <p className="eyebrow">{plan.type.toUpperCase()} MEMBERSHIP</p>
                <h2>{plan.name}</h2>
                <p className="plan-duration">{durationLabel(plan)}</p>
                <p className="plan-price">{currency.format(plan.priceCents / 100)}</p>
                {plan.description && <p className="plan-description">{plan.description}</p>}
                <Link
                  className="button button-accent"
                  to={!user ? "/register" : user.role === "admin" ? "/admin/memberships" : `/subscribe/${plan.id}`}
                >
                  {!user ? "Create member account" : user.role === "admin" ? "Manage plans" : "Request or renew this plan"}
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
      <footer className="site-footer">
        <span>ANCLA FITNESS GYM</span>
        <span>CENTRO 3 · SAN JUAN, MEXICO, PAMPANGA</span>
      </footer>
    </main>
  );
}
