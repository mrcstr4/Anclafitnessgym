const basePath = "/api/v1/admin/accounting";

async function request(path, options = {}) {
  const response = await fetch(`${basePath}${path}`, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The chart of accounts request could not be completed.");
  }
  return payload;
}

export function getChartOfAccounts() {
  return request("/accounts?dataset=operational", { cache: "no-store" });
}

export function createChartOfAccount(account) {
  return request("/accounts", {
    method: "POST",
    body: JSON.stringify(account)
  });
}

export function setChartOfAccountActive(accountId, isActive) {
  return request(`/accounts/${encodeURIComponent(accountId)}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive })
  });
}
