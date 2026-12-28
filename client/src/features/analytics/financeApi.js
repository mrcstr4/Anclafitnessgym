async function request(path, options = {}) {
  const response = await fetch(`/api/v1/admin/accounting${path}`, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The finance request could not be completed.");
  }
  return payload;
}

export function getFinanceOverview() {
  return request("/finance/overview", { cache: "no-store" });
}

export function getFixedAssets() {
  return request("/finance/fixed-assets", { cache: "no-store" });
}

export function getFinanceJournalEntries() {
  return request("/finance/journal-entries?limit=100", { cache: "no-store" });
}

export function createCapitalContribution(contribution) {
  return request("/finance/capital-contributions", {
    method: "POST",
    body: JSON.stringify(contribution)
  });
}

export function createFixedAsset(asset) {
  return request("/finance/fixed-assets", {
    method: "POST",
    body: JSON.stringify(asset)
  });
}

export function createLiabilityTransaction(transaction) {
  return request("/finance/liabilities", {
    method: "POST",
    body: JSON.stringify(transaction)
  });
}

export function createOpeningBalances(openingBalances) {
  return request("/finance/opening-balances", {
    method: "POST",
    body: JSON.stringify(openingBalances)
  });
}

export function postFinanceDraft(entryId) {
  return request(`/journal-entries/${encodeURIComponent(entryId)}/post`, {
    method: "POST",
    body: JSON.stringify({})
  });
}

export function cancelFinanceDraft(entryId) {
  return request(`/finance/journal-entries/${encodeURIComponent(entryId)}/draft`, {
    method: "DELETE"
  });
}
