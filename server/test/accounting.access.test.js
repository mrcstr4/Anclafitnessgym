import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { User } from "../src/models/User.js";
import { createAccountingRoutes } from "../src/modules/accounting/accounting.routes.js";
import { createAccountingReportRoutes } from "../src/modules/accounting/reports.routes.js";
import { createAnalyticsRoutes } from "../src/modules/analytics/analytics.routes.js";

async function startAccessTestServer() {
  const admin = { _id: new mongoose.Types.ObjectId(), role: "admin", status: "active" };
  const member = { _id: new mongoose.Types.ObjectId(), role: "member", status: "active" };
  const users = new Map([
    [admin._id.toString(), admin],
    [member._id.toString(), member]
  ]);
  const originalFindById = User.findById;
  User.findById = async (id) => users.get(id.toString());

  const app = express();
  app.use((req, res, next) => {
    req.session = { userId: req.get("x-test-user") || null };
    next();
  });
  app.use("/accounting", createAccountingRoutes({ nodeEnv: "production" }));
  app.use("/reports", createAccountingReportRoutes());
  app.use("/analytics", createAnalyticsRoutes({ nodeEnv: "production" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    admin,
    member,
    url: `http://127.0.0.1:${server.address().port}`,
    cleanup: async () => {
      try {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      } finally {
        User.findById = originalFindById;
      }
    }
  };
}

test("accounting and analytics APIs require admins and production blocks demo datasets", async () => {
  const server = await startAccessTestServer();
  try {
    const unauthenticated = await fetch(`${server.url}/analytics/financial?dataset=demo`);
    assert.equal(unauthenticated.status, 401);

    const memberResponse = await fetch(`${server.url}/accounting/accounts`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberResponse.status, 403);
    const memberDeactivateAccount = await fetch(`${server.url}/accounting/accounts/${new mongoose.Types.ObjectId()}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-test-user": server.member._id.toString()
      },
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(memberDeactivateAccount.status, 403);
    const memberPeriods = await fetch(`${server.url}/accounting/periods`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberPeriods.status, 403);
    const memberReports = await fetch(`${server.url}/reports/trial-balance`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberReports.status, 403);
    const memberExpenses = await fetch(`${server.url}/accounting/expenses`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberExpenses.status, 403);
    const memberCreateExpenseCategory = await fetch(`${server.url}/accounting/expenses/categories`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-user": server.member._id.toString()
      },
      body: JSON.stringify({ name: "Restricted category" })
    });
    assert.equal(memberCreateExpenseCategory.status, 403);
    const memberFinanceOverview = await fetch(`${server.url}/accounting/finance/overview`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberFinanceOverview.status, 403);
    const memberCapitalContribution = await fetch(`${server.url}/accounting/finance/capital-contributions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-user": server.member._id.toString()
      },
      body: JSON.stringify({
        entryDate: "2026-12-16",
        description: "Not authorized",
        amountCents: 50000,
        assetAccountId: new mongoose.Types.ObjectId().toString()
      })
    });
    assert.equal(memberCapitalContribution.status, 403);
    const anonymousReversal = await fetch(`${server.url}/accounting/journal-entries/${new mongoose.Types.ObjectId()}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Test" })
    });
    assert.equal(anonymousReversal.status, 401);

    const demoAnalytics = await fetch(`${server.url}/analytics/financial?dataset=demo`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(demoAnalytics.status, 403);
    assert.equal((await demoAnalytics.json()).error.code, "DEMO_DATA_DISABLED");

    const demoAccounts = await fetch(`${server.url}/accounting/accounts?dataset=demo`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(demoAccounts.status, 400);
    assert.match((await demoAccounts.json()).error.message, /disabled in production/i);

    const invalidReportDate = await fetch(`${server.url}/reports/trial-balance?asOf=not-a-date`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(invalidReportDate.status, 400);
    assert.equal((await invalidReportDate.json()).error.code, "INVALID_REPORT_FILTER");
  } finally {
    await server.cleanup();
  }
});
