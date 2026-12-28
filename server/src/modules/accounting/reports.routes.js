import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import { AccountingValidationError } from "./accounting.validation.js";
import {
  getBalanceSheet,
  getCashFlow,
  getGeneralLedger,
  getIncomeStatement,
  getTrialBalance
} from "./reports.service.js";
import { validateFinancialQuery } from "../analytics/analytics.validation.js";

function reportDateRange(query) {
  if (query.dataset !== undefined && query.dataset !== "operational") {
    throw new AccountingValidationError("Accounting reports only include operational records.");
  }
  return validateFinancialQuery({ ...query, dataset: "operational" });
}

function reportAsOf(query) {
  if (query.dataset !== undefined && query.dataset !== "operational") {
    throw new AccountingValidationError("Accounting reports only include operational records.");
  }
  const filters = validateFinancialQuery({
    dataset: "operational",
    from: query.asOf,
    to: query.asOf
  });
  return { asOf: filters.to, endBefore: filters.endBefore };
}

function sendReportError(error, res, next) {
  if (error instanceof AccountingValidationError) {
    return res.status(400).json({
      error: { code: "INVALID_REPORT_FILTER", message: error.message }
    });
  }
  return next(error);
}

function addReportRoute(router, path, buildReport) {
  router.get(path, async (req, res, next) => {
    try {
      const report = await buildReport(req.query);
      if (report === null) {
        return res.status(404).json({
          error: { code: "REPORT_ACCOUNT_NOT_FOUND", message: "Choose an operational chart-of-account record." }
        });
      }
      res.set("Cache-Control", "private, no-store");
      return res.json({ report });
    } catch (error) {
      return sendReportError(error, res, next);
    }
  });
}

export function createAccountingReportRoutes() {
  const router = Router();
  router.use(requireAuth, requireAdmin);

  addReportRoute(router, "/general-ledger", async (query) => {
    if (typeof query.accountId !== "string" || !mongoose.isValidObjectId(query.accountId)) {
      throw new AccountingValidationError("Choose a valid chart-of-account record.");
    }
    return getGeneralLedger({
      accountId: query.accountId,
      ...reportDateRange(query)
    });
  });
  addReportRoute(router, "/trial-balance", async (query) => (
    getTrialBalance(reportAsOf(query))
  ));
  addReportRoute(router, "/income-statement", async (query) => (
    getIncomeStatement(reportDateRange(query))
  ));
  addReportRoute(router, "/balance-sheet", async (query) => (
    getBalanceSheet(reportAsOf(query))
  ));
  addReportRoute(router, "/cash-flow", async (query) => (
    getCashFlow(reportDateRange(query))
  ));

  return router;
}
