import test from "node:test";
import assert from "node:assert/strict";
import { getManilaDayKey, getManilaDayStart } from "../src/modules/attendance/attendanceDay.js";

test("Manila day start is local midnight regardless of UTC time of day", () => {
  // 15:30 Manila = 07:30 UTC same day
  const afternoon = new Date("2026-03-15T07:30:00.000Z");
  assert.equal(getManilaDayStart(afternoon).toISOString(), "2026-03-14T16:00:00.000Z");

  // 00:05 Manila = 16:05 UTC previous day
  const justAfterMidnight = new Date("2026-03-14T16:05:00.000Z");
  assert.equal(getManilaDayStart(justAfterMidnight).toISOString(), "2026-03-14T16:00:00.000Z");

  // 23:59 Manila = 15:59 UTC same day
  const justBeforeMidnight = new Date("2026-03-15T15:59:00.000Z");
  assert.equal(getManilaDayStart(justBeforeMidnight).toISOString(), "2026-03-14T16:00:00.000Z");
});

test("Manila day start rolls over at local midnight", () => {
  const beforeMidnight = new Date("2026-03-15T15:59:59.999Z");
  const afterMidnight = new Date("2026-03-15T16:00:00.000Z");
  assert.notEqual(
    getManilaDayStart(beforeMidnight).getTime(),
    getManilaDayStart(afterMidnight).getTime()
  );
  assert.equal(getManilaDayStart(afterMidnight).toISOString(), "2026-03-15T16:00:00.000Z");
});

test("Manila day key is YYYY-MM-DD format in Manila timezone", () => {
  // 15:30 Manila = 07:30 UTC same day
  const afternoon = new Date("2026-03-15T07:30:00.000Z");
  assert.equal(getManilaDayKey(afternoon), "2026-03-15");

  // 00:05 Manila = 16:05 UTC previous day
  const justAfterMidnight = new Date("2026-03-14T16:05:00.000Z");
  assert.equal(getManilaDayKey(justAfterMidnight), "2026-03-15");

  // 23:59 Manila = 15:59 UTC same day
  const justBeforeMidnight = new Date("2026-03-15T15:59:00.000Z");
  assert.equal(getManilaDayKey(justBeforeMidnight), "2026-03-15");
});

test("Manila day key rolls over at local midnight", () => {
  const beforeMidnight = new Date("2026-03-15T15:59:59.999Z");
  const afterMidnight = new Date("2026-03-15T16:00:00.000Z");
  assert.notEqual(
    getManilaDayKey(beforeMidnight),
    getManilaDayKey(afterMidnight)
  );
  assert.equal(getManilaDayKey(beforeMidnight), "2026-03-15");
  assert.equal(getManilaDayKey(afterMidnight), "2026-03-16");
});
