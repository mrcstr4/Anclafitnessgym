import test from "node:test";
import assert from "node:assert/strict";
import { addMembershipDuration } from "../src/modules/memberships/subscription.service.js";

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
