import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { ChartOfAccount } from "../src/models/ChartOfAccount.js";
import { JournalEntry } from "../src/models/JournalEntry.js";
import { RecurringExpenseSchedule } from "../src/models/RecurringExpenseSchedule.js";
import { User } from "../src/models/User.js";
import { createAccountingRoutes } from "../src/modules/accounting/accounting.routes.js";

test("admins can create accounts and safely change custom account status", async () => {
  const admin = { _id: new mongoose.Types.ObjectId(), role: "admin", status: "active" };
  const requiredAccount = {
    _id: new mongoose.Types.ObjectId(),
    code: "1010",
    name: "Cash on Hand",
    type: "asset",
    description: "",
    isActive: true,
    dataset: "operational"
  };
  const requiredRevenueAccount = {
    _id: new mongoose.Types.ObjectId(),
    code: "4010",
    name: "Membership Revenue",
    type: "revenue",
    description: "",
    isActive: true,
    dataset: "operational"
  };
  const accounts = [requiredAccount, requiredRevenueAccount];
  const originalFindById = User.findById;
  const originalFind = ChartOfAccount.find;
  const originalFindOne = ChartOfAccount.findOne;
  const originalFindOneAndUpdate = ChartOfAccount.findOneAndUpdate;
  const originalCreate = ChartOfAccount.create;
  const originalJournalExists = JournalEntry.exists;
  const originalScheduleExists = RecurringExpenseSchedule.exists;
  let draftAccountId = null;
  let scheduledAccountId = null;

  User.findById = async (id) => id.toString() === admin._id.toString() ? admin : null;
  ChartOfAccount.find = () => ({
    sort() {
      return { lean: async () => accounts };
    }
  });
  ChartOfAccount.create = async (input) => {
    const account = {
      _id: new mongoose.Types.ObjectId(),
      ...input,
      isActive: true
    };
    accounts.push(account);
    return account;
  };
  ChartOfAccount.findOne = async ({ _id, dataset }) => accounts.find((account) => (
    account._id.toString() === _id.toString() && account.dataset === dataset
  )) || null;
  ChartOfAccount.findOneAndUpdate = async ({ _id, dataset }, update) => {
    const account = accounts.find((item) => item._id.toString() === _id.toString() && item.dataset === dataset);
    if (!account) return null;
    Object.assign(account, update.$set);
    return account;
  };
  JournalEntry.exists = async (filter) => draftAccountId === filter["lines.accountId"].toString()
    && filter.status === "draft";
  RecurringExpenseSchedule.exists = async (filter) => (
    scheduledAccountId !== null
    && filter.isActive === true
    && filter.$or.some((condition) => Object.values(condition).some((value) => (
      value.toString() === scheduledAccountId
    )))
  );

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = { userId: req.get("x-test-user") || null };
    next();
  });
  app.use("/accounting", createAccountingRoutes());
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/accounting`;
    const headers = {
      "Content-Type": "application/json",
      "x-test-user": admin._id.toString()
    };
    const createdResponse = await fetch(`${baseUrl}/accounts`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        code: "5180",
        name: "Water Expense",
        type: "expense",
        description: "Monthly water bill"
      })
    });
    assert.equal(createdResponse.status, 201);
    const createdAccount = (await createdResponse.json()).account;
    assert.equal(createdAccount.dataset, "operational");
    assert.equal(createdAccount.isActive, true);
    assert.equal(createdAccount.canDeactivate, true);

    const listResponse = await fetch(`${baseUrl}/accounts?dataset=operational`, { headers });
    const listedAccounts = (await listResponse.json()).accounts;
    assert.equal(listedAccounts.find((account) => account.code === "1010").canDeactivate, false);
    assert.equal(listedAccounts.find((account) => account.code === "4010").canDeactivate, false);
    assert.equal(listedAccounts.find((account) => account.id === createdAccount.id).canDeactivate, true);

    const deactivateRequired = await fetch(`${baseUrl}/accounts/${requiredAccount._id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(deactivateRequired.status, 409);
    assert.equal((await deactivateRequired.json()).error.code, "ACCOUNT_REQUIRED");
    const deactivateRevenueAccount = await fetch(`${baseUrl}/accounts/${requiredRevenueAccount._id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(deactivateRevenueAccount.status, 409);
    assert.equal((await deactivateRevenueAccount.json()).error.code, "ACCOUNT_REQUIRED");

    scheduledAccountId = createdAccount.id;
    const deactivateScheduled = await fetch(`${baseUrl}/accounts/${createdAccount.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(deactivateScheduled.status, 409);
    assert.equal((await deactivateScheduled.json()).error.code, "ACCOUNT_HAS_ACTIVE_SCHEDULES");

    scheduledAccountId = null;
    draftAccountId = createdAccount.id;
    const deactivateWithDraft = await fetch(`${baseUrl}/accounts/${createdAccount.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(deactivateWithDraft.status, 409);
    assert.equal((await deactivateWithDraft.json()).error.code, "ACCOUNT_HAS_DRAFT_ENTRIES");

    draftAccountId = null;
    const deactivateCustom = await fetch(`${baseUrl}/accounts/${createdAccount.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: false })
    });
    assert.equal(deactivateCustom.status, 200);
    assert.equal((await deactivateCustom.json()).account.isActive, false);

    const reactivateCustom = await fetch(`${baseUrl}/accounts/${createdAccount.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: true })
    });
    assert.equal(reactivateCustom.status, 200);
    assert.equal((await reactivateCustom.json()).account.isActive, true);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    User.findById = originalFindById;
    ChartOfAccount.find = originalFind;
    ChartOfAccount.findOne = originalFindOne;
    ChartOfAccount.findOneAndUpdate = originalFindOneAndUpdate;
    ChartOfAccount.create = originalCreate;
    JournalEntry.exists = originalJournalExists;
    RecurringExpenseSchedule.exists = originalScheduleExists;
  }
});
