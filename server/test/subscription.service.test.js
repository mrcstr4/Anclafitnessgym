import test from "node:test";
import assert from "node:assert/strict";
import { MembershipAdjustment } from "../src/models/MembershipAdjustment.js";
import { Subscription } from "../src/models/Subscription.js";
import {
  addMembershipDuration,
  grantMembershipBonusDays
} from "../src/modules/memberships/subscription.service.js";

test("monthly membership duration uses calendar arithmetic in Asia/Manila", () => {
  const start = new Date("2024-01-30T16:30:15.250Z");
  const expiration = addMembershipDuration(start, { type: "monthly", durationCount: 1 });
  assert.equal(expiration.toISOString(), "2024-02-28T16:30:15.250Z");
});

test("daily and weekly durations preserve Manila local time", () => {
  const start = new Date("2024-01-31T02:00:00.000Z");
  const dailyExpiration = addMembershipDuration(start, { type: "daily", durationCount: 1 });
  const weeklyExpiration = addMembershipDuration(start, { type: "weekly", durationCount: 1 });
  assert.equal(dailyExpiration.toISOString(), "2024-02-01T02:00:00.000Z");
  assert.equal(weeklyExpiration.toISOString(), "2024-02-07T02:00:00.000Z");
});

test("yearly duration clamps leap-day starts to the final day of February", () => {
  const start = new Date("2024-02-28T16:00:00.000Z");
  const expiration = addMembershipDuration(start, { type: "yearly", durationCount: 1 });
  assert.equal(expiration.toISOString(), "2025-02-27T16:00:00.000Z");
  assert.equal(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" }).format(expiration),
    "2025-02-28"
  );
});

test("bonus days extend the membership and shift all approved early-renewal dates", async () => {
  const current = {
    _id: "current",
    memberId: "member",
    status: "active",
    startsAt: new Date("2026-03-01T02:00:00.000Z"),
    expiresAt: new Date("2026-03-31T02:00:00.000Z"),
    async save() {}
  };
  const renewal = {
    _id: "renewal",
    renewalOf: "current",
    status: "active",
    startsAt: new Date("2026-03-31T02:00:00.000Z"),
    expiresAt: new Date("2026-04-30T02:00:00.000Z"),
    async save() {}
  };
  const secondRenewal = {
    _id: "second-renewal",
    renewalOf: "current",
    status: "active",
    startsAt: new Date("2026-03-31T02:00:00.000Z"),
    expiresAt: new Date("2026-04-30T02:00:00.000Z"),
    async save() {}
  };
  const originalMethods = {
    startSession: Subscription.startSession,
    findById: Subscription.findById,
    find: Subscription.find,
    create: MembershipAdjustment.create
  };

  Subscription.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    async endSession() {}
  });
  Subscription.findById = () => ({ session: async () => current });
  Subscription.find = (filter) => ({
    sort() {
      return this;
    },
    session: async () => String(filter.renewalOf) === "current" ? [renewal, secondRenewal] : []
  });
  MembershipAdjustment.create = async ([adjustment]) => [{ _id: "adjustment", ...adjustment }];

  try {
    const result = await grantMembershipBonusDays({
      subscriptionId: "current",
      adminId: "admin",
      days: 3,
      reason: "Owner-approved training closure credit",
      now: new Date("2026-03-01T00:00:00.000Z")
    });

    assert.equal(current.expiresAt.toISOString(), "2026-04-03T02:00:00.000Z");
    assert.equal(renewal.startsAt.toISOString(), "2026-04-03T02:00:00.000Z");
    assert.equal(renewal.expiresAt.toISOString(), "2026-05-03T02:00:00.000Z");
    assert.equal(secondRenewal.startsAt.toISOString(), "2026-04-03T02:00:00.000Z");
    assert.equal(secondRenewal.expiresAt.toISOString(), "2026-05-03T02:00:00.000Z");
    assert.equal(result.adjustment.days, 3);
    assert.equal(result.adjustment.adminId, "admin");
    assert.equal(result.adjustment.subscriptionId, "current");
    assert.equal(result.adjustment.reason, "Owner-approved training closure credit");
    assert.equal(result.adjustment.previousExpiresAt.toISOString(), "2026-03-31T02:00:00.000Z");
    assert.equal(result.adjustment.adjustedExpiresAt.toISOString(), "2026-04-03T02:00:00.000Z");
    assert.equal(result.shiftedRenewals, 2);
  } finally {
    Subscription.startSession = originalMethods.startSession;
    Subscription.findById = originalMethods.findById;
    Subscription.find = originalMethods.find;
    MembershipAdjustment.create = originalMethods.create;
  }
});

test("bonus-day grant rejects non-whole or out-of-range day counts", async () => {
  await assert.rejects(
    grantMembershipBonusDays({
      subscriptionId: "current",
      adminId: "admin",
      days: 0,
      reason: "Owner-approved credit"
    }),
    (error) => error.code === "INVALID_BONUS_DAYS"
  );
});
