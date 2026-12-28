import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { Attendance } from "../src/models/Attendance.js";
import { AttendanceAttempt } from "../src/models/AttendanceAttempt.js";
import { Subscription } from "../src/models/Subscription.js";
import { User } from "../src/models/User.js";
import { createAttendanceRoutes } from "../src/modules/attendance/attendance.routes.js";
import { createAttendanceQrToken } from "../src/modules/attendance/attendanceQrToken.js";

async function startTestServer(router, userId) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = { userId };
    next();
  });
  app.use(router);

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}`
  };
}

async function stopTestServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

function stubActiveSubscription(subscription) {
  Subscription.findOne = () => ({ sort: async () => subscription });
}

function stubUsers(users) {
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  User.findById = async (id) => userMap.get(id.toString());
  User.findOne = (filter) => ({
    select: async () => userMap.get(filter._id.toString()) || null
  });
}

test("duplicate check-ins are blocked on both scan paths and logged", async () => {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    status: "active",
    fullName: "Test Admin",
    email: "admin@example.test"
  };
  const member = {
    _id: new mongoose.Types.ObjectId(),
    role: "member",
    status: "active",
    fullName: "Test Member",
    email: "member@example.test"
  };
  const subscription = {
    _id: new mongoose.Types.ObjectId(),
    planSnapshot: { name: "Monthly" },
    expiresAt: new Date("2026-04-01T00:00:00.000Z")
  };
  const attempts = [];
  const attendance = [];
  const originalMethods = {
    findById: User.findById,
    findOne: User.findOne,
    subscriptionFindOne: Subscription.findOne,
    attemptCreate: AttendanceAttempt.create,
    attendanceCreate: Attendance.create,
    attendanceFindOne: Attendance.findOne
  };
  const secret = "attendance-test-secret";
  const servers = [];

  try {
    stubUsers([admin, member]);
    stubActiveSubscription(subscription);
    AttendanceAttempt.create = async (attempt) => {
      attempts.push(attempt);
      return { _id: new mongoose.Types.ObjectId() };
    };
    Attendance.create = async (record) => {
      const created = { _id: new mongoose.Types.ObjectId(), ...record };
      attendance.push(created);
      return created;
    };
    Attendance.findOne = () => ({
      sort: () => ({
        populate: async () => (attendance.length
          ? {
            _id: attendance[0]._id,
            checkedInAt: attendance[0].checkedInAt,
            source: attendance[0].source,
            subscriptionId: subscription
          }
          : null)
      })
    });

    const memberRoutes = createAttendanceRoutes(secret);
    const memberServer = await startTestServer(memberRoutes.memberRouter, member._id.toString());
    servers.push(memberServer.server);
    const gymQr = createAttendanceQrToken({ purpose: "gym", secret });

    const firstResponse = await fetch(`${memberServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: gymQr.token })
    });
    assert.equal(firstResponse.status, 201);
    const firstResult = await firstResponse.json();
    assert.equal(firstResult.checkedIn, true);
    assert.equal(attendance.length, 1);

    const duplicateResponse = await fetch(`${memberServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: gymQr.token })
    });
    assert.equal(duplicateResponse.status, 200);
    const duplicateResult = await duplicateResponse.json();
    assert.equal(duplicateResult.checkedIn, false);
    assert.match(duplicateResult.message, /already checked in today/i);
    assert.equal(duplicateResult.existingAttendance.id, attendance[0]._id.toString());
    assert.equal(attendance.length, 1);
    assert.equal(attempts[0].source, "member_scan");
    assert.equal(attempts[0].reason, "duplicate_check_in");

    const adminRoutes = createAttendanceRoutes(secret);
    const adminServer = await startTestServer(adminRoutes.adminRouter, admin._id.toString());
    servers.push(adminServer.server);
    const memberQr = createAttendanceQrToken({
      purpose: "member",
      memberId: member._id.toString(),
      secret
    });

    const adminScanResponse = await fetch(`${adminServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: memberQr.token })
    });
    assert.equal(adminScanResponse.status, 200);
    const adminScanResult = await adminScanResponse.json();
    assert.equal(adminScanResult.checkedIn, false);
    assert.equal(adminScanResult.requiresConfirmation, true);
    assert.equal(adminScanResult.alreadyCheckedInToday, true);
    assert.equal(attendance.length, 1);

    const confirmResponse = await fetch(`${adminServer.url}/check-in/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member._id.toString() })
    });
    assert.equal(confirmResponse.status, 200);
    const confirmResult = await confirmResponse.json();
    assert.equal(confirmResult.checkedIn, false);
    assert.match(confirmResult.message, /already checked in today/i);
    assert.equal(attempts[1].source, "admin_scan");
    assert.equal(attempts[1].reason, "duplicate_check_in");
    assert.equal(attendance.length, 1);
  } finally {
    await Promise.all(servers.map(stopTestServer));
    User.findById = originalMethods.findById;
    User.findOne = originalMethods.findOne;
    Subscription.findOne = originalMethods.subscriptionFindOne;
    AttendanceAttempt.create = originalMethods.attemptCreate;
    Attendance.create = originalMethods.attendanceCreate;
    Attendance.findOne = originalMethods.attendanceFindOne;
  }
});

test("admin scan previews the member and confirm records the entry", async () => {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    status: "active",
    fullName: "Test Admin",
    email: "admin@example.test"
  };
  const member = {
    _id: new mongoose.Types.ObjectId(),
    role: "member",
    status: "active",
    fullName: "Test Member",
    email: "member@example.test"
  };
  const subscription = {
    _id: new mongoose.Types.ObjectId(),
    planSnapshot: { name: "Monthly" },
    expiresAt: new Date("2026-04-01T00:00:00.000Z")
  };
  const attempts = [];
  const attendance = [];
  const originalMethods = {
    findById: User.findById,
    findOne: User.findOne,
    subscriptionFindOne: Subscription.findOne,
    attemptCreate: AttendanceAttempt.create,
    attendanceCreate: Attendance.create,
    attendanceFindOne: Attendance.findOne
  };
  const secret = "attendance-test-secret";
  const servers = [];

  try {
    stubUsers([admin, member]);
    stubActiveSubscription(subscription);
    AttendanceAttempt.create = async (attempt) => {
      attempts.push(attempt);
      return { _id: new mongoose.Types.ObjectId() };
    };
    Attendance.create = async (record) => {
      const created = { _id: new mongoose.Types.ObjectId(), ...record };
      attendance.push(created);
      return created;
    };
    Attendance.findOne = () => ({
      sort: () => ({
        populate: async () => (attendance.length
          ? {
            _id: attendance[0]._id,
            checkedInAt: attendance[0].checkedInAt,
            source: attendance[0].source,
            subscriptionId: subscription
          }
          : null)
      })
    });

    const adminRoutes = createAttendanceRoutes(secret);
    const adminServer = await startTestServer(adminRoutes.adminRouter, admin._id.toString());
    servers.push(adminServer.server);
    const memberQr = createAttendanceQrToken({
      purpose: "member",
      memberId: member._id.toString(),
      secret
    });

    const scanResponse = await fetch(`${adminServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: memberQr.token })
    });
    assert.equal(scanResponse.status, 200);
    const preview = await scanResponse.json();
    assert.equal(preview.checkedIn, false);
    assert.equal(preview.requiresConfirmation, true);
    assert.equal(preview.alreadyCheckedInToday, false);
    assert.equal(preview.member.fullName, "Test Member");
    assert.equal(preview.membership.planName, "Monthly");
    assert.equal(attendance.length, 0);

    const confirmResponse = await fetch(`${adminServer.url}/check-in/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member._id.toString() })
    });
    assert.equal(confirmResponse.status, 201);
    const confirmed = await confirmResponse.json();
    assert.equal(confirmed.checkedIn, true);
    assert.equal(confirmed.member.fullName, "Test Member");
    assert.equal(attendance.length, 1);
    assert.equal(attendance[0].source, "admin_scan");
    assert.equal(attendance[0].scannedBy.toString(), admin._id.toString());
    assert.equal(attempts.length, 0);
  } finally {
    await Promise.all(servers.map(stopTestServer));
    User.findById = originalMethods.findById;
    User.findOne = originalMethods.findOne;
    Subscription.findOne = originalMethods.subscriptionFindOne;
    AttendanceAttempt.create = originalMethods.attemptCreate;
    Attendance.create = originalMethods.attendanceCreate;
    Attendance.findOne = originalMethods.attendanceFindOne;
  }
});

test("confirm rejects invalid member ids and unknown members", async () => {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    status: "active",
    fullName: "Test Admin",
    email: "admin@example.test"
  };
  const originalMethods = {
    findById: User.findById,
    findOne: User.findOne
  };
  const secret = "attendance-test-secret";
  const servers = [];

  try {
    stubUsers([admin]);
    const adminRoutes = createAttendanceRoutes(secret);
    const adminServer = await startTestServer(adminRoutes.adminRouter, admin._id.toString());
    servers.push(adminServer.server);

    const missingBody = await fetch(`${adminServer.url}/check-in/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(missingBody.status, 400);
    assert.equal((await missingBody.json()).error.code, "INVALID_CONFIRM_REQUEST");

    const invalidId = await fetch(`${adminServer.url}/check-in/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: "not-an-object-id" })
    });
    assert.equal(invalidId.status, 400);
    assert.equal((await invalidId.json()).error.code, "INVALID_CONFIRM_REQUEST");

    const unknownMember = await fetch(`${adminServer.url}/check-in/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: new mongoose.Types.ObjectId().toString() })
    });
    assert.equal(unknownMember.status, 404);
    assert.equal((await unknownMember.json()).error.code, "MEMBER_NOT_FOUND");
  } finally {
    await Promise.all(servers.map(stopTestServer));
    User.findById = originalMethods.findById;
    User.findOne = originalMethods.findOne;
  }
});
