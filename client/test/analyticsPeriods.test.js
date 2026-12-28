import test from "node:test";
import assert from "node:assert/strict";
import {
  getPresetDateRange,
  getPreviousPeriodRange,
  manilaDateKey
} from "../src/features/analytics/analyticsPeriods.js";

test("analytics presets use Manila calendar dates and handle year boundaries", () => {
  const now = new Date("2026-12-16T16:30:00.000Z");
  assert.equal(manilaDateKey(now), "2026-12-17");
  assert.deepEqual(getPresetDateRange("month-to-date", "2026-12-17"), {
    from: "2026-12-01",
    to: "2026-12-17"
  });
  assert.deepEqual(getPresetDateRange("previous-month", "2026-01-03"), {
    from: "2025-12-01",
    to: "2025-12-31"
  });
  assert.deepEqual(getPresetDateRange("previous-month", "2024-03-10"), {
    from: "2024-02-01",
    to: "2024-02-29"
  });
  assert.deepEqual(getPresetDateRange("last-90-days", "2026-01-03"), {
    from: "2025-10-06",
    to: "2026-01-03"
  });
  assert.deepEqual(getPresetDateRange("last-6-months", "2026-12-17"), {
    from: "2026-07-01",
    to: "2026-12-17"
  });
  assert.deepEqual(getPresetDateRange("year-to-date", "2026-12-17"), {
    from: "2026-01-01",
    to: "2026-12-17"
  });
});

test("previous period has the same inclusive day count and ends before the selected range", () => {
  const current = { from: "2026-12-10", to: "2026-12-17" };
  const previous = getPreviousPeriodRange(current);
  assert.deepEqual(previous, { from: "2026-12-02", to: "2026-12-09" });
  const currentDays = (Date.parse(`${current.to}T00:00:00Z`) - Date.parse(`${current.from}T00:00:00Z`)) / 86400000 + 1;
  const previousDays = (Date.parse(`${previous.to}T00:00:00Z`) - Date.parse(`${previous.from}T00:00:00Z`)) / 86400000 + 1;
  assert.equal(previousDays, currentDays);
  assert.deepEqual(getPreviousPeriodRange({ from: "2024-03-01", to: "2024-03-01" }), {
    from: "2024-02-29",
    to: "2024-02-29"
  });
});

test("analytics period helpers reject invalid dates and unknown presets", () => {
  assert.throws(() => getPresetDateRange("unknown", "2026-12-17"), RangeError);
  assert.throws(() => getPresetDateRange("month-to-date", "2026-02-30"), RangeError);
  assert.throws(() => getPreviousPeriodRange({ from: "2026-12-18", to: "2026-12-17" }), RangeError);
  assert.throws(() => getPreviousPeriodRange({ from: "", to: "2026-12-17" }), RangeError);
});
