async function request(path, options = {}) {
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The admin payment could not be recorded.");
  }
  return payload;
}

export function searchAdminMembers(search) {
  const query = new URLSearchParams({ search });
  return request(`/admin/members?${query}`, { cache: "no-store" });
}

export function recordAdminMembershipSale(sale) {
  return request("/admin/subscriptions/activate", {
    method: "POST",
    body: JSON.stringify(sale)
  });
}

export function recordDailyPassSale(sale) {
  return request("/admin/daily-passes", {
    method: "POST",
    body: JSON.stringify(sale)
  });
}

export function getRecentDailyPassSales() {
  return request("/admin/daily-passes?limit=20", { cache: "no-store" });
}
