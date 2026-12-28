import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { PasswordReset } from "../../models/PasswordReset.js";
import { User } from "../../models/User.js";
import {
  InputValidationError,
  validatePasswordResetConfirmInput,
  validatePasswordResetRequestInput
} from "./auth.validation.js";

const resetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } }
});
const RESET_LIFETIME_MS = 1 * 60 * 60 * 1000;

class InvalidResetError extends Error {}
class ResetEmailDeliveryError extends Error {}

async function sendResetEmail(user, { clientOrigin, emailService }) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + RESET_LIFETIME_MS);
  user.passwordResetExpiresAt = expiresAt;
  await user.save();

  const reset = await PasswordReset.findOneAndUpdate(
    { userId: user._id },
    { $set: { userId: user._id, tokenHash, expiresAt } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  const resetUrl = new URL("/reset-password", clientOrigin);
  resetUrl.hash = token;

  try {
    await emailService.sendPasswordReset({
      email: user.email,
      fullName: user.fullName,
      resetUrl: resetUrl.toString(),
      expiresAt
    });
  } catch (error) {
    await PasswordReset.deleteOne({ _id: reset._id, tokenHash });
    throw new ResetEmailDeliveryError(error?.code || "UNKNOWN");
  }
}

export function createPasswordResetRoutes({ clientOrigin, emailService }) {
  const router = Router();

  router.post("/reset-password/request", resetRateLimit, async (req, res, next) => {
    try {
      const { email } = validatePasswordResetRequestInput(req.body);
      if (!emailService.isConfigured) {
        return res.status(503).json({
          error: {
            code: "EMAIL_NOT_CONFIGURED",
            message: "Email service is not configured. Please try again later."
          }
        });
      }

      const user = await User.findOne({ email, role: "member" });
      if (user) {
        try {
          await sendResetEmail(user, { clientOrigin, emailService });
        } catch (error) {
          if (!(error instanceof ResetEmailDeliveryError)) throw error;
          console.error("Password reset email delivery failed.", error.message);
          return res.status(502).json({
            error: {
              code: "EMAIL_DELIVERY_FAILED",
              message: "The reset email could not be sent. Please try again later."
            }
          });
        }
      }

      return res.json({
        message: "If an account exists with that email, a reset link has been sent."
      });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
      }
      return next(error);
    }
  });

  router.post("/reset-password/confirm", resetRateLimit, async (req, res, next) => {
    try {
      const { token, password } = validatePasswordResetConfirmInput(req.body);
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const reset = await PasswordReset.findOne({
            tokenHash,
            expiresAt: { $gt: new Date() }
          }).session(session);
          if (!reset) throw new InvalidResetError();

          const user = await User.findOne({
            _id: reset.userId,
            status: "active"
          }).session(session);
          if (!user) throw new InvalidResetError();

          user.passwordHash = await bcrypt.hash(password, 12);
          user.authVersion = (user.authVersion ?? 0) + 1;
          await user.save({ session });
          await PasswordReset.deleteOne({ _id: reset._id, tokenHash }, { session });
        });
      } finally {
        await session.endSession();
      }

      return res.json({ message: "Password updated. You can now sign in." });
    } catch (error) {
      if (error instanceof InvalidResetError) {
        return res.status(400).json({
          error: {
            code: "INVALID_RESET",
            message: "This reset link is invalid or expired. Request a new password reset."
          }
        });
      }
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
      }
      return next(error);
    }
  });

  return router;
}