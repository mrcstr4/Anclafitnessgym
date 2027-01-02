async function request(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    headers: {
      ...(!isFormData ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error?.message || "Could not load membership plans.");
  }

  return payload;
}

export function getPublicMembershipPlans() {
  return request("/membership-plans");
}

export function getAdminMembershipPlans() {
  return request("/admin/membership-plans");
}

export function createMembershipPlan(plan) {
  return request("/admin/membership-plans", {
    method: "POST",
    body: JSON.stringify(plan)
  });
}

export function updateMembershipPlan(planId, changes) {
  return request(`/admin/membership-plans/${encodeURIComponent(planId)}`, {
    method: "PATCH",
    body: JSON.stringify(changes)
  });
}

export function getMemberPaymentMethods() {
  return request("/payment-methods");
}

export function requestMembershipPayment({ planId, paymentMethodId, proofImage }) {
  const requestDetails = new FormData();
  requestDetails.append("planId", planId);
  requestDetails.append("paymentMethodId", paymentMethodId);
  if (proofImage) requestDetails.append("proofImage", proofImage);
  return request("/subscriptions", {
    method: "POST",
    body: requestDetails
  });
}

export function getMySubscriptions() {
  return request("/subscriptions/mine");
}

export function getAdminPaymentMethods() {
  return request("/admin/payment-methods");
}

export function createPaymentMethod(method) {
  return request("/admin/payment-methods", {
    method: "POST",
    body: JSON.stringify(method)
  });
}

export function updatePaymentMethod(methodId, changes) {
  return request(`/admin/payment-methods/${encodeURIComponent(methodId)}`, {
    method: "PATCH",
    body: JSON.stringify(changes)
  });
}

export function getAdminPayments(status) {
  const query = new URLSearchParams({ status });
  return request(`/admin/payments?${query}`);
}

export function getPendingPayments() {
  return getAdminPayments("pending_verification");
}

export function getAdminSubscriptions({ status, page = 1, limit = 25 }) {
  const query = new URLSearchParams({ status, page: String(page), limit: String(limit) });
  return request(`/admin/subscriptions?${query}`);
}

export function grantSubscriptionBonusDays(subscriptionId, { days, reason }) {
  return request(`/admin/subscriptions/${encodeURIComponent(subscriptionId)}/bonus-days`, {
    method: "POST",
    body: JSON.stringify({ days, reason })
  });
}

export function decidePayment(paymentId, decision, note = "") {
  return request(`/admin/payments/${encodeURIComponent(paymentId)}/decision`, {
    method: "PATCH",
    body: JSON.stringify({ decision, note })
  });
}
