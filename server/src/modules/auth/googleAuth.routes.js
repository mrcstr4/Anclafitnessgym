import { randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { User } from "../../models/User.js";
import {
  InputValidationError,
  validateGoogleLoginInput
} from "./auth.validation.js";

const googleRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." } }
});

const GOOGLE_ISSUER = "https://accounts.google.com";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

class InvalidGoogleTokenError extends Error {}

let remoteJwks = null;
function getRemoteJwks() {
  if (!remoteJwks) remoteJwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  return remoteJwks;
}

async function verifyGoogleIdToken(idToken, clientId) {
  const { payload } = await jwtVerify(idToken, getRemoteJwks(), {
    issuer: GOOGLE_ISSUER,
    audience: clientId
  });
  return payload;
}

function publicUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role
  };
}

async function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = user.id;
      req.session.authVersion = user.authVersion ?? 0;
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

export function createGoogleAuthRoutes({ clientOrigin, googleConfig, verifyIdToken = verifyGoogleIdToken }) {
  const router = Router();

  router.post("/google/login", googleRateLimit, async (req, res, next) => {
    try {
      const { idToken } = validateGoogleLoginInput(req.body);
      if (!googleConfig?.clientId) {
        return res.status(503).json({
          error: {
            code: "GOOGLE_NOT_CONFIGURED",
            message: "Google Sign-In is not configured. Please try again later."
          }
        });
      }

      let claims;
      try {
        claims = await verifyIdToken(idToken, googleConfig.clientId);
      } catch (error) {
        throw new InvalidGoogleTokenError("Invalid or expired Google token.");
      }

      const googleId = claims.sub;
      const googleEmail = claims.email?.toLowerCase();
      const googleEmailVerified = claims.email_verified === true;

      if (!googleId || !googleEmail) {
        throw new InvalidGoogleTokenError("Invalid Google token payload.");
      }

      let user = await User.findOne({ googleId });
      if (!user) {
        user = await User.findOne({ email: googleEmail });
        if (user) {
          if (user.googleId && user.googleId !== googleId) {
            return res.status(409).json({
              error: {
                code: "GOOGLE_ACCOUNT_MISMATCH",
                message: "This Google account is linked to a different ANCLA account."
              }
            });
          }
          user.googleId = googleId;
          if (googleEmailVerified) {
            user.emailVerifiedAt = user.emailVerifiedAt || new Date();
            user.emailVerificationRequired = false;
          }
          await user.save();
        } else {
          const tempPassword = randomBytes(32).toString("hex");
          const passwordHash = await bcrypt.hash(tempPassword, 12);
          user = await User.create({
            fullName: claims.name || "Google User",
            email: googleEmail,
            passwordHash,
            role: "member",
            googleId,
            emailVerifiedAt: googleEmailVerified ? new Date() : null,
            emailVerificationRequired: !googleEmailVerified
          });
        }
      }

      if (user.status !== "active") {
        return res.status(403).json({
          error: {
            code: "ACCOUNT_DISABLED",
            message: "Your account is disabled. Contact the administrator."
          }
        });
      }

      if (user.emailVerificationRequired && !user.emailVerifiedAt) {
        return res.status(403).json({
          error: {
            code: "EMAIL_NOT_VERIFIED",
            message: "Verify your email before signing in."
          }
        });
      }

      await establishSession(req, user);
      return res.json({ user: publicUser(user) });
    } catch (error) {
      if (error instanceof InvalidGoogleTokenError) {
        return res.status(401).json({
          error: {
            code: "INVALID_GOOGLE_TOKEN",
            message: error.message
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