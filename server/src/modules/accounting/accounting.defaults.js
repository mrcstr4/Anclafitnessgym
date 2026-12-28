export const FINANCE_DEFAULT_ACCOUNTS = [
  { code: "1010", name: "Cash on Hand", type: "asset" },
  { code: "1020", name: "E-wallet and Bank Clearing", type: "asset" },
  { code: "1510", name: "Gym Equipment", type: "asset" },
  { code: "1520", name: "Furniture and Fixtures", type: "asset" },
  { code: "1530", name: "Leasehold Improvements", type: "asset" },
  { code: "2010", name: "Accounts Payable", type: "liability" },
  { code: "2020", name: "Loans Payable", type: "liability" },
  { code: "2030", name: "Other Liabilities", type: "liability" },
  { code: "3010", name: "Owner Capital", type: "equity" }
].map((account) => ({ ...account, dataset: "operational" }));

export const EXPENSE_DEFAULT_ACCOUNTS = [
  { code: "1010", name: "Cash on Hand", type: "asset" },
  { code: "1020", name: "E-wallet and Bank Clearing", type: "asset" },
  { code: "2010", name: "Accounts Payable", type: "liability" },
  { code: "5010", name: "Utilities Expense", type: "expense" },
  { code: "5020", name: "Caretaker Salary", type: "expense" },
  { code: "5030", name: "Gym Maintenance", type: "expense" },
  { code: "5040", name: "Rent Expense", type: "expense" },
  { code: "5050", name: "Supplies Expense", type: "expense" },
  { code: "5060", name: "Internet and Phone", type: "expense" },
  { code: "5070", name: "Cleaning Expense", type: "expense" },
  { code: "5090", name: "Other Expense", type: "expense" }
].map((account) => ({ ...account, dataset: "operational" }));

export const REVENUE_SYSTEM_ACCOUNTS = {
  cash: { code: "1010", name: "Cash on Hand", type: "asset" },
  electronic: { code: "1020", name: "E-wallet and Bank Clearing", type: "asset" },
  membershipRevenue: { code: "4010", name: "Membership Revenue", type: "revenue" },
  dailyPassRevenue: { code: "4020", name: "Daily Pass Revenue", type: "revenue" }
};

export const REQUIRED_OPERATIONAL_ACCOUNT_CODES = new Set([
  ...FINANCE_DEFAULT_ACCOUNTS,
  ...EXPENSE_DEFAULT_ACCOUNTS,
  ...Object.values(REVENUE_SYSTEM_ACCOUNTS)
].map((account) => account.code));
