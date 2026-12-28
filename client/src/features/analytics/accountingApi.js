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
    throw new Error(payload?.error?.message || "The accounting request could not be completed.");
  }
  return payload;
}

export function getJournalEntries(limit = 100) {
  const query = new URLSearchParams({ dataset: "operational", limit: String(limit) });
  return request(`/journal-entries?${query}`, { cache: "no-store" });
}

export function getAccountingPeriods(limit = 60) {
  const query = new URLSearchParams({ limit: String(limit) });
  return request(`/periods?${query}`, { cache: "no-store" });
}

export function closeAccountingPeriod(month) {
  return request("/periods/close", {
    method: "POST",
    body: JSON.stringify({ month })
  });
}

export function reverseJournalEntry(entryId, reason) {
  return request(`/journal-entries/${encodeURIComponent(entryId)}/reverse`, {
    method: "POST",
    body: JSON.stringify({ reason })
  });
}
