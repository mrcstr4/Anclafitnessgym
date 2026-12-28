import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { Attendance } from "../../models/Attendance.js";
import { AttendanceAttempt } from "../../models/AttendanceAttempt.js";
import { Subscription } from "../../models/Subscription.js";
import { User } from "../../models/User.js";
import { requireAdmin, requireAuth, requireMember } from "../auth/auth.middleware.js";
import { getManilaDayKey, getManilaDayStart } from "./attendanceDay.js";
import {
  ATTENDANCE_QR_TTL_MS,
  AttendanceTokenError,
  createAttendanceQrToken,
  verifyAttendanceQrToken
} from "./attendanceQrToken.js";

const checkInRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many check-in attempts. Please try again later." } }
});

function getActiveSubscription(memberId, now) {
  return Subscription.findOne({
    memberId,
    status: "active",
    startsAt: { $lte: now },
    expiresAt: { $gt: now }
  }).sort({ expiresAt: -1 });
}

function findCheckedInToday(memberId, now) {
  return Attendance.findOne({
    memberId,
    checkedInAt: { $gte: getManilaDayStart(now) }
  })
    .sort({ checkedInAt: -1 })
    .populate("subscriptionId", "planSnapshot expiresAt");
}

function createAttendanceRecord(memberId, subscriptionId, source, now, scannedBy = null) {
  return Attendance.create({
    memberId,
    subscriptionId,
    source,
    scannedBy,
    checkedInAt: now,
    manilaDayKey: getManilaDayKey(now)
  });
}

function validateQrBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  if (Object.keys(body).some((key) => key !== "token")) {
    return null;
  }
  if (typeof body.token !== "string" || !body.token.trim() || body.token.length > 1024) {
    return null;
  }
  return body.token.trim();
}

function tokenErrorResponse(error, res) {
  if (!(error instanceof AttendanceTokenError)) return false;
  const status = error.code === "EXPIRED_QR_TOKEN" ? 410 : 400;
  res.status(status).json({ error: { code: error.code, message: error.message } });
  return true;
}

function membershipRequired(res) {
  return res.status(403).json({
    error: {
      code: "ACTIVE_MEMBERSHIP_REQUIRED",
      message: "You do not have an active membership. No check-in was recorded."
    }
  });
}

function checkInResponse(attendance, member, subscription) {
  return {
    checkedIn: true,
    attendance: {
      id: attendance._id.toString(),
      checkedInAt: attendance.checkedInAt,
      source: attendance.source
    },
    member: {
      id: member._id.toString(),
      fullName: member.fullName,
      email: member.email
    },
    membership: {
      status: "active",
      planName: subscription.planSnapshot.name,
      expiresAt: subscription.expiresAt
    }
  };
}

function deniedAttemptResponse(attempt, member) {
  return {
    checkedIn: false,
    attemptId: attempt._id.toString(),
    message: `${member.fullName} does not have an active subscription. No check-in was recorded.`,
    member: {
      id: member._id.toString(),
      fullName: member.fullName,
      email: member.email
    },
    membership: { status: "inactive" }
  };
}

function duplicateAttemptResponse(attempt, member, existingAttendance) {
  return {
    checkedIn: false,
    attemptId: attempt._id.toString(),
    message: `${member.fullName} already checked in today. No new check-in was recorded.`,
    member: {
      id: member._id.toString(),
      fullName: member.fullName,
      email: member.email
    },
    membership: {
      status: "active",
      planName: existingAttendance?.subscriptionId?.planSnapshot?.name || null,
      expiresAt: existingAttendance?.subscriptionId?.expiresAt || null
    },
    existingAttendance: existingAttendance
      ? {
        id: existingAttendance._id.toString(),
        checkedInAt: existingAttendance.checkedInAt,
        source: existingAttendance.source
      }
      : null
  };
}

function previewResponse(member, subscription, existingAttendance) {
  return {
    checkedIn: false,
    requiresConfirmation: true,
    member: {
      id: member._id.toString(),
      fullName: member.fullName,
      email: member.email
    },
    membership: {
      status: "active",
      planName: subscription.planSnapshot.name,
      expiresAt: subscription.expiresAt
    },
    alreadyCheckedInToday: Boolean(existingAttendance),
    existingAttendance: existingAttendance
      ? {
        id: existingAttendance._id.toString(),
        checkedInAt: existingAttendance.checkedInAt,
        source: existingAttendance.source
      }
      : null
  };
}

function historyResponse(attendance) {
  return {
    id: attendance._id.toString(),
    checkedInAt: attendance.checkedInAt,
    source: attendance.source,
    member: attendance.memberId
      ? {
        id: attendance.memberId._id.toString(),
        fullName: attendance.memberId.fullName,
        email: attendance.memberId.email
      }
      : null,
    membership: attendance.subscriptionId
      ? {
        planName: attendance.subscriptionId.planSnapshot.name,
        expiresAt: attendance.subscriptionId.expiresAt
      }
      : null
  };
}

export function createAttendanceRoutes(secret) {
  const memberRouter = Router();
  const adminRouter = Router();

  memberRouter.use(requireAuth, requireMember);
  memberRouter.get("/mine", async (req, res, next) => {
    try {
      const attendance = await Attendance.find({ memberId: req.user._id })
        .sort({ checkedInAt: -1 })
        .limit(50)
        .populate("subscriptionId", "planSnapshot")
        .lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({
        attendance: attendance.map((record) => ({
          id: record._id.toString(),
          checkedInAt: record.checkedInAt,
          source: record.source,
          planName: record.subscriptionId?.planSnapshot?.name || "Membership"
        }))
      });
    } catch (error) {
      return next(error);
    }
  });

  memberRouter.get("/member-qr", async (req, res, next) => {
    try {
      const now = new Date();
      const subscription = await getActiveSubscription(req.user._id, now);
      const qr = createAttendanceQrToken({
        purpose: "member",
        memberId: req.user._id.toString(),
        secret
      });
      res.set("Cache-Control", "no-store");
      return res.json({
        ...qr,
        expiresInMs: ATTENDANCE_QR_TTL_MS,
        membershipStatus: subscription ? "active" : "inactive",
        membership: subscription
          ? { planName: subscription.planSnapshot.name, expiresAt: subscription.expiresAt }
          : null
      });
    } catch (error) {
      return next(error);
    }
  });

  memberRouter.post("/check-in", checkInRateLimit, async (req, res, next) => {
    try {
      const token = validateQrBody(req.body);
      if (!token) {
        return res.status(400).json({ error: { code: "INVALID_QR_REQUEST", message: "Provide a valid gym QR code." } });
      }
      const payload = verifyAttendanceQrToken(token, { purpose: "gym", secret });
      const now = new Date();
      const subscription = await getActiveSubscription(req.user._id, now);
      if (!subscription) {
        await AttendanceAttempt.create({
          memberId: req.user._id,
          source: "member_scan",
          reason: "no_active_membership",
          attemptedAt: now
        });
        return membershipRequired(res);
      }

      const existingAttendance = await findCheckedInToday(req.user._id, now);
      if (existingAttendance) {
        const attempt = await AttendanceAttempt.create({
          memberId: req.user._id,
          source: "member_scan",
          reason: "duplicate_check_in",
          attemptedAt: now
        });
        return res.json(duplicateAttemptResponse(attempt, req.user, existingAttendance));
      }

      const attendance = await createAttendanceRecord(req.user._id, subscription._id, "member_scan", now);
      return res.status(201).json(checkInResponse(attendance, req.user, subscription));
    } catch (error) {
      if (tokenErrorResponse(error, res)) return;
      return next(error);
    }
  });

  adminRouter.use(requireAuth, requireAdmin);
  adminRouter.get("/gym-qr", (req, res) => {
    const qr = createAttendanceQrToken({ purpose: "gym", secret });
    res.set("Cache-Control", "no-store");
    return res.json({ ...qr, expiresInMs: ATTENDANCE_QR_TTL_MS });
  });

  adminRouter.post("/check-in", checkInRateLimit, async (req, res, next) => {
    try {
      const token = validateQrBody(req.body);
      if (!token) {
        return res.status(400).json({ error: { code: "INVALID_QR_REQUEST", message: "Provide a valid member QR code." } });
      }
      const payload = verifyAttendanceQrToken(token, { purpose: "member", secret });
      if (!mongoose.isValidObjectId(payload.memberId)) {
        return res.status(400).json({ error: { code: "INVALID_QR_TOKEN", message: "The QR code is invalid or unreadable." } });
      }

      const member = await User.findOne({
        _id: payload.memberId,
        role: "member",
        status: "active"
      }).select("fullName email");
      if (!member) {
        return res.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "The member account is unavailable." } });
      }

      const now = new Date();
      const subscription = await getActiveSubscription(member._id, now);
      if (!subscription) {
        const attempt = await AttendanceAttempt.create({
          memberId: member._id,
          source: "admin_scan",
          scannedBy: req.user._id,
          reason: "no_active_membership",
          attemptedAt: now
        });
        return res.json(deniedAttemptResponse(attempt, member));
      }

      const existingAttendance = await findCheckedInToday(member._id, now);
      return res.json(previewResponse(member, subscription, existingAttendance));
    } catch (error) {
      if (tokenErrorResponse(error, res)) return;
      return next(error);
    }
  });

    adminRouter.post("/check-in/confirm", checkInRateLimit, async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ error: { code: "INVALID_CONFIRM_REQUEST", message: "Provide the member ID to confirm." } });
      }
      if (Object.keys(body).some((key) => key !== "memberId")) {
        return res.status(400).json({ error: { code: "INVALID_CONFIRM_REQUEST", message: "Provide only the member ID to confirm." } });
      }
      const memberId = body.memberId;
      if (typeof memberId !== "string" || !mongoose.isValidObjectId(memberId)) {
        return res.status(400).json({ error: { code: "INVALID_CONFIRM_REQUEST", message: "Provide a valid member ID to confirm." } });
      }

      const member = await User.findOne({
        _id: memberId,
        role: "member",
        status: "active"
      }).select("fullName email");
      if (!member) {
        return res.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "The member account is unavailable." } });
      }

      const now = new Date();
      const subscription = await getActiveSubscription(member._id, now);
      if (!subscription) {
        const attempt = await AttendanceAttempt.create({
          memberId: member._id,
          source: "admin_scan",
          scannedBy: req.user._id,
          reason: "no_active_membership",
          attemptedAt: now
        });
        return res.json(deniedAttemptResponse(attempt, member));
      }

      const existingAttendance = await findCheckedInToday(member._id, now);
      if (existingAttendance) {
        const attempt = await AttendanceAttempt.create({
          memberId: member._id,
          source: "admin_scan",
          scannedBy: req.user._id,
          reason: "duplicate_check_in",
          attemptedAt: now
        });
        return res.json(duplicateAttemptResponse(attempt, member, existingAttendance));
      }

      const attendance = await createAttendanceRecord(member._id, subscription._id, "admin_scan", now, req.user._id);
      return res.status(201).json(checkInResponse(attendance, member, subscription));
    } catch (error) {
      return next(error);
    }
  });

  adminRouter.get("/", async (req, res, next) => {
    try {
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return res.status(400).json({ error: { code: "INVALID_LIMIT", message: "Limit must be between 1 and 100." } });
      }
      const attendance = await Attendance.find()
        .sort({ checkedInAt: -1 })
        .limit(limit)
        .populate("memberId", "fullName email")
        .populate("subscriptionId", "planSnapshot expiresAt")
        .lean();
      return res.json({ attendance: attendance.map(historyResponse) });
    } catch (error) {
      return next(error);
    }
  });

  adminRouter.get("/attempts", async (req, res, next) => {
    try {
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return res.status(400).json({ error: { code: "INVALID_LIMIT", message: "Limit must be between 1 and 100." } });
      }
      const attempts = await AttendanceAttempt.find()
        .sort({ attemptedAt: -1 })
        .limit(limit)
        .populate("memberId", "fullName email")
        .populate("scannedBy", "fullName")
        .lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({
        attempts: attempts.map((attempt) => ({
          id: attempt._id.toString(),
          attemptedAt: attempt.attemptedAt,
          source: attempt.source,
          reason: attempt.reason,
          member: attempt.memberId
            ? {
              id: attempt.memberId._id.toString(),
              fullName: attempt.memberId.fullName,
              email: attempt.memberId.email
            }
            : null,
          scannedBy: attempt.scannedBy?.fullName || null
        }))
      });
    } catch (error) {
      return next(error);
    }
  });

  return { memberRouter, adminRouter };
}
