import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDemoJournalEntries,
  DEMO_ACCOUNT_DEFINITIONS
} from "../src/modules/accounting/demoAccountingData.js";

test("demo accounting examples are balanced, tagged, and span six Manila months", () => {
  const accountIds = Object.fromEntries(
    DEMO_ACCOUNT_DEFINITIONS.map(({ code }) => [code, `account-${code}`])
  );
  const entries = buildDemoJournalEntries(accountIds, new Date("2026-12-16T06:00:00.000Z"));
  const months = new Set(entries.map((entry) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit"
  }).format(entry.entryDate)));

  assert.equal(months.size, 6);
  assert.equal(entries.length, 22);
  assert.ok(entries.every((entry) => entry.dataset === "demo" && entry.status === "posted"));
  for (const entry of entries) {
    const debits = entry.lines.reduce((sum, line) => sum + line.debitCents, 0);
    const credits = entry.lines.reduce((sum, line) => sum + line.creditCents, 0);
    assert.equal(debits, credits, entry.sourceKey);
  }

  const capital = entries.find((entry) => entry.sourceKey.endsWith("capital-contribution"));
  assert.equal(capital.lines[1].accountId, accountIds["3010"]);
  assert.equal(capital.lines[1].creditCents, 20_000_000);
});
