import test from "node:test";
import assert from "node:assert/strict";
import { analyticsCsvFilename, buildAnalyticsCsv } from "../src/features/analytics/analyticsCsv.js";

const analytics = {
  dataset: "operational",
  timeZone: "Asia/Manila",
  dateRange: { from: "2026-12-01", to: "2026-12-31" },
  summary: {
    revenueCents: 500000,
    expenseCents: 100000,
    netIncomeCents: 400000,
    operatingMarginPercent: 80,
    roiPercent: null,
    collectionsCents: 550000
  },
  accounts: [
    { code: "5010", name: "Rent", type: "expense", amountCents: 80000 },
    { code: "5020", name: "Utilities", type: "expense", amountCents: 20000 },
    { code: "4010", name: "Membership revenue", type: "revenue", amountCents: 500000 }
  ],
  monthly: [{
    month: "2026-12",
    revenueCents: 500000,
    expenseCents: 100000,
    netIncomeCents: 400000,
    collectionsCents: 550000
  }]
};

const activity = {
  summary: {
    registeredMemberAccounts: 8,
    activeMembers: 4,
    activeSubscriptions: 5,
    newMemberAccounts: 2,
    newMemberships: 3,
    renewals: 1,
    membershipExpirations: 2,
    memberCheckIns: 12,
    dailyPassAdmissions: 3,
    dailyPassSales: 2,
    totalAdmissions: 15,
    uniqueAccountMembersAttended: 4
  },
  monthly: [{
    month: "2026-12",
    newMemberAccounts: 2,
    newMemberships: 3,
    renewals: 1,
    membershipExpirations: 2,
    memberCheckIns: 12,
    dailyPassAdmissions: 3,
    dailyPassSales: 2,
    totalAdmissions: 15
  }],
  planBreakdown: [{
    name: "Monthly",
    type: "monthly",
    memberships: 4,
    newMemberships: 3,
    renewals: 1,
    revenueCents: 600000
  }]
};

test("analytics CSV includes financial totals, expense shares, and operational membership metrics", () => {
  const csv = buildAnalyticsCsv({
    analytics,
    activity,
    comparisonAnalytics: {
      summary: {
        revenueCents: 400000,
        expenseCents: 90000,
        netIncomeCents: 310000,
        operatingMarginPercent: 77.5,
        roiPercent: null,
        collectionsCents: 450000
      }
    },
    comparisonRange: { from: "2026-10-31", to: "2026-11-30" }
  });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Posted revenue (PHP)","5000"'));
  assert.ok(csv.includes('"Posted revenue (PHP)","5000","4000","1000"'));
  assert.ok(csv.includes('"Rent","5010","800","80"'));
  assert.ok(csv.includes('"4010","Membership revenue","revenue","5000"'));
  assert.ok(csv.includes('"Membership expirations","2"'));
  assert.ok(csv.includes('"2026-12","5000","1000","4000","5500"'));
  assert.ok(csv.includes('"Monthly","monthly","4","3","1","6000"'));
  assert.equal(analyticsCsvFilename(analytics), "ancla-analytics-2026-12-01-to-2026-12-31.csv");
});

test("analytics CSV neutralizes formula-like account text and reports unavailable comparisons", () => {
  const unsafeAnalytics = {
    ...analytics,
    accounts: [{ code: "5010", name: '=HYPERLINK("https://example.test","open")', type: "expense", amountCents: 100000 }]
  };
  const csv = buildAnalyticsCsv({
    analytics: unsafeAnalytics,
    activity: null,
    activityError: "Activity is unavailable.",
    comparisonRange: { from: "2026-10-31", to: "2026-11-30" },
    comparisonError: "Comparison could not be loaded."
  });
  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.test"",""open"")"`));
  assert.ok(csv.includes('"Comparison status","Unavailable","Comparison could not be loaded."'));
  assert.ok(csv.includes('"Activity data status","Activity is unavailable."'));
  const uncomparableCsv = buildAnalyticsCsv({ analytics, activity });
  assert.ok(!uncomparableCsv.includes('"Comparison status"'));
  assert.throws(() => buildAnalyticsCsv({ analytics: null }), TypeError);
});
