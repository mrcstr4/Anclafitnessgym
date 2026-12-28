import { Router } from "express";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import { AccountingValidationError } from "../accounting/accounting.validation.js";
import { getActivityAnalytics, getFinancialAnalytics } from "./analytics.service.js";
import { validateFinancialQuery } from "./analytics.validation.js";

export function createAnalyticsRoutes({
  nodeEnv = "development",
  roiInvestedCapitalCents = null
} = {}) {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get("/financial", async (req, res, next) => {
    try {
      const filters = validateFinancialQuery(req.query);
      if (nodeEnv === "production" && filters.dataset === "demo") {
        return res.status(403).json({
          error: { code: "DEMO_DATA_DISABLED", message: "Demo analytics are disabled in production." }
        });
      }
      const analytics = await getFinancialAnalytics(filters, { roiInvestedCapitalCents });
      res.set("Cache-Control", "private, no-store");
      return res.json({ analytics });
    } catch (error) {
      if (error instanceof AccountingValidationError) {
        return res.status(400).json({ error: { code: "INVALID_ANALYTICS_FILTER", message: error.message } });
      }
      return next(error);
    }
  });

  router.get("/activity", async (req, res, next) => {
    try {
      if (req.query.dataset !== undefined && req.query.dataset !== "operational") {
        return res.status(400).json({
          error: { code: "INVALID_ANALYTICS_FILTER", message: "Gym activity analytics only includes operational records." }
        });
      }
      const filters = validateFinancialQuery({ ...req.query, dataset: "operational" });
      const activity = await getActivityAnalytics(filters);
      res.set("Cache-Control", "private, no-store");
      return res.json({ activity });
    } catch (error) {
      if (error instanceof AccountingValidationError) {
        return res.status(400).json({ error: { code: "INVALID_ANALYTICS_FILTER", message: error.message } });
      }
      return next(error);
    }
  });

  return router;
}
