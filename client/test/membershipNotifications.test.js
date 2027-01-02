import test from "node:test";
import assert from "node:assert/strict";
import { getMembershipExpiryReminders } from "../src/features/memberships/membershipNotifications.js";

test("membership reminders use Manila calendar days and include the final week", () => {
  const reminders = getMembershipExpiryReminders([
    { id: "soon", status: "active", expiresAt: "2026-03-09T15:59:00.000Z" },
    { id: "today", status: "active", expiresAt: "2026-03-02T02:00:00.000Z" },
    { id: "scheduled", status: "scheduled", expiresAt: "2026-03-03T00:00:00.000Z" },
    { id: "later", status: "active", expiresAt: "2026-03-10T16:00:00.000Z" }
  ], new Date("2026-03-01T18:00:00.000Z"));

  assert.deepEqual(reminders.map(({ subscription, daysRemaining }) => [subscription.id, daysRemaining]), [
    ["soon", 7],
    ["today", 0]
  ]);
});

test("membership reminders exclude memberships whose expiry has passed", () => {
  const reminders = getMembershipExpiryReminders([
    { id: "expired", status: "expired", expiresAt: "2026-03-01T17:59:00.000Z" }
  ], new Date("2026-03-01T18:00:00.000Z"));

  assert.deepEqual(reminders, []);
});
