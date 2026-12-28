import { Router } from "express";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { MemberInvitation } from "../../models/MemberInvitation.js";
import { User } from "../../models/User.js";
import { isEmailAccessBlocked, requireAdmin, requireAuth } from "./auth.middleware.js";
import {
  InputValidationError,
  validateInvitationAcceptanceInput,
  validateLoginInput,
  validatePasswordChangeInput,
  validateProfileUpdateInput
} from "./auth.validation.js";

const router = Router();
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." } }
});

function publicUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role
  };
}

function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = user.id;
      req.session.authVersion = user.authVersion ?? 0;
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

class InvalidInvitationError extends Error {}

router.post("/invitations/accept", authRateLimit, async (req, res, next) => {
  try {
    const { token, password } = validateInvitationAcceptanceInput(req.body);
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const passwordHash = await bcrypt.hash(password, 12);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const invitation = await MemberInvitation.findOne({
          tokenHash,
          expiresAt: { $gt: new Date() }
        }).session(session);
        if (!invitation) throw new InvalidInvitationError();

        await User.create([{
          fullName: invitation.fullName,
          email: invitation.email,
          passwordHash,
          role: "member",
          emailVerifiedAt: new Date(),
          emailVerificationRequired: false,
          emailVerificationExpiresAt: null
        }], { session });
        await MemberInvitation.deleteOne({ _id: invitation._id, tokenHash }, { session });
      });
    } finally {
      await session.endSession();
    }

    return res.status(201).json({ message: "Account created. You can now sign in." });
  } catch (error) {
    if (error instanceof InvalidInvitationError) {
      return res.status(400).json({
        error: {
          code: "INVALID_INVITATION",
          message: "This invitation link is invalid or expired. Ask the administrator to send a new one."
        }
      });
    }
    if (error instanceof InputValidationError) {
      return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
    }
    if (error.code === 11000) {
      return res.status(409).json({
        error: { code: "EMAIL_IN_USE", message: "An account with this email already exists. Contact the gym administrator." }
      });
    }
    return next(error);
  }
});

router.post("/login", authRateLimit, async (req, res, next) => {
  try {
    const { email, password } = validateLoginInput(req.body);
    const user = await User.findOne({ email }).select("+passwordHash");
    const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;

    if (!user || !passwordMatches || user.status !== "active") {
      return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." } });
    }
    if (isEmailAccessBlocked(user)) {
      return res.status(403).json({
        error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email before signing in." }
      });
    }

    await establishSession(req, user);
    return res.json({ user: publicUser(user) });
  } catch (error) {
    if (error instanceof InputValidationError) {
      return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
    }
    return next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const { fullName } = validateProfileUpdateInput(req.body);
    req.user.fullName = fullName;
    await req.user.save();
    return res.json({ user: publicUser(req.user) });
  } catch (error) {
    if (error instanceof InputValidationError) {
      return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
    }
    return next(error);
  }
});

router.patch("/password", authRateLimit, requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = validatePasswordChangeInput(req.body);
    const user = await User.findById(req.user.id).select("+passwordHash");
    if (!user || user.status !== "active") {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Not authenticated." } });
    }

    const currentPasswordMatches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!currentPasswordMatches) {
      return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Current password is incorrect." } });
    }
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Choose a password different from your current one." } });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.authVersion = (user.authVersion ?? 0) + 1;
    await user.save();
    await establishSession(req, user);
    return res.json({ message: "Password updated." });
  } catch (error) {
    if (error instanceof InputValidationError) {
      return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
    }
    return next(error);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    if (req.session) {
      await new Promise((resolve, reject) => {
        req.session.destroy((error) => error ? reject(error) : resolve());
      });
    }
    res.clearCookie("ancla.sid", { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/" });
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

router.get("/admin-check", requireAuth, requireAdmin, (req, res) => {
  res.json({ ok: true });
});

export default router;
