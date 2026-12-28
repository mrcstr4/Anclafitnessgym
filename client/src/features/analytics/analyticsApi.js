export async function getFinancialAnalytics({ dataset, from, to }) {
  const query = new URLSearchParams({ dataset, from, to });
  const response = await fetch(`/api/v1/admin/analytics/financial?${query}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error?.message || "Financial analytics could not be loaded.");
  }
  return payload.analytics;
}

export async function getActivityAnalytics({ from, to }) {
  const query = new URLSearchParams({ from, to });
  const response = await fetch(`/api/v1/admin/analytics/activity?${query}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error?.message || "Gym activity analytics could not be loaded.");
  }
  return payload.activity;
}
