import test from "node:test";
import assert from "node:assert/strict";
import { Attendance } from "../src/models/Attendance.js";
import { DailyPassSale } from "../src/models/DailyPassSale.js";
import { JournalEntry } from "../src/models/JournalEntry.js";
import { Payment } from "../src/models/Payment.js";
import { Subscription } from "../src/models/Subscription.js";
import { User } from "../src/models/User.js";
import { getActivityAnalytics, getFinancialAnalytics } from "../src/modules/analytics/analytics.service.js";
import { validateFinancialQuery } from "../src/modules/analytics/analytics.validation.js";

test("financial analytics validates Manila dates and limits reporting periods", () => {
  const filters = validateFinancialQuery(
    { dataset: "demo", from: "2026-12-16", to: "2026-12-16" },
    new Date("2026-12-16T06:00:00.000Z")
  );
  assert.equal(filters.startAt.toISOString(), "2026-12-15T16:00:00.000Z");
  assert.equal(filters.endBefore.toISOString(), "2026-12-16T16:00:00.000Z");
  assert.equal(filters.dataset, "demo");
  assert.throws(
    () => validateFinancialQuery({ from: "2026-02-30", to: "2026-03-01" }),
    /valid calendar date/
  );
  assert.throws(
    () => validateFinancialQuery({ from: "2020-01-01", to: "2026-12-01" }),
    /36 calendar months/
  );
});

test("operational analytics combines confirmed membership and daily-pass collections by method", async () => {
  const originalJournalAggregate = JournalEntry.aggregate;
  const originalPaymentAggregate = Payment.aggregate;
  const originalDailyPassAggregate = DailyPassSale.aggregate;
  JournalEntry.aggregate = async () => [{
    months: [{ _id: "2026-12", revenueCents: 300000, expenseCents: 0 }],
    accounts: []
  }];
  Payment.aggregate = async () => [{
    months: [{ _id: "2026-12", amountCents: 200000 }],
    methods: [{ _id: "Cash", amountCents: 200000, transactionCount: 1 }]
  }];
  DailyPassSale.aggregate = async () => [{
    months: [{ _id: "2026-12", amountCents: 100000 }],
    methods: [{ _id: "Cash", amountCents: 60000, transactionCount: 2 }, { _id: "GCash", amountCents: 40000, transactionCount: 1 }]
  }];

  try {
    const filters = validateFinancialQuery({
      dataset: "operational",
      from: "2026-12-01",
      to: "2026-12-31"
    });
    const result = await getFinancialAnalytics(filters);
    assert.equal(result.summary.collectionsCents, 300000);
    assert.equal(result.monthly[0].collectionsCents, 300000);
    assert.deepEqual(result.collectionsByMethod, [
      { name: "Cash", amountCents: 260000, transactionCount: 3 },
      { name: "GCash", amountCents: 40000, transactionCount: 1 }
    ]);
  } finally {
    JournalEntry.aggregate = originalJournalAggregate;
    Payment.aggregate = originalPaymentAggregate;
    DailyPassSale.aggregate = originalDailyPassAggregate;
  }
});

test("activity analytics totals member check-ins and daily-pass admissions without double counting accounts", async () => {
  const originalUserCount = User.countDocuments;
  const originalUserAggregate = User.aggregate;
  const originalSubscriptionCount = Subscription.countDocuments;
  const originalSubscriptionDistinct = Subscription.distinct;
  const originalSubscriptionAggregate = Subscription.aggregate;
  const originalPaymentAggregate = Payment.aggregate;
  const originalAttendanceAggregate = Attendance.aggregate;
  const originalDailyPassAggregate = DailyPassSale.aggregate;
  const memberId = "member-1";
  const secondMemberId = "member-2";
  let subscriptionFilter;
  let expirationFilter;

  User.countDocuments = async (filter) => filter._id ? 1 : 10;
  User.aggregate = async () => [{ _id: "2026-12", count: 4 }];
  Subscription.countDocuments = async (filter) => {
    subscriptionFilter = filter;
    return 3;
  };
  Subscription.distinct = async () => [memberId];
  Subscription.aggregate = async (pipeline) => {
    expirationFilter = pipeline[0].$match;
    return [{
      _id: "2026-12",
      membershipExpirations: 2
    }];
  };
  Payment.aggregate = async () => [{
    monthly: [{
      _id: "2026-12",
      activatedMemberships: 2,
      newMemberships: 1,
      renewals: 1
    }],
    plans: [{
      _id: { planId: "plan-1", name: "Monthly", type: "monthly" },
      memberships: 2,
      newMemberships: 1,
      renewals: 1,
      revenueCents: 500000
    }]
  }];
  Attendance.aggregate = async () => [{
    _id: "2026-12",
    memberCheckIns: 5,
    uniqueMemberIds: [memberId],
    selfServiceCheckIns: 2,
    adminScannedCheckIns: 3
  }];
  DailyPassSale.aggregate = async () => [{
    _id: "2026-12",
    dailyPassAdmissions: 3,
    dailyPassSales: 2,
    linkedMemberIds: [memberId, secondMemberId]
  }];

  try {
    const filters = validateFinancialQuery({
      dataset: "operational",
      from: "2026-12-01",
      to: "2026-12-31"
    });
    const result = await getActivityAnalytics(filters);
    assert.equal(result.summary.registeredMemberAccounts, 10);
    assert.equal(result.summary.activeMembers, 1);
    assert.equal(result.summary.activeSubscriptions, 3);
    assert.equal(result.summary.totalAdmissions, 8);
    assert.equal(result.summary.uniqueAccountMembersAttended, 2);
    assert.equal(result.summary.membershipExpirations, 2);
    assert.equal(result.monthly[0].activatedMemberships, 2);
    assert.equal(result.monthly[0].newMemberships, 1);
    assert.equal(result.monthly[0].renewals, 1);
    assert.equal(result.monthly[0].membershipExpirations, 2);
    assert.equal(result.monthly[0].selfServiceCheckIns, 2);
    assert.equal(result.monthly[0].dailyPassSales, 2);
    assert.deepEqual(result.planBreakdown, [{
      planId: "plan-1",
      name: "Monthly",
      type: "monthly",
      memberships: 2,
      newMemberships: 1,
      renewals: 1,
      revenueCents: 500000
    }]);
    assert.deepEqual(expirationFilter.status, { $in: ["active", "expired"] });
    assert.ok(expirationFilter.startsAt.$lte instanceof Date);
    assert.deepEqual(expirationFilter.expiresAt, {
      $gte: filters.startAt,
      $lt: filters.endBefore
    });
    assert.strictEqual(subscriptionFilter.startsAt.$lte, subscriptionFilter.expiresAt.$gt);
  } finally {
    User.countDocuments = originalUserCount;
    User.aggregate = originalUserAggregate;
    Subscription.countDocuments = originalSubscriptionCount;
    Subscription.distinct = originalSubscriptionDistinct;
    Subscription.aggregate = originalSubscriptionAggregate;
    Payment.aggregate = originalPaymentAggregate;
    Attendance.aggregate = originalAttendanceAggregate;
    DailyPassSale.aggregate = originalDailyPassAggregate;
  }
});

test("financial analytics fills empty months and calculates summaries from posted ledger rows", async () => {
  const originalAggregate = JournalEntry.aggregate;
  let pipeline;
  JournalEntry.aggregate = async (value) => {
    pipeline = value;
    return [{
      months: [
        { _id: "2026-11", revenueCents: 450000, expenseCents: 220000 },
        { _id: "2026-12", revenueCents: 500000, expenseCents: 250000 }
      ],
      accounts: [
        { _id: { code: "4010", name: "Membership Revenue", type: "revenue" }, amountCents: 950000 },
        { _id: { code: "5010", name: "Rent Expense", type: "expense" }, amountCents: 470000 }
      ]
    }];
  };

  try {
    const filters = validateFinancialQuery({
      dataset: "demo",
      from: "2026-10-01",
      to: "2026-12-16"
    });
    const result = await getFinancialAnalytics(filters);
    assert.equal(result.monthly.length, 3);
    assert.deepEqual(result.monthly[0], {
      month: "2026-10",
      label: "Oct 2026",
      revenueCents: 0,
      expenseCents: 0,
      netIncomeCents: 0,
      collectionsCents: null
    });
    assert.equal(result.summary.revenueCents, 950000);
    assert.equal(result.summary.expenseCents, 470000);
    assert.equal(result.summary.netIncomeCents, 480000);
    assert.equal(result.summary.operatingMarginPercent, 50.53);
    assert.equal(result.summary.roiPercent, null);
    assert.equal(result.accounts.length, 2);
    assert.equal(pipeline[0].$match.status, "posted");
    assert.equal(pipeline[0].$match.dataset, "demo");
  } finally {
    JournalEntry.aggregate = originalAggregate;
  }
});

test("operational ROI uses selected-period net income against the configured invested capital", async () => {
  const originalJournalAggregate = JournalEntry.aggregate;
  const originalPaymentAggregate = Payment.aggregate;
  const originalDailyPassAggregate = DailyPassSale.aggregate;
  JournalEntry.aggregate = async () => [{
    months: [{ _id: "2026-12", revenueCents: 1000000, expenseCents: 200000 }],
    accounts: []
  }];
  Payment.aggregate = async () => [{}];
  DailyPassSale.aggregate = async () => [{}];

  try {
    const filters = validateFinancialQuery({
      dataset: "operational",
      from: "2026-12-01",
      to: "2026-12-31"
    });
    const result = await getFinancialAnalytics(filters, { roiInvestedCapitalCents: 10000000 });
    assert.equal(result.summary.roiPercent, 8);
    assert.equal(result.summary.roiInvestedCapitalCents, 10000000);
    assert.equal(result.summary.roiUnavailableReason, null);
  } finally {
    JournalEntry.aggregate = originalJournalAggregate;
    Payment.aggregate = originalPaymentAggregate;
    DailyPassSale.aggregate = originalDailyPassAggregate;
  }
});
