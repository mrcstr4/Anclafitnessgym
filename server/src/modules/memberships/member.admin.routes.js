import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { User } from "../../models/User.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const memberSearchRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many search requests. Please try again later." } }
});

export function createAdminMemberRoutes() {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get("/", memberSearchRateLimit, async (req, res, next) => {
    try {
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length < 2 || search.length > 100) {
        return res.status(400).json({ error: { code: "INVALID_MEMBER_SEARCH", message: "Search with 2–100 characters." } });
      }

      const pattern = new RegExp(escapeRegExp(search), "i");
      const members = await User.find({
        role: "member",
        status: "active",
        emailVerificationRequired: { $ne: true },
        $or: [{ fullName: pattern }, { email: pattern }]
      })
        .select("fullName email")
        .sort({ fullName: 1 })
        .limit(10)
        .lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({
        members: members.map((member) => ({
          id: member._id.toString(),
          fullName: member.fullName,
          email: member.email
        }))
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
