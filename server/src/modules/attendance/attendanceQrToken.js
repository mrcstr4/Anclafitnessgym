import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const ATTENDANCE_QR_TTL_MS = 10 * 60 * 1000;
const TOKEN_DOMAIN = "ANCLA_ATTENDANCE_QR:v1:";

export class AttendanceTokenError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function sign(payload, secret) {
  return createHmac("sha256", secret)
    .update(TOKEN_DOMAIN)
    .update(payload)
    .digest("base64url");
}

export function createAttendanceQrToken({ purpose, memberId, secret, now = Date.now() }) {
  const payload = Buffer.from(JSON.stringify({
    v: 1,
    purpose,
    memberId: memberId || null,
    exp: Math.floor((now + ATTENDANCE_QR_TTL_MS) / 1000),
    nonce: randomBytes(12).toString("base64url")
  })).toString("base64url");

  return {
    token: `${payload}.${sign(payload, secret)}`,
    expiresAt: new Date(Math.floor((now + ATTENDANCE_QR_TTL_MS) / 1000) * 1000).toISOString()
  };
}

export function verifyAttendanceQrToken(token, { purpose, secret, now = Date.now() }) {
  if (typeof token !== "string" || token.length > 1024) {
    throw new AttendanceTokenError("INVALID_QR_TOKEN", "The QR code is invalid or unreadable.");
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new AttendanceTokenError("INVALID_QR_TOKEN", "The QR code is invalid or unreadable.");
  }

  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = Buffer.from(sign(encodedPayload, secret), "base64url");
  const actualSignature = Buffer.from(providedSignature, "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    throw new AttendanceTokenError("INVALID_QR_TOKEN", "The QR code is invalid or unreadable.");
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    throw new AttendanceTokenError("INVALID_QR_TOKEN", "The QR code is invalid or unreadable.");
  }
  if (
    payload.v !== 1 ||
    payload.purpose !== purpose ||
    !Number.isSafeInteger(payload.exp) ||
    (purpose === "member" && typeof payload.memberId !== "string") ||
    (purpose === "gym" && payload.memberId !== null)
  ) {
    throw new AttendanceTokenError("INVALID_QR_TOKEN", "This QR code is not valid for this scan.");
  }
  if (payload.exp * 1000 <= now) {
    throw new AttendanceTokenError("EXPIRED_QR_TOKEN", "This QR code has expired. Generate or scan the current code.");
  }

  return payload;
}
