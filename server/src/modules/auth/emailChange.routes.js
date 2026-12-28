import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { EmailChange } from "../../models/EmailChange.js";
import { User } from "../../models/User.js";
import { requireAuth } from "../auth/auth.middleware.js";
import {
  InputValidationError,
  validateEmailChangeConfirmInput,
  validateEmailChangeRequestInput
} from "./auth.validation.js";

const changeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } }
});
const CHANGE_LIFETIME_MS = 24 * 60 * 60 * 1000;

class InvalidEmailChangeError extends Error {}
class EmailChangeDeliveryError extends Error {}

async function sendEmailChangeEmail(user, newEmail, { clientOrigin, emailService }) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + CHANGE_LIFETIME_MS);

  const emailChange = await EmailChange.create({
    userId: user._id,
    newEmail,
    tokenHash,
    expiresAt
  });

  const confirmUrl = new URL("/confirm-email-change", clientOrigin);
  confirmUrl.hash = token;

  try {
    await emailService.sendEmailChange({
      email: user.email,
      fullName: user.fullName,
      confirmUrl: confirmUrl.toString(),
      expiresAt
    });
  } catch (error) {
    await EmailChange.deleteOne({ _id: emailChange._id, tokenHash });
    throw new EmailChangeDeliveryError(error?.code || "UNKNOWN");
  }
}

export function createEmailChangeRoutes({ clientOrigin, emailService }) {
  const router = Router();

  router.use(requireAuth);

  router.post("/email-change/request", changeRateLimit, async (req, res, next) => {
    try {
      const { newEmail } = validateEmailChangeRequestInput(req.body);
      if (!emailService.isConfigured) {
        return res.status(503).json({
          error: {
            code: "EMAIL_NOT_CONFIGURED",
            message: "Email service is not configured. Please try again later."
          }
        });
      }

      const existingUser = await User.findOne({ email: newEmail, role: "member" });
      if (existingUser) {
        return res.status(409).json({
          error: {
            code: "EMAIL_IN_USE",
            message: "This email address is already in use by another account."
          }
        });
      }

      const user = req.user;
      if (user.email === newEmail) {
        return res.status(400).json({
          error: {
            code: "SAME_EMAIL",
            message: "The new email is the same as your current email."
          }
        });
      }

      try {
        await sendEmailChangeEmail(user, newEmail, { clientOrigin, emailService });
      } catch (error) {
        if (!(error instanceof EmailChangeDeliveryError)) throw error;
        console.error("Email change email delivery failed.", error.message);
        return res.status(502).json({
          error: {
            code: "EMAIL_DELIVERY_FAILED",
            message: "The confirmation email could not be sent. Please try again later."
          }
        });
      }

      return res.json({
        message: "A confirmation link has been sent to your current email address."
      });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
      }
      return next(error);
    }
  });

  router.post("/email-change/confirm", changeRateLimit, async (req, res, next) => {
    try {
      const { token } = validateEmailChangeConfirmInput(req.body);
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const emailChange = await EmailChange.findOne({
            tokenHash,
            expiresAt: { $gt: new Date() }
          }).session(session);
          if (!emailChange) throw new InvalidEmailChangeError();

          const user = await User.findOne({
            _id: emailChange.userId,
            status: "active"
          }).session(session);
          if (!user) throw new InvalidEmailChangeError();

          user.email = emailChange.newEmail;
          await user.save({ session });
          await EmailChange.deleteOne({ _id: emailChange._id, tokenHash }, { session });
        });
      } finally {
        await session.endSession();
      }

      return res.json({ message: "Email address updated successfully." });
    } catch (error) {
      if (error instanceof InvalidEmailChangeError) {
        return res.status(400).json({
          error: {
            code: "INVALID_EMAIL_CHANGE",
            message: "This confirmation link is invalid or expired. Request a new email change."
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