import test from "node:test";
import assert from "node:assert/strict";
import {
  AttendanceTokenError,
  createAttendanceQrToken,
  verifyAttendanceQrToken
} from "../src/modules/attendance/attendanceQrToken.js";

const secret = "attendance-secret-for-tests-that-is-long-enough";

test("attendance QR tokens are signed and scoped to their scan flow", () => {
  const qr = createAttendanceQrToken({
    purpose: "member",
    memberId: "507f1f77bcf86cd799439011",
    secret,
    now: 1_000_000
  });
  const payload = verifyAttendanceQrToken(qr.token, {
    purpose: "member",
    secret,
    now: 1_000_001
  });

  assert.equal(payload.memberId, "507f1f77bcf86cd799439011");
  assert.equal(payload.purpose, "member");
  assert.equal(Date.parse(qr.expiresAt), 1_600_000);
  assert.throws(
    () => verifyAttendanceQrToken(qr.token, { purpose: "gym", secret, now: 1_000_001 }),
    AttendanceTokenError
  );
});

test("attendance QR tokens reject tampering and expired codes", () => {
  const qr = createAttendanceQrToken({ purpose: "gym", secret, now: 1_000_000 });
  const [payload, signature] = qr.token.split(".");
  const changedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;

  assert.throws(
    () => verifyAttendanceQrToken(`${payload}.${changedSignature}`, { purpose: "gym", secret, now: 1_000_001 }),
    (error) => error instanceof AttendanceTokenError && error.code === "INVALID_QR_TOKEN"
  );
  assert.throws(
    () => verifyAttendanceQrToken(qr.token, { purpose: "gym", secret, now: 1_600_000 }),
    (error) => error instanceof AttendanceTokenError && error.code === "EXPIRED_QR_TOKEN"
  );
});
