const basePath = "/api/v1/admin/accounting";

async function request(path) {
  const response = await fetch(`${basePath}${path}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The accounting report could not be loaded.");
  }
  return payload;
}

function queryString(values) {
  return new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString();
}

export async function getReportAccounts() {
  return request("/accounts?dataset=operational");
}

export async function getGeneralLedger({ accountId, from, to }) {
  const query = queryString({ accountId, from, to });
  return request(`/reports/general-ledger?${query}`);
}

export async function getTrialBalance(asOf) {
  return request(`/reports/trial-balance?${queryString({ asOf })}`);
}

export async function getIncomeStatement({ from, to }) {
  return request(`/reports/income-statement?${queryString({ from, to })}`);
}

export async function getBalanceSheet(asOf) {
  return request(`/reports/balance-sheet?${queryString({ asOf })}`);
}

export async function getCashFlow({ from, to }) {
  return request(`/reports/cash-flow?${queryString({ from, to })}`);
}
