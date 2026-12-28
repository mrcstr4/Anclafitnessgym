import { User } from "../../models/User.js";

export function hasCurrentAuthVersion(sessionVersion, userVersion) {
  return (sessionVersion ?? 0) === (userVersion ?? 0);
}

export function isEmailAccessBlocked(user) {
  return user.emailVerificationRequired === true && !user.emailVerifiedAt;
}

export async function requireAuth(req, res, next) {
  try {
    if (!req.session.userId) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Not authenticated." } });
    }

    const user = await User.findById(req.session.userId);
    if (!user || user.status !== "active" || !hasCurrentAuthVersion(req.session.authVersion, user.authVersion)) {
      await new Promise((resolve, reject) => {
        req.session.destroy((error) => error ? reject(error) : resolve());
      });
      return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Not authenticated." } });
    }
    if (isEmailAccessBlocked(user)) {
      await new Promise((resolve, reject) => {
        req.session.destroy((error) => error ? reject(error) : resolve());
      });
      return res.status(403).json({
        error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email before using this account." }
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "Administrator access is required." } });
  }
  return next();
}

export function requireMember(req, res, next) {
  if (req.user?.role !== "member") {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "Member access is required." } });
  }
  return next();
}
