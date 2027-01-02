import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getMySubscriptions } from "./membershipPlansApi.js";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "long",
  timeZone: "Asia/Manila"
});

export default function MemberPaymentReceiptPage() {
  const { paymentId } = useParams();
  const { user } = useAuth();
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getMySubscriptions()
      .then((result) => {
        if (active) setHistory(result);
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

  const payment = history?.payments.find((item) => item.id === paymentId && item.status === "paid");
  const subscription = payment && history?.subscriptions.find((item) => item.id === payment.subscriptionId);

  return (
    <main className="account-shell receipt-page">
      <header className="site-header receipt-page-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <Link className="button button-quiet" to="/account/memberships">Back to memberships</Link>
      </header>
      <section className="receipt-content">
        {loading && <p className="plans-message" role="status">Loading your receipt…</p>}
        {!loading && error && <p className="plans-error" role="alert">{error}</p>}
        {!loading && !error && !payment && (
          <div className="plans-empty">
            <h1>Receipt unavailable</h1>
            <p>Receipts are available only for completed payments in your own membership history.</p>
            <Link className="button button-accent" to="/account/memberships">Return to memberships</Link>
          </div>
        )}
        {!loading && !error && payment && (
          <article className="receipt-document">
            <header className="receipt-heading">
              <div>
                <p className="eyebrow">ANCLA FITNESS GYM</p>
                <h1>Payment receipt</h1>
                <p>Receipt #{payment.id.slice(-8).toUpperCase()}</p>
              </div>
              <span className="plan-status status-active">Paid</span>
            </header>
            <dl className="receipt-details">
              <div><dt>Member</dt><dd>{user.fullName}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Membership plan</dt><dd>{subscription?.plan.name || "Membership payment"}</dd></div>
              <div><dt>Amount paid</dt><dd>{currency.format(payment.amountCents / 100)}</dd></div>
              <div><dt>Payment method</dt><dd>{payment.paymentMethodName}</dd></div>
              {payment.transactionReference && <div><dt>Transaction reference</dt><dd>{payment.transactionReference}</dd></div>}
              <div><dt>Payment date</dt><dd>{payment.verifiedAt ? dateFormatter.format(new Date(payment.verifiedAt)) : "Not recorded"}</dd></div>
              {subscription?.startsAt && <div><dt>Membership starts</dt><dd>{dateFormatter.format(new Date(subscription.startsAt))}</dd></div>}
              {subscription?.expiresAt && <div><dt>Membership expires</dt><dd>{dateFormatter.format(new Date(subscription.expiresAt))}</dd></div>}
            </dl>
            <p className="receipt-disclaimer">
              This is an informational payment receipt for your member records. It is not an official tax invoice or tax receipt.
            </p>
            <div className="receipt-actions">
              <button className="button button-accent" onClick={() => window.print()} type="button">Print or save as PDF</button>
              <Link className="button button-quiet" to="/account/memberships">Membership history</Link>
            </div>
          </article>
        )}
      </section>
    </main>
  );
}
