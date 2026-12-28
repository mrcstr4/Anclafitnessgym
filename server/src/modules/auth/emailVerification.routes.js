import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { EmailVerification } from "../../models/EmailVerification.js";
import { User } from "../../models/User.js";
import {
  InputValidationError,
  validateEmailVerificationResendInput,
  validateEmailVerificationTokenInput,
  validateRegistrationInput
} from "./auth.validation.js";

const verificationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many verification requests. Please try again later." } }
});
const VERIFICATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

class InvalidVerificationError extends Error {}
class VerificationEmailDeliveryError extends Error {}

async function sendVerificationEmail(user, { clientOrigin, emailService }) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + VERIFICATION_LIFETIME_MS);
  user.emailVerificationExpiresAt = expiresAt;
  await user.save();

  const verifyUrl = new URL("/verify-email", clientOrigin);
  verifyUrl.hash = token;

  let verification;
  try {
    await emailService.sendEmailVerification({
      email: user.email,
      fullName: user.fullName,
      verifyUrl: verifyUrl.toString(),
      expiresAt
    });

    verification = await EmailVerification.findOneAndUpdate(
      { userId: user._id },
      { $set: { userId: user._id, tokenHash, expiresAt } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (verification) {
      await EmailVerification.deleteOne({ _id: verification._id, tokenHash });
    }
    throw new VerificationEmailDeliveryError(error?.code || "UNKNOWN");
  }
}

export function createEmailVerificationRoutes({ clientOrigin, emailService }) {
  const router = Router();

  router.post("/register", verificationRateLimit, async (req, res, next) => {
    try {
      const { fullName, email, password } = validateRegistrationInput(req.body);
      if (!emailService.isConfigured) {
        return res.status(503).json({
          error: {
            code: "EMAIL_NOT_CONFIGURED",
            message: "Email verification is not configured. Please try again later."
          }
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const user = await User.create({
        fullName,
        email,
        passwordHash,
        role: "member",
        emailVerificationRequired: true
      });

      try {
        await sendVerificationEmail(user, { clientOrigin, emailService });
      } catch (error) {
        if (!(error instanceof VerificationEmailDeliveryError)) throw error;
        await User.deleteOne({ _id: user._id });
        console.error("Registration verification email delivery failed.", error.message);
        return res.status(502).json({
          error: {
            code: "EMAIL_DELIVERY_FAILED",
            message: "The verification email could not be sent. No account was created."
          }
        });
      }

      return res.status(201).json({
        message: "Check your email for a verification link. The link expires in 24 hours."
      });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
      }
      if (error.code === 11000) {
        return res.status(409).json({
          error: { code: "EMAIL_IN_USE", message: "An account with that email already exists." }
        });
      }
      return next(error);
    }
  });

  router.post("/email-verification/resend", verificationRateLimit, async (req, res, next) => {
    try {
      const { email } = validateEmailVerificationResendInput(req.body);
      if (!emailService.isConfigured) {
        return res.status(503).json({
          error: {
            code: "EMAIL_NOT_CONFIGURED",
            message: "Email verification is not configured. Please try again later."
          }
        });
      }

      const user = await User.findOne({
        email,
        role: "member",
        emailVerificationRequired: true,
        emailVerifiedAt: null
      });
      if (user) {
        try {
          await sendVerificationEmail(user, { clientOrigin, emailService });
        } catch (error) {
          if (!(error instanceof VerificationEmailDeliveryError)) throw error;
          console.error("Verification email resend failed.", error.message);
          return res.status(502).json({
            error: {
              code: "EMAIL_DELIVERY_FAILED",
              message: "The verification email could not be sent. Please try again later."
            }
          });
        }
      }

      return res.json({
        message: "If an account needs email verification, a verification link has been sent."
      });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: { code: "INVALID_INPUT", message: error.message } });
      }
      return next(error);
    }
  });

  router.post("/email-verification/confirm", verificationRateLimit, async (req, res, next) => {
    try {
      const { token } = validateEmailVerificationTokenInput(req.body);
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const verification = await EmailVerification.findOne({
            tokenHash,
            expiresAt: { $gt: new Date() }
          }).session(session);
          if (!verification) throw new InvalidVerificationError();

          const user = await User.findOne({
            _id: verification.userId,
            emailVerificationRequired: true,
            emailVerifiedAt: null
          }).session(session);
          if (!user) throw new InvalidVerificationError();

          user.emailVerifiedAt = new Date();
          user.emailVerificationRequired = false;
          user.emailVerificationExpiresAt = null;
          await user.save({ session });
          await EmailVerification.deleteOne({ _id: verification._id, tokenHash }, { session });
        });
      } finally {
        await session.endSession();
      }

      return res.json({ message: "Email verified. You can now sign in." });
    } catch (error) {
      if (error instanceof InvalidVerificationError) {
        return res.status(400).json({
          error: {
            code: "INVALID_VERIFICATION",
            message: "This verification link is invalid or expired. Request a new verification email."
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
