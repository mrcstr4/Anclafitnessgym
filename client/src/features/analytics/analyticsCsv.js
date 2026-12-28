import { serializeCsvRows } from "./reportCsv.js";

function amountInPesos(cents) {
  return cents / 100;
}

function expenseRows(analytics) {
  const expenses = analytics.accounts.filter((account) => account.type === "expense");
  return [
    ["Expense account", "Account code", "Amount (PHP)", "Share of net expenses (%)"],
    ...expenses.map((account) => [
      account.name,
      account.code,
      amountInPesos(account.amountCents),
      analytics.summary.expenseCents > 0
        ? (account.amountCents / analytics.summary.expenseCents) * 100
        : "Unavailable"
    ])
  ];
}

function comparisonRows({ analytics, comparisonAnalytics, comparisonRange, comparisonError }) {
  if (!comparisonRange && !comparisonAnalytics && !comparisonError) return [];
  const rows = [
    ["Financial comparison", "Current period", `${analytics.dateRange.from} to ${analytics.dateRange.to}`],
    ["Previous period", comparisonRange ? `${comparisonRange.from} to ${comparisonRange.to}` : "Unavailable"]
  ];
  if (!comparisonAnalytics) {
    rows.push(["Comparison status", "Unavailable", comparisonError || "Comparison data was not loaded."]);
    return rows;
  }

  rows.push(["Metric", "Current", "Previous", "Change"]);
  const metrics = [
    ["Posted revenue (PHP)", analytics.summary.revenueCents, comparisonAnalytics.summary.revenueCents, true],
    ["Posted expenses (PHP)", analytics.summary.expenseCents, comparisonAnalytics.summary.expenseCents, true],
    ["Net income (PHP)", analytics.summary.netIncomeCents, comparisonAnalytics.summary.netIncomeCents, true],
    ["Operating margin (%)", analytics.summary.operatingMarginPercent, comparisonAnalytics.summary.operatingMarginPercent, false],
    ["ROI (%)", analytics.summary.roiPercent, comparisonAnalytics.summary.roiPercent, false],
    ["Cash collections (PHP)", analytics.summary.collectionsCents, comparisonAnalytics.summary.collectionsCents, true]
  ];
  for (const [label, current, previous, isCurrency] of metrics) {
    if (current === null || current === undefined || previous === null || previous === undefined) {
      rows.push([label, "Unavailable", "Unavailable", "Unavailable"]);
      continue;
    }
    const currentValue = isCurrency ? amountInPesos(current) : current;
    const previousValue = isCurrency ? amountInPesos(previous) : previous;
    rows.push([
      label,
      currentValue,
      previousValue,
      currentValue - previousValue
    ]);
  }
  return rows;
}

function activityRows(activity, activityError) {
  if (!activity) {
    return [
      ["Operational records", "Unavailable"],
      ["Activity data status", activityError || "Activity data was not loaded."]
    ];
  }

  const summaryMetrics = [
    ["Registered member accounts", activity.summary.registeredMemberAccounts],
    ["Members with active subscriptions", activity.summary.activeMembers],
    ["Active subscription records", activity.summary.activeSubscriptions],
    ["New member accounts", activity.summary.newMemberAccounts],
    ["New memberships", activity.summary.newMemberships],
    ["Renewals", activity.summary.renewals],
    ["Membership expirations", activity.summary.membershipExpirations],
    ["Member check-ins", activity.summary.memberCheckIns],
    ["Daily-pass admissions", activity.summary.dailyPassAdmissions],
    ["Daily-pass sales", activity.summary.dailyPassSales],
    ["Total admissions", activity.summary.totalAdmissions],
    ["Unique account members attended", activity.summary.uniqueAccountMembersAttended]
  ];
  return [
    ["Operational activity summary", "Count"],
    ...summaryMetrics,
    [],
    ["Monthly activity"],
    [
      "Month",
      "New member accounts",
      "New memberships",
      "Renewals",
      "Membership expirations",
      "Member check-ins",
      "Daily-pass admissions",
      "Daily-pass sales",
      "Total admissions"
    ],
    ...activity.monthly.map((month) => [
      month.month,
      month.newMemberAccounts,
      month.newMemberships,
      month.renewals,
      month.membershipExpirations,
      month.memberCheckIns,
      month.dailyPassAdmissions,
      month.dailyPassSales,
      month.totalAdmissions
    ]),
    [],
    ["Membership purchases by plan"],
    [
      "Plan",
      "Plan type",
      "Confirmed purchases",
      "New memberships",
      "Renewals",
      "Revenue (PHP)"
    ],
    ...activity.planBreakdown.map((plan) => [
      plan.name,
      plan.type,
      plan.memberships,
      plan.newMemberships,
      plan.renewals,
      amountInPesos(plan.revenueCents)
    ])
  ];
}

export function buildAnalyticsCsv({
  analytics,
  activity = null,
  activityError = "",
  comparisonAnalytics = null,
  comparisonRange = null,
  comparisonError = ""
}) {
  if (
    !analytics
    || typeof analytics !== "object"
    || !analytics.summary
    || !analytics.dateRange
    || !Array.isArray(analytics.accounts)
    || !Array.isArray(analytics.monthly)
  ) {
    throw new TypeError("Financial analytics are required for CSV export.");
  }

  const rows = [
    ["Report", "ANCLA Fitness Gym analytics"],
    ["Financial data source", analytics.dataset],
    ["From", analytics.dateRange.from],
    ["To", analytics.dateRange.to],
    ["Business timezone", analytics.timeZone],
    [],
    ["Financial summary", "Value"],
    ["Posted revenue (PHP)", amountInPesos(analytics.summary.revenueCents)],
    ["Posted expenses (PHP)", amountInPesos(analytics.summary.expenseCents)],
    ["Net income (PHP)", amountInPesos(analytics.summary.netIncomeCents)],
    ["Operating margin (%)", analytics.summary.operatingMarginPercent ?? "Unavailable"],
    ["ROI (%)", analytics.summary.roiPercent ?? "Unavailable"],
    ["Cash collections (PHP)", analytics.summary.collectionsCents === null || analytics.summary.collectionsCents === undefined
      ? "Unavailable"
      : amountInPesos(analytics.summary.collectionsCents)],
    [],
    ["Ledger account breakdown"],
    ["Account code", "Account name", "Account type", "Amount (PHP)"],
    ...analytics.accounts.map((account) => [
      account.code,
      account.name,
      account.type,
      amountInPesos(account.amountCents)
    ]),
    [],
    ...expenseRows(analytics),
    [],
    ["Monthly financial results"],
    ["Month", "Revenue (PHP)", "Expenses (PHP)", "Net income (PHP)", "Cash collections (PHP)"],
    ...analytics.monthly.map((month) => [
      month.month,
      amountInPesos(month.revenueCents),
      amountInPesos(month.expenseCents),
      amountInPesos(month.netIncomeCents),
      month.collectionsCents === null || month.collectionsCents === undefined
        ? "Unavailable"
        : amountInPesos(month.collectionsCents)
    ]),
    [],
    ...comparisonRows({ analytics, comparisonAnalytics, comparisonRange, comparisonError }),
    [],
    ...activityRows(activity, activityError)
  ];
  return serializeCsvRows(rows);
}

export function analyticsCsvFilename(analytics) {
  if (!analytics?.dateRange?.from || !analytics.dateRange.to) {
    throw new TypeError("Analytics date range is required for the CSV filename.");
  }
  return `ancla-analytics-${analytics.dateRange.from}-to-${analytics.dateRange.to}.csv`;
}
