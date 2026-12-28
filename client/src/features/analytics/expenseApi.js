async function request(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`/api/v1/admin/accounting${path}`, {
    credentials: "same-origin",
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The expense request could not be completed.");
  }
  return payload;
}

export function getExpenseOptions() {
  return request("/expenses/options", { cache: "no-store" });
}

export function getExpenses({ from, to }) {
  const query = new URLSearchParams({ from, to, limit: "200" });
  return request(`/expenses?${query}`, { cache: "no-store" });
}

export function getRecurringExpenseSchedules() {
  return request("/recurring-expenses", { cache: "no-store" });
}

export function createExpenseCategory(category) {
  return request("/expenses/categories", {
    method: "POST",
    body: JSON.stringify(category)
  });
}

export function createExpense(expense) {
  const body = new FormData();
  for (const [key, value] of Object.entries(expense)) {
    if (value !== null && value !== undefined && value !== "") body.append(key, value);
  }
  return request("/expenses", { method: "POST", body });
}

export function postExpenseDraft(expenseId) {
  return request(`/expenses/${encodeURIComponent(expenseId)}/post`, {
    method: "POST",
    body: JSON.stringify({})
  });
}

export function cancelExpenseDraft(expenseId) {
  return request(`/expenses/${encodeURIComponent(expenseId)}/draft`, {
    method: "DELETE"
  });
}

export function uploadExpenseReceipt(expenseId, receipt) {
  const body = new FormData();
  body.append("receipt", receipt);
  return request(`/expenses/${encodeURIComponent(expenseId)}/receipt`, {
    method: "POST",
    body
  });
}

export function createRecurringExpenseSchedule(schedule) {
  return request("/recurring-expenses", {
    method: "POST",
    body: JSON.stringify(schedule)
  });
}

export function generateRecurringExpenseDrafts(month) {
  return request("/recurring-expenses/generate-drafts", {
    method: "POST",
    body: JSON.stringify({ month })
  });
}

export function setRecurringExpenseActive(scheduleId, isActive) {
  return request(`/recurring-expenses/${encodeURIComponent(scheduleId)}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive })
  });
}
