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

test("inactive membership scans are logged without creating attendance", async () => {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    status: "active"
  };
  const member = {
    _id: new mongoose.Types.ObjectId(),
    role: "member",
    status: "active",
    fullName: "Test Member",
    email: "member@example.test"
  };
  const users = new Map([
    [admin._id.toString(), admin],
    [member._id.toString(), member]
  ]);
  const attempts = [];
  const attendance = [];
  const originalMethods = {
    findById: User.findById,
    findOne: User.findOne,
    subscriptionFindOne: Subscription.findOne,
    attemptCreate: AttendanceAttempt.create,
    attendanceCreate: Attendance.create
  };
  const secret = "attendance-test-secret";
  const servers = [];

  try {
    User.findById = async (id) => users.get(id.toString());
    User.findOne = () => ({ select: async () => member });
    Subscription.findOne = () => ({ sort: async () => null });
    AttendanceAttempt.create = async (attempt) => {
      attempts.push(attempt);
      return { _id: new mongoose.Types.ObjectId() };
    };
    Attendance.create = async (record) => {
      attendance.push(record);
      return { _id: new mongoose.Types.ObjectId() };
    };

    const adminRoutes = createAttendanceRoutes(secret);
    const adminServer = await startTestServer(adminRoutes.adminRouter, admin._id.toString());
    servers.push(adminServer.server);
    const memberQr = createAttendanceQrToken({
      purpose: "member",
      memberId: member._id.toString(),
      secret
    });
    const adminResponse = await fetch(`${adminServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: memberQr.token })
    });
    const adminResult = await adminResponse.json();

    assert.equal(adminResponse.status, 200);
    assert.equal(adminResult.checkedIn, false);
    assert.match(adminResult.message, /does not have an active subscription.*no check-in was recorded/i);
    assert.equal(attempts[0].source, "admin_scan");
    assert.equal(attempts[0].reason, "no_active_membership");
    assert.equal(attendance.length, 0);

    const memberRoutes = createAttendanceRoutes(secret);
    const memberServer = await startTestServer(memberRoutes.memberRouter, member._id.toString());
    servers.push(memberServer.server);
    const gymQr = createAttendanceQrToken({ purpose: "gym", secret });
    const memberResponse = await fetch(`${memberServer.url}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: gymQr.token })
    });
    const memberResult = await memberResponse.json();

    assert.equal(memberResponse.status, 403);
    assert.equal(memberResult.error.code, "ACTIVE_MEMBERSHIP_REQUIRED");
    assert.match(memberResult.error.message, /no check-in was recorded/i);
    assert.equal(attempts[1].source, "member_scan");
    assert.equal(attempts[1].reason, "no_active_membership");
    assert.equal(attendance.length, 0);
  } finally {
    await Promise.all(servers.map(stopTestServer));
    User.findById = originalMethods.findById;
    User.findOne = originalMethods.findOne;
    Subscription.findOne = originalMethods.subscriptionFindOne;
    AttendanceAttempt.create = originalMethods.attemptCreate;
    Attendance.create = originalMethods.attendanceCreate;
  }
});
