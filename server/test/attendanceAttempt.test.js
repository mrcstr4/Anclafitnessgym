import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AttendanceAttempt } from "../src/models/AttendanceAttempt.js";

test("inactive-membership scan attempts have a separate, restricted record type", async () => {
  const memberId = new mongoose.Types.ObjectId();
  const attempt = new AttendanceAttempt({
    memberId,
    source: "member_scan",
    reason: "no_active_membership",
    attemptedAt: new Date()
  });

  await assert.doesNotReject(() => attempt.validate());
  assert.match(attempt.collection.collectionName, /attendanceattempts/i);

  const invalidAttempt = new AttendanceAttempt({
    memberId,
    source: "member_scan",
    reason: "unknown",
    attemptedAt: new Date()
  });
  await assert.rejects(
    invalidAttempt.validate(),
    (error) => error.errors.reason.kind === "enum"
  );
});
