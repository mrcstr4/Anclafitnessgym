import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getMySubscriptions } from "./membershipPlansApi.js";
import MembershipExpiryNotices from "./MembershipExpiryNotices.jsx";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila"
});

function formatStatus(status) {
  return status.replaceAll("_", " ");
}

function durationLabel(plan) {
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[plan.type];
  return `${plan.durationCount} ${unit}${plan.durationCount === 1 ? "" : "s"}`;
}

export default function MyMembershipsPage() {
  const [searchParams] = useSearchParams();
  const [subscriptions, setSubscriptions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false);

  const loadSubscriptions = useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const result = await getMySubscriptions();
      if (mounted.current) {
        setSubscriptions(result.subscriptions);
        setPayments(result.payments);
      }
    } catch (requestError) {
      if (mounted.current) setError(requestError.message);
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    loadSubscriptions(true);
    const refreshIfVisible = () => {
      if (!document.hidden) loadSubscriptions();
    };
    const intervalId = window.setInterval(refreshIfVisible, 15000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadSubscriptions]);

  const requestId = searchParams.get("request");
  const requestedSubscription = subscriptions.find((item) => item.id === requestId);
  const requestedPayment = payments.find((item) => item.subscriptionId === requestId);
  const approvedSubscription = requestedPayment?.status === "paid"
    ? requestedSubscription
    : subscriptions.find((subscription) =>
      ["active", "scheduled"].includes(subscription.status) &&
      payments.some((payment) => payment.subscriptionId === subscription.id && payment.status === "paid")
    );
  let requestNotice = "";
  if (requestedSubscription?.status === "pending_verification") {
    requestNotice = "Request submitted. Your membership is waiting for payment verification.";
  } else if (requestedPayment?.status === "rejected") {
    requestNotice = requestedPayment.verificationNote
      ? `Payment was rejected: ${requestedPayment.verificationNote}`
      : "Payment was rejected. Contact the gym if you need help.";
  }

  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Membership account navigation">
          <Link className="button button-quiet" to="/account">My account</Link>
          <Link className="button button-quiet" to="/account/attendance">Gym check-in</Link>
          <Link className="button button-quiet" to="/plans">Plans</Link>
        </nav>
      </header>
      <section className="member-subscriptions">
        <p className="eyebrow">MEMBER ACCOUNT</p>
        <h1>My memberships</h1>
        {requestNotice && (
          <p className="plans-notice" role="status">{requestNotice}</p>
        )}
        {!requestNotice && approvedSubscription && (
          <div className="membership-approval-notice" role="status" aria-live="polite">
            <strong>Payment approved</strong>
            <span>
              {approvedSubscription.status === "scheduled"
                ? `Your ${approvedSubscription.plan.name} renewal is approved and will start ${dateFormatter.format(new Date(approvedSubscription.startsAt))}.`
                : `Your ${approvedSubscription.plan.name} membership is active now.`}
            </span>
          </div>
        )}
        {!loading && !error && <MembershipExpiryNotices subscriptions={subscriptions} />}
        {!loading && (
          <button className="text-button refresh-memberships" disabled={refreshing} onClick={() => loadSubscriptions()} type="button">
            {refreshing ? "Refreshing…" : "Refresh status"}
          </button>
        )}
        {loading && <p className="plans-message" role="status">Loading your membership history…</p>}
        {!loading && error && <p className="plans-error" role="alert">{error}</p>}
        {!loading && !error && subscriptions.length === 0 && (
          <div className="plans-empty">
            <h2>No membership requests yet.</h2>
            <p>Browse current plans when you’re ready.</p>
            <Link className="button button-accent" to="/plans">View membership plans</Link>
          </div>
        )}
        {!loading && !error && subscriptions.length > 0 && (
          <div className="member-subscription-list">
            {subscriptions.map((subscription) => {
              const payment = payments.find((item) => item.subscriptionId === subscription.id);
              return (
                <article className="member-subscription-card" key={subscription.id}>
                  <div className="plan-title-row">
                    <h2>{subscription.plan.name}</h2>
                    <span className={`plan-status status-${subscription.status}`}>{formatStatus(subscription.status)}</span>
                  </div>
                  <p className="plan-duration">{durationLabel(subscription.plan)}</p>
                  <strong className="member-subscription-price">{currency.format(subscription.plan.priceCents / 100)}</strong>
                  {subscription.startsAt && <p>Starts: {dateFormatter.format(new Date(subscription.startsAt))}</p>}
                  {subscription.expiresAt && <p>Expires: {dateFormatter.format(new Date(subscription.expiresAt))}</p>}
                  {payment && (
                    <>
                      <div className="payment-history-detail">
                        <span className={payment.status === "rejected" ? "payment-rejected-label" : ""}>
                          Payment: {formatStatus(payment.status)} · {payment.paymentMethodName}
                        </span>
                        {payment.transactionReference && <span>Reference: {payment.transactionReference}</span>}
                        {payment.hasProofImage && <span>Transaction screenshot submitted</span>}
                        {payment.verificationNote && payment.status !== "rejected" && (
                          <span>Admin note: {payment.verificationNote}</span>
                        )}
                      </div>
                      {payment.status === "rejected" && (
                        <div className="payment-rejection-notice" role="status">
                          <strong>Payment rejected</strong>
                          <p>
                            {payment.verificationNote
                              ? `Admin note: ${payment.verificationNote}`
                              : "The gym could not verify this payment. Contact the gym if you need help."}
                          </p>
                          <Link className="text-link" to="/contact">Contact the gym <span aria-hidden="true">→</span></Link>
                        </div>
                      )}
                      {payment.status === "paid" && (
                        <Link className="text-link payment-receipt-link" to={`/account/receipts/${encodeURIComponent(payment.id)}`}>
                          View payment receipt <span aria-hidden="true">→</span>
                        </Link>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
