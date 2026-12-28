import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getMemberPaymentMethods,
  getPublicMembershipPlans,
  requestMembershipPayment
} from "./membershipPlansApi.js";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});
const MAX_PROOF_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROOF_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function durationLabel(plan) {
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[plan.type];
  return `${plan.durationCount} ${unit}${plan.durationCount === 1 ? "" : "s"}`;
}

export default function SubscriptionRequestPage() {
  const { planId } = useParams();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [methods, setMethods] = useState([]);
  const [methodId, setMethodId] = useState("");
  const [proofImage, setProofImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [proofError, setProofError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([getPublicMembershipPlans(), getMemberPaymentMethods()])
      .then(([planResult, methodResult]) => {
        if (!active) return;
        setPlans(planResult.plans);
        setMethods(methodResult.methods);
        setMethodId(methodResult.methods[0]?.id || "");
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

  const plan = plans.find((item) => item.id === planId);
  const selectedMethod = useMemo(
    () => methods.find((method) => method.id === methodId),
    [methods, methodId]
  );

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const result = await requestMembershipPayment({
        planId,
        paymentMethodId: methodId,
        proofImage
      });
      navigate(`/account/memberships?request=${encodeURIComponent(result.subscription.id)}`, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function selectProofImage(event) {
    const file = event.target.files?.[0] || null;
    if (file && !ALLOWED_PROOF_IMAGE_TYPES.has(file.type)) {
      setProofImage(null);
      setProofError("Choose a JPEG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }
    if (file && file.size > MAX_PROOF_IMAGE_BYTES) {
      setProofImage(null);
      setProofError("The transaction image must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    setProofError("");
    setProofImage(file);
  }

  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <Link className="button button-quiet" to="/plans">Back to plans</Link>
      </header>
      <section className="purchase-card">
        <p className="eyebrow">MEMBERSHIP REQUEST OR RENEWAL</p>
        <h1>Review your plan.</h1>
        {loading && <p className="plans-message" role="status">Loading plan and payment options…</p>}
        {!loading && error && <p className="plans-error" role="alert">{error}</p>}
        {!loading && !error && !plan && (
          <div className="plans-empty">
            <h2>This plan is unavailable.</h2>
            <p>It may have been unpublished. Choose one of the currently available plans.</p>
            <Link className="text-link" to="/plans">View available plans <span aria-hidden="true">↗</span></Link>
          </div>
        )}
        {!loading && !error && plan && (
          <>
            <div className="purchase-plan-summary">
              <div>
                <p className="plan-duration">{durationLabel(plan)}</p>
                <h2>{plan.name}</h2>
              </div>
              <strong>{currency.format(plan.priceCents / 100)}</strong>
            </div>
            {methods.length === 0 ? (
              <div className="plans-empty">
                <h2>Payment options aren’t set up yet.</h2>
                <p>Please check back after the gym administrator configures payment methods.</p>
              </div>
            ) : (
              <form className="plan-editor" onSubmit={submit}>
                <label>
                  Payment method
                  <select onChange={(event) => setMethodId(event.target.value)} required value={methodId}>
                    {methods.map((method) => (
                      <option key={method.id} value={method.id}>{method.name}</option>
                    ))}
                  </select>
                </label>
                {selectedMethod?.instructions && (
                  <div className="payment-instructions">
                    <span className="eyebrow">PAYMENT INSTRUCTIONS</span>
                    <p>{selectedMethod.instructions}</p>
                  </div>
                )}
                <label>
                  Transaction screenshot or photo{selectedMethod?.requiresProofImage ? "" : " (optional)"}
                  <input
                    accept="image/jpeg,image/png,image/webp"
                    onChange={selectProofImage}
                    required={Boolean(selectedMethod?.requiresProofImage)}
                    type="file"
                  />
                  <span className="field-note">JPEG, PNG, or WebP · up to 5 MB</span>
                  {proofImage && <span className="field-note">Selected: {proofImage.name}</span>}
                  {proofError && <span className="form-error" role="alert">{proofError}</span>}
                </label>
                {!selectedMethod?.requiresProofImage && (
                  <p className="field-note">The gym administrator will verify this payment method before activating your membership.</p>
                )}
                <p className="field-note">Your membership stays pending until an administrator verifies the payment. If approved while your current membership is active, a renewal starts when it expires.</p>
                {error && <p className="plans-error" role="alert">{error}</p>}
                <button className="button button-accent button-large submit-button" disabled={saving} type="submit">
                  {saving ? "Submitting…" : "Submit payment for verification"}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
