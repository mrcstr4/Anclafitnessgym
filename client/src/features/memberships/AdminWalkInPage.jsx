import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  createPaymentMethod,
  getAdminMembershipPlans,
  getAdminPaymentMethods,
  updatePaymentMethod
} from "./membershipPlansApi.js";
import MemberSearchPicker from "./MemberSearchPicker.jsx";
import {
  getRecentDailyPassSales,
  recordAdminMembershipSale,
  recordDailyPassSale
} from "./adminWalkInApi.js";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila"
});

function pesosToCentavos(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function dateLabel(value) {
  return value ? dateFormatter.format(new Date(value)) : "Not available";
}

function getActivePaymentMethods(methods) {
  const seenNames = new Set();
  return methods.filter((method) => {
    const name = method.name.trim().toLowerCase();
    if (!method.isActive || seenNames.has(name)) return false;
    seenNames.add(name);
    return true;
  });
}

export default function AdminWalkInPage() {
  const { logout } = useAuth();
  const [plans, setPlans] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [dailyPassSales, setDailyPassSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cashSetupError, setCashSetupError] = useState("");
  const [cashSetupBusy, setCashSetupBusy] = useState(false);
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [dailyPassBusy, setDailyPassBusy] = useState(false);
  const [membershipError, setMembershipError] = useState("");
  const [dailyPassError, setDailyPassError] = useState("");
  const [notice, setNotice] = useState("");
  const [member, setMember] = useState(null);
  const [dailyPassMember, setDailyPassMember] = useState(null);
  const [planId, setPlanId] = useState("");
  const [membershipMethodId, setMembershipMethodId] = useState("");
  const [membershipReference, setMembershipReference] = useState("");
  const [dailyPassMethodId, setDailyPassMethodId] = useState("");
  const [dailyPassReference, setDailyPassReference] = useState("");
  const [dailyPassAmount, setDailyPassAmount] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [guestCount, setGuestCount] = useState("1");
  const [membershipResult, setMembershipResult] = useState(null);
  const activePaymentMethods = getActivePaymentMethods(paymentMethods);

  const loadDailyPassSales = useCallback(async () => {
    try {
      const result = await getRecentDailyPassSales();
      setDailyPassSales(result.dailyPassSales);
      setDailyPassError("");
    } catch (requestError) {
      setDailyPassError(requestError.message);
    }
  }, []);

  useEffect(() => {
    async function loadOptions() {
      setLoading(true);
      setError("");
      try {
        const [planResult, methodResult] = await Promise.all([
          getAdminMembershipPlans(),
          getAdminPaymentMethods()
        ]);
        const availablePlans = planResult.plans.filter((plan) => plan.status === "active" && Number.isSafeInteger(plan.priceCents));
        const availableMethods = getActivePaymentMethods(methodResult.methods);
        setPlans(availablePlans);
        setPaymentMethods(methodResult.methods);
        setPlanId((current) => current || availablePlans[0]?.id || "");
        setMembershipMethodId((current) => current || availableMethods[0]?.id || "");
        setDailyPassMethodId((current) => current || availableMethods[0]?.id || "");
        await loadDailyPassSales();
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    loadOptions();
  }, [loadDailyPassSales]);

  async function configureCashMethod() {
    setCashSetupBusy(true);
    setCashSetupError("");
    try {
      const currentMethod = paymentMethods.find((method) => method.name.trim().toLowerCase() === "cash");
      if (currentMethod) {
        if (!currentMethod.isActive) {
          await updatePaymentMethod(currentMethod.id, { isActive: true });
        }
      } else {
        await createPaymentMethod({
          name: "Cash",
          instructions: "Payment received in cash at the gym.",
          requiresProofImage: false,
          isActive: true
        });
      }

      const result = await getAdminPaymentMethods();
      const updatedMethods = result.methods;
      setPaymentMethods(updatedMethods);
      const cashMethod = updatedMethods.find((method) => method.name.trim().toLowerCase() === "cash");
      if (!cashMethod?.isActive) {
        throw new Error("Cash was not enabled. Refresh the payment-method settings and try again.");
      }
      setMembershipMethodId(cashMethod.id);
      setDailyPassMethodId(cashMethod.id);
    } catch (requestError) {
      setCashSetupError(requestError.message);
    } finally {
      setCashSetupBusy(false);
    }
  }

  async function submitMembershipSale(event) {
    event.preventDefault();
    setMembershipError("");
    setNotice("");
    setMembershipResult(null);
    if (!member || !planId || !membershipMethodId) {
      setMembershipError("Select a member, an active membership plan, and a payment method.");
      return;
    }

    setMembershipBusy(true);
    try {
      const result = await recordAdminMembershipSale({
        memberId: member.id,
        planId,
        paymentMethodId: membershipMethodId,
        transactionReference: membershipReference.trim() || undefined
      });
      setMembershipResult(result);
      setNotice(`${member.fullName}'s membership is active. The confirmed payment has been added to actual analytics.`);
      setMembershipReference("");
    } catch (requestError) {
      setMembershipError(requestError.message);
    } finally {
      setMembershipBusy(false);
    }
  }

  async function submitDailyPass(event) {
    event.preventDefault();
    setDailyPassError("");
    setNotice("");
    const amountCents = pesosToCentavos(dailyPassAmount);
    const count = Number(guestCount);
    if (!amountCents || !Number.isSafeInteger(count) || count < 1 || count > 50 || !dailyPassMethodId
      || (!dailyPassMember && !walkInName.trim())) {
      setDailyPassError("Enter a name or select a member account, plus a valid amount, pass count, and payment method.");
      return;
    }

    setDailyPassBusy(true);
    try {
      const result = await recordDailyPassSale({
        memberId: dailyPassMember?.id || null,
        walkInName: dailyPassMember ? null : walkInName.trim(),
        guestCount: count,
        amountCents,
        paymentMethodId: dailyPassMethodId,
        transactionReference: dailyPassReference.trim() || undefined
      });
      setNotice(`${count} daily-pass admission${count === 1 ? "" : "s"} recorded. ${currency.format(amountCents / 100)} was added to actual revenue and collections.`);
      setDailyPassAmount("");
      setWalkInName("");
      setDailyPassReference("");
      setGuestCount("1");
      setDailyPassMember(null);
      await loadDailyPassSales();
    } catch (requestError) {
      setDailyPassError(requestError.message);
    } finally {
      setDailyPassBusy(false);
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Walk-in sales navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/subscriptions">Memberships</Link>
          <Link className="button button-quiet" to="/admin/payment-methods">Payment methods</Link>
          <Link className="button button-quiet" to="/admin/analytics">Analytics</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · WALK-IN SALES</p>
        <h1>Record a gym payment</h1>
        <p className="plans-intro">Confirmed payments immediately update actual revenue and collection analytics. Membership renewals create a new subscription record and extend from the current expiry.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}
        {loading && <p className="plans-message" role="status">Loading plans and payment methods…</p>}
        {!loading && !paymentMethods.some((method) => method.name.trim().toLowerCase() === "cash" && method.isActive) && (
          <div className="plans-message cash-setup">
            <span>Cash is not an active payment option yet. Add it here or manage it under <Link className="text-link" to="/admin/payment-methods">Payment methods</Link>.</span>
            <button className="button button-quiet" disabled={cashSetupBusy} onClick={configureCashMethod} type="button">
              {cashSetupBusy
                ? "Adding Cash…"
                : paymentMethods.some((method) => method.name.trim().toLowerCase() === "cash")
                  ? "Enable Cash"
                  : "Add Cash"}
            </button>
            {cashSetupError && <span className="plans-error" role="alert">{cashSetupError}</span>}
          </div>
        )}
        <div className="admin-plans-layout walk-in-layout">
          <section className="plan-list walk-in-panel">
            <div className="section-heading">
              <h2>Member membership</h2>
            </div>
            <p className="walk-in-description">Search for a registered member, choose an active plan, and record the cash or e-payment you confirmed at the gym. Plan price comes from the server.</p>
            {membershipError && <p className="plans-error" role="alert">{membershipError}</p>}
            {membershipResult && (
              <div className="plans-notice" role="status">
                Active from {dateLabel(membershipResult.subscription.startsAt)} to {dateLabel(membershipResult.subscription.expiresAt)} · {currency.format(membershipResult.payment.amountCents / 100)} via {membershipResult.payment.methodName}
              </div>
            )}
            <form className="plan-editor" onSubmit={submitMembershipSale}>
              <MemberSearchPicker label="Member" onChange={setMember} required value={member} />
              <label>
                Membership plan
                <select onChange={(event) => setPlanId(event.target.value)} value={planId}>
                  {plans.length === 0 && <option value="">No active plans</option>}
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} · {currency.format(plan.priceCents / 100)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Payment received by
                <select onChange={(event) => setMembershipMethodId(event.target.value)} value={membershipMethodId}>
                  {activePaymentMethods.length === 0 && <option value="">No active methods</option>}
                  {activePaymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
                </select>
              </label>
              <label>
                Transaction reference (optional)
                <input maxLength="120" onChange={(event) => setMembershipReference(event.target.value)} value={membershipReference} />
              </label>
              <button className="button button-accent submit-button" disabled={membershipBusy || loading} type="submit">
                {membershipBusy ? "Recording payment…" : "Confirm payment & activate"}
              </button>
            </form>
          </section>

          <section className="plan-list walk-in-panel">
            <div className="section-heading">
              <h2>Daily pass / walk-in</h2>
            </div>
            <p className="walk-in-description">Record the amount actually received. Each pass recorded counts as a gym admission and updates daily-pass revenue and payment-method collections.</p>
            {dailyPassError && <p className="plans-error" role="alert">{dailyPassError}</p>}
            <form className="plan-editor" onSubmit={submitDailyPass}>
              <MemberSearchPicker
                label="Member account"
                onChange={(selectedMember) => {
                  setDailyPassMember(selectedMember);
                  if (selectedMember) setWalkInName("");
                }}
                value={dailyPassMember}
              />
              {!dailyPassMember && (
                <label>
                  Walk-in name
                  <input
                    autoComplete="name"
                    maxLength="120"
                    onChange={(event) => setWalkInName(event.target.value)}
                    placeholder="Enter the visitor's name"
                    required
                    value={walkInName}
                  />
                </label>
              )}
              <label>
                Amount received (PHP)
                <input
                  min="0.01"
                  onChange={(event) => setDailyPassAmount(event.target.value)}
                  placeholder="e.g. 100.00"
                  step="0.01"
                  type="number"
                  value={dailyPassAmount}
                />
              </label>
              <label>
                Number of daily passes / admissions
                <input
                  max="50"
                  min="1"
                  onChange={(event) => setGuestCount(event.target.value)}
                  type="number"
                  value={guestCount}
                />
              </label>
              <label>
                Payment received by
                <select onChange={(event) => setDailyPassMethodId(event.target.value)} value={dailyPassMethodId}>
                  {activePaymentMethods.length === 0 && <option value="">No active methods</option>}
                  {activePaymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
                </select>
              </label>
              <label>
                Transaction reference (optional)
                <input maxLength="120" onChange={(event) => setDailyPassReference(event.target.value)} value={dailyPassReference} />
              </label>
              <button className="button button-accent submit-button" disabled={dailyPassBusy || loading} type="submit">
                {dailyPassBusy ? "Recording passes…" : "Confirm payment & record admission"}
              </button>
            </form>
          </section>
        </div>

        <section className="plan-list attendance-history" aria-label="Recent daily pass sales">
          <div className="section-heading">
            <h2>Recent daily-pass admissions</h2>
            <button className="text-button" onClick={loadDailyPassSales} type="button">Refresh</button>
          </div>
          {dailyPassSales.length === 0
            ? <p className="plans-message">No daily-pass admissions recorded yet.</p>
            : (
              <div className="admin-plan-items">
                {dailyPassSales.map((sale) => (
                  <article className="admin-plan-item attendance-row" key={sale.id}>
                    <div className="admin-plan-info">
                      <strong>{sale.member?.fullName || sale.walkInName || "Walk-in guest"}</strong>
                      <p>{sale.guestCount} admission{sale.guestCount === 1 ? "" : "s"} · {currency.format(sale.amountCents / 100)} · {sale.paymentMethodName}</p>
                      <p>{dateLabel(sale.soldAt)}{sale.transactionReference ? ` · Ref: ${sale.transactionReference}` : ""}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
        </section>
      </section>
    </main>
  );
}
