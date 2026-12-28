import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { ChartOfAccount } from "../src/models/ChartOfAccount.js";
import { JournalEntry } from "../src/models/JournalEntry.js";
import { User } from "../src/models/User.js";
import { createAccountingReportRoutes } from "../src/modules/accounting/reports.routes.js";

test("trial balance report is admin-only, operational-only, and read-only", async () => {
  const admin = { _id: new mongoose.Types.ObjectId(), role: "admin", status: "active" };
  const accountId = new mongoose.Types.ObjectId();
  const account = {
    _id: accountId,
    code: "1010",
    name: "Cash on Hand",
    type: "asset",
    dataset: "operational"
  };
  const capitalAccount = {
    _id: new mongoose.Types.ObjectId(),
    code: "3010",
    name: "Owner Capital",
    type: "equity",
    dataset: "operational"
  };
  const entry = {
    _id: new mongoose.Types.ObjectId(),
    entryDate: new Date("2026-12-16T16:00:00.000Z"),
    memo: "Owner contribution",
    lines: [
      { accountId, description: "Cash received", debitCents: 12500, creditCents: 0 },
      { accountId: capitalAccount._id, description: "Capital", debitCents: 0, creditCents: 12500 }
    ]
  };
  const originalFindById = User.findById;
  const originalFind = ChartOfAccount.find;
  const originalFindOne = ChartOfAccount.findOne;
  const originalAggregate = JournalEntry.aggregate;
  const originalJournalFind = JournalEntry.find;
  let pipeline;
  User.findById = async (id) => id.toString() === admin._id.toString() ? admin : null;
  ChartOfAccount.find = () => ({
    sort() {
      return { lean: async () => [account, capitalAccount] };
    }
  });
  ChartOfAccount.findOne = () => ({ lean: async () => account });
  JournalEntry.aggregate = async (value) => {
    pipeline = value;
    if (value.some((stage) => stage.$group?.lines?.$push)) {
      return [{
        _id: entry._id,
        lines: [
          { code: "1010", type: "asset", debitCents: 12500, creditCents: 0 },
          { code: "3010", type: "equity", debitCents: 0, creditCents: 12500 }
        ]
      }];
    }
    const asOf = value[0].$match.entryDate.$lt;
    if (asOf <= new Date("2026-12-01T16:00:00.000Z")) return [];
    return [
      { _id: accountId, debitCents: 12500, creditCents: 0 },
      { _id: capitalAccount._id, debitCents: 0, creditCents: 12500 }
    ];
  };
  JournalEntry.find = () => ({
    sort() { return this; },
    select() { return this; },
    lean: async () => [entry]
  });

  const app = express();
  app.use((req, res, next) => {
    req.session = { userId: req.get("x-test-user") || null };
    next();
  });
  app.use("/reports", createAccountingReportRoutes());
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/reports`;
    const url = `${baseUrl}/trial-balance`;
    const unauthorized = await fetch(`${url}?asOf=2026-12-17`);
    assert.equal(unauthorized.status, 401);

    const response = await fetch(`${url}?asOf=2026-12-17`, {
      headers: { "x-test-user": admin._id.toString() }
    });
    assert.equal(response.status, 200);
    const { report } = await response.json();
    assert.equal(report.asOf, "2026-12-17");
    assert.equal(report.accounts[0].debitCents, 12500);
    assert.equal(report.totals.debitCents, report.totals.creditCents);
    assert.equal(pipeline[0].$match.dataset, "operational");
    assert.equal(pipeline[0].$match.status, "posted");
    assert.equal(pipeline[0].$match.entryDate.$lt.toISOString(), "2026-12-17T16:00:00.000Z");
    assert.equal(response.headers.get("cache-control"), "private, no-store");

    const demoResponse = await fetch(`${url}?asOf=2026-12-17&dataset=demo`, {
      headers: { "x-test-user": admin._id.toString() }
    });
    assert.equal(demoResponse.status, 400);
    assert.equal((await demoResponse.json()).error.code, "INVALID_REPORT_FILTER");

    const writeResponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-user": admin._id.toString()
      },
      body: JSON.stringify({ asOf: "2026-12-01" })
    });
    assert.equal(writeResponse.status, 404);

    const reports = [
      [`${baseUrl}/general-ledger?accountId=${accountId}&from=2026-12-01&to=2026-12-17`, "lines"],
      [`${baseUrl}/income-statement?from=2026-12-01&to=2026-12-17`, "revenueAccounts"],
      [`${baseUrl}/balance-sheet?asOf=2026-12-17`, "assets"],
      [`${baseUrl}/cash-flow?from=2026-12-01&to=2026-12-17`, "operating"]
    ];
    for (const [reportUrl, expectedField] of reports) {
      const reportResponse = await fetch(reportUrl, {
        headers: { "x-test-user": admin._id.toString() }
      });
      assert.equal(reportResponse.status, 200);
      const reportPayload = await reportResponse.json();
      assert.ok(reportPayload.report[expectedField]);
    }
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    User.findById = originalFindById;
    ChartOfAccount.find = originalFind;
    ChartOfAccount.findOne = originalFindOne;
    JournalEntry.aggregate = originalAggregate;
    JournalEntry.find = originalJournalFind;
  }
});
