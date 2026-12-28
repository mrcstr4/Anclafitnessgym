import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { Attendance } from "../../models/Attendance.js";
import { DailyPassSale } from "../../models/DailyPassSale.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { Payment } from "../../models/Payment.js";
import { Subscription } from "../../models/Subscription.js";
import { User } from "../../models/User.js";
import { createMonthBuckets } from "./analytics.validation.js";

function roundPercent(value) {
  return Math.round(value * 100) / 100;
}

function dateMonthExpression(field) {
  return {
    $dateToString: {
      format: "%Y-%m",
      date: field,
      timezone: "Asia/Manila"
    }
  };
}

async function getCollections(filters) {
  const dateRange = { $gte: filters.startAt, $lt: filters.endBefore };
  const [paymentResult, dailyPassResult] = await Promise.all([
    Payment.aggregate([
      { $match: { status: "paid" } },
      { $addFields: { collectionDate: { $ifNull: ["$verifiedAt", "$updatedAt"] } } },
      { $match: { collectionDate: dateRange } },
      {
        $facet: {
          months: [
            { $group: { _id: dateMonthExpression("$collectionDate"), amountCents: { $sum: "$amountCents" } } },
            { $sort: { _id: 1 } }
          ],
          methods: [
            {
              $group: {
                _id: "$paymentMethodName",
                amountCents: { $sum: "$amountCents" },
                transactionCount: { $sum: 1 }
              }
            }
          ]
        }
      }
    ]),
    DailyPassSale.aggregate([
      { $match: { soldAt: dateRange } },
      {
        $facet: {
          months: [
            { $group: { _id: dateMonthExpression("$soldAt"), amountCents: { $sum: "$amountCents" } } },
            { $sort: { _id: 1 } }
          ],
          methods: [
            {
              $group: {
                _id: "$paymentMethodName",
                amountCents: { $sum: "$amountCents" },
                transactionCount: { $sum: 1 }
              }
            }
          ]
        }
      }
    ])
  ]);
  const collectionsByMonth = new Map();
  for (const row of [
    ...(paymentResult[0]?.months || []),
    ...(dailyPassResult[0]?.months || [])
  ]) {
    collectionsByMonth.set(row._id, (collectionsByMonth.get(row._id) || 0) + row.amountCents);
  }
  const collectionsByMethod = new Map();
  for (const row of [
    ...(paymentResult[0]?.methods || []),
    ...(dailyPassResult[0]?.methods || [])
  ]) {
    const name = row._id || "Unspecified payment method";
    const current = collectionsByMethod.get(name) || { amountCents: 0, transactionCount: 0 };
    current.amountCents += row.amountCents;
    current.transactionCount += row.transactionCount;
    collectionsByMethod.set(name, current);
  }
  return {
    byMonth: collectionsByMonth,
    methods: [...collectionsByMethod.entries()]
      .map(([name, totals]) => ({ name, ...totals }))
      .sort((left, right) => right.amountCents - left.amountCents),
    totalCents: [...collectionsByMonth.values()].reduce((sum, amount) => sum + amount, 0)
  };
}

export async function getFinancialAnalytics(filters, { roiInvestedCapitalCents = null } = {}) {
  const [aggregateResult] = await JournalEntry.aggregate([
    {
      $match: {
        dataset: filters.dataset,
        status: "posted",
        entryDate: { $gte: filters.startAt, $lt: filters.endBefore }
      }
    },
    { $unwind: "$lines" },
    {
      $lookup: {
        from: ChartOfAccount.collection.name,
        localField: "lines.accountId",
        foreignField: "_id",
        as: "account"
      }
    },
    { $unwind: "$account" },
    { $match: { "account.dataset": filters.dataset } },
    {
      $facet: {
        months: [
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m",
                  date: "$entryDate",
                  timezone: "Asia/Manila"
                }
              },
              revenueCents: {
                $sum: {
                  $cond: [
                    { $eq: ["$account.type", "revenue"] },
                    { $subtract: ["$lines.creditCents", "$lines.debitCents"] },
                    0
                  ]
                }
              },
              expenseCents: {
                $sum: {
                  $cond: [
                    { $eq: ["$account.type", "expense"] },
                    { $subtract: ["$lines.debitCents", "$lines.creditCents"] },
                    0
                  ]
                }
              }
            }
          },
          { $sort: { _id: 1 } }
        ],
        accounts: [
          { $match: { "account.type": { $in: ["revenue", "expense"] } } },
          {
            $group: {
              _id: {
                code: "$account.code",
                name: "$account.name",
                type: "$account.type"
              },
              amountCents: {
                $sum: {
                  $cond: [
                    { $eq: ["$account.type", "revenue"] },
                    { $subtract: ["$lines.creditCents", "$lines.debitCents"] },
                    { $subtract: ["$lines.debitCents", "$lines.creditCents"] }
                  ]
                }
              }
            }
          },
          { $sort: { amountCents: -1, "_id.code": 1 } }
        ]
      }
    }
  ]);

  const monthRows = new Map((aggregateResult?.months || []).map((row) => [row._id, row]));
  const monthly = createMonthBuckets(filters.from, filters.to).map(({ month, label }) => {
    const row = monthRows.get(month);
    const revenueCents = row?.revenueCents || 0;
    const expenseCents = row?.expenseCents || 0;
    return {
      month,
      label,
      revenueCents,
      expenseCents,
      netIncomeCents: revenueCents - expenseCents
    };
  });
  const revenueCents = monthly.reduce((sum, month) => sum + month.revenueCents, 0);
  const expenseCents = monthly.reduce((sum, month) => sum + month.expenseCents, 0);
  const netIncomeCents = revenueCents - expenseCents;
  const collectionData = filters.dataset === "operational" ? await getCollections(filters) : null;
  if (collectionData) {
    for (const month of monthly) {
      month.collectionsCents = collectionData.byMonth.get(month.month) || 0;
    }
  } else {
    for (const month of monthly) month.collectionsCents = null;
  }
  const operatingMarginPercent = revenueCents > 0
    ? roundPercent((netIncomeCents / revenueCents) * 100)
    : null;
  const validRoiBasis = filters.dataset === "operational"
    && Number.isSafeInteger(roiInvestedCapitalCents)
    && roiInvestedCapitalCents > 0;
  const roiPercent = validRoiBasis
    ? roundPercent((netIncomeCents / roiInvestedCapitalCents) * 100)
    : null;
  const roiUnavailableReason = filters.dataset === "demo"
    ? "ROI is available only for actual accounting records."
    : validRoiBasis
      ? null
      : "Set ROI_INVESTED_CAPITAL_PHP in the project .env.";

  return {
    dataset: filters.dataset,
    timeZone: "Asia/Manila",
    dateRange: { from: filters.from, to: filters.to },
    demoNotice: filters.dataset === "demo"
      ? "Illustrative demo journal entries only. These are not real gym financial results; revenue recognition policy and opening balances are not configured."
      : null,
    summary: {
      revenueCents,
      expenseCents,
      netIncomeCents,
      operatingMarginPercent,
      operatingMarginUnavailableReason: operatingMarginPercent === null ? "No posted revenue in this date range." : null,
      roiPercent,
      roiInvestedCapitalCents: validRoiBasis ? roiInvestedCapitalCents : null,
      roiUnavailableReason,
      collectionsCents: collectionData?.totalCents ?? null,
      collectionsUnavailableReason: collectionData
        ? null
        : "Demo journal examples do not include separate payment collection records."
    },
    monthly,
    collectionsByMethod: collectionData?.methods || [],
    accounts: (aggregateResult?.accounts || []).map((row) => ({
      code: row._id.code,
      name: row._id.name,
      type: row._id.type,
      amountCents: row.amountCents
    }))
  };
}

export async function getActivityAnalytics(filters) {
  const dateRange = { $gte: filters.startAt, $lt: filters.endBefore };
  const now = new Date();
  const activeSubscriptionFilter = {
    status: "active",
    startsAt: { $lte: now },
    expiresAt: { $gt: now }
  };
  const [registeredMemberAccounts, activeSubscriptionCount, activeMemberIds, newMemberRows, activationRows, expirationRows, attendanceRows, dailyPassRows] = await Promise.all([
    User.countDocuments({ role: "member" }),
    Subscription.countDocuments(activeSubscriptionFilter),
    Subscription.distinct("memberId", activeSubscriptionFilter),
    User.aggregate([
      { $match: { role: "member", createdAt: dateRange } },
      { $group: { _id: dateMonthExpression("$createdAt"), count: { $sum: 1 } } }
    ]),
    Payment.aggregate([
      { $match: { status: "paid" } },
      { $addFields: { activityDate: { $ifNull: ["$verifiedAt", "$updatedAt"] } } },
      { $match: { activityDate: dateRange } },
      {
        $lookup: {
          from: Subscription.collection.name,
          localField: "subscriptionId",
          foreignField: "_id",
          as: "subscription"
        }
      },
      { $unwind: { path: "$subscription", preserveNullAndEmptyArrays: true } },
      {
        $facet: {
          monthly: [
            {
              $group: {
                _id: dateMonthExpression("$activityDate"),
                activatedMemberships: { $sum: 1 },
                newMemberships: {
                  $sum: {
                    $cond: [
                      { $eq: [{ $ifNull: ["$subscription.renewalOf", null] }, null] },
                      1,
                      0
                    ]
                  }
                },
                renewals: {
                  $sum: {
                    $cond: [
                      { $ne: [{ $ifNull: ["$subscription.renewalOf", null] }, null] },
                      1,
                      0
                    ]
                  }
                }
              }
            }
          ],
          plans: [
            { $match: { "subscription.planSnapshot.planId": { $ne: null } } },
            {
              $group: {
                _id: {
                  planId: "$subscription.planSnapshot.planId",
                  name: "$subscription.planSnapshot.name",
                  type: "$subscription.planSnapshot.type"
                },
                memberships: { $sum: 1 },
                newMemberships: {
                  $sum: {
                    $cond: [
                      { $eq: [{ $ifNull: ["$subscription.renewalOf", null] }, null] },
                      1,
                      0
                    ]
                  }
                },
                renewals: {
                  $sum: {
                    $cond: [
                      { $ne: [{ $ifNull: ["$subscription.renewalOf", null] }, null] },
                      1,
                      0
                    ]
                  }
                },
                revenueCents: { $sum: "$amountCents" }
              }
            },
            { $sort: { memberships: -1, "_id.name": 1 } }
          ]
        }
      }
    ]),
    Subscription.aggregate([
      {
        $match: {
          status: { $in: ["active", "expired"] },
          startsAt: { $ne: null, $lte: now },
          expiresAt: dateRange
        }
      },
      {
        $group: {
          _id: dateMonthExpression("$expiresAt"),
          membershipExpirations: { $sum: 1 }
        }
      }
    ]),
    Attendance.aggregate([
      { $match: { checkedInAt: dateRange } },
      {
        $group: {
          _id: dateMonthExpression("$checkedInAt"),
          memberCheckIns: { $sum: 1 },
          uniqueMemberIds: { $addToSet: "$memberId" },
          selfServiceCheckIns: { $sum: { $cond: [{ $eq: ["$source", "member_scan"] }, 1, 0] } },
          adminScannedCheckIns: { $sum: { $cond: [{ $eq: ["$source", "admin_scan"] }, 1, 0] } }
        }
      }
    ]),
    DailyPassSale.aggregate([
      { $match: { soldAt: dateRange } },
      {
        $group: {
          _id: dateMonthExpression("$soldAt"),
          dailyPassAdmissions: { $sum: "$guestCount" },
          dailyPassSales: { $sum: 1 },
          linkedMemberIds: { $addToSet: "$memberId" }
        }
      }
    ])
  ]);

  const newMemberMap = new Map(newMemberRows.map((row) => [row._id, row.count]));
  const activationData = activationRows[0] || {};
  const activationMap = new Map((activationData.monthly || []).map((row) => [row._id, row]));
  const expirationMap = new Map(expirationRows.map((row) => [row._id, row.membershipExpirations]));
  const planBreakdown = (activationData.plans || []).map((row) => ({
    planId: row._id.planId.toString(),
    name: row._id.name,
    type: row._id.type,
    memberships: row.memberships,
    newMemberships: row.newMemberships,
    renewals: row.renewals,
    revenueCents: row.revenueCents
  }));
  const attendanceMap = new Map(attendanceRows.map((row) => [row._id, row]));
  const dailyPassMap = new Map(dailyPassRows.map((row) => [row._id, row]));
  const monthly = createMonthBuckets(filters.from, filters.to).map(({ month, label }) => {
    const attendance = attendanceMap.get(month);
    const dailyPass = dailyPassMap.get(month);
    const activations = activationMap.get(month);
    const memberIds = new Set([
      ...(attendance?.uniqueMemberIds || []).filter(Boolean).map((id) => id.toString()),
      ...(dailyPass?.linkedMemberIds || []).filter(Boolean).map((id) => id.toString())
    ]);
    const memberCheckIns = attendance?.memberCheckIns || 0;
    const dailyPassAdmissions = dailyPass?.dailyPassAdmissions || 0;
    return {
      month,
      label,
      newMemberAccounts: newMemberMap.get(month) || 0,
      activatedMemberships: activations?.activatedMemberships || 0,
      newMemberships: activations?.newMemberships || 0,
      renewals: activations?.renewals || 0,
      membershipExpirations: expirationMap.get(month) || 0,
      memberCheckIns,
      selfServiceCheckIns: attendance?.selfServiceCheckIns || 0,
      adminScannedCheckIns: attendance?.adminScannedCheckIns || 0,
      dailyPassAdmissions,
      dailyPassSales: dailyPass?.dailyPassSales || 0,
      totalAdmissions: memberCheckIns + dailyPassAdmissions,
      uniqueAccountMembersAttended: memberIds.size
    };
  });
  const uniqueAccountMemberIds = new Set();
  for (const month of [...attendanceRows, ...dailyPassRows]) {
    for (const id of [...(month.uniqueMemberIds || []), ...(month.linkedMemberIds || [])]) {
      if (id) uniqueAccountMemberIds.add(id.toString());
    }
  }
  const totals = monthly.reduce((result, month) => {
    result.newMemberAccounts += month.newMemberAccounts;
    result.activatedMemberships += month.activatedMemberships;
    result.newMemberships += month.newMemberships;
    result.renewals += month.renewals;
    result.membershipExpirations += month.membershipExpirations;
    result.memberCheckIns += month.memberCheckIns;
    result.dailyPassAdmissions += month.dailyPassAdmissions;
    result.dailyPassSales += month.dailyPassSales;
    result.totalAdmissions += month.totalAdmissions;
    return result;
  }, {
    newMemberAccounts: 0,
    activatedMemberships: 0,
    newMemberships: 0,
    renewals: 0,
    membershipExpirations: 0,
    memberCheckIns: 0,
    dailyPassAdmissions: 0,
    dailyPassSales: 0,
    totalAdmissions: 0
  });
  const activeMembers = activeMemberIds.length
    ? await User.countDocuments({ _id: { $in: activeMemberIds }, role: "member", status: "active" })
    : 0;

  return {
    timeZone: "Asia/Manila",
    dateRange: { from: filters.from, to: filters.to },
    summary: {
      registeredMemberAccounts,
      activeMembers,
      activeSubscriptions: activeSubscriptionCount,
      ...totals,
      uniqueAccountMembersAttended: uniqueAccountMemberIds.size
    },
    monthly,
    planBreakdown
  };
}
