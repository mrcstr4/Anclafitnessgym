import { Router } from "express";
import { DailyPassSale } from "../../models/DailyPassSale.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import { DailyPassError, createDailyPassSale } from "../attendance/dailyPass.service.js";
import { PaymentRequestValidationError } from "./payment.validation.js";
import { validateDailyPassSaleInput } from "./dailyPass.validation.js";

const router = Router();

function dailyPassResponse(sale) {
  return {
    id: sale._id.toString(),
    member: sale.memberId
      ? {
        id: sale.memberId._id?.toString() || sale.memberId.toString(),
        fullName: sale.memberId.fullName || null,
        email: sale.memberId.email || null
      }
      : null,
    walkInName: sale.walkInName || null,
    guestCount: sale.guestCount,
    amountCents: sale.amountCents,
    paymentMethodName: sale.paymentMethodName,
    transactionReference: sale.transactionReference,
    soldAt: sale.soldAt,
    recordedBy: sale.recordedBy?.fullName || null,
    journalEntryId: sale.journalEntryId?.toString() || null
  };
}

router.use(requireAuth, requireAdmin);

router.get("/", async (req, res, next) => {
  try {
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ error: { code: "INVALID_LIMIT", message: "Limit must be between 1 and 100." } });
    }
    const sales = await DailyPassSale.find()
      .sort({ soldAt: -1 })
      .limit(limit)
      .populate("memberId", "fullName email")
      .populate("recordedBy", "fullName")
      .lean();
    res.set("Cache-Control", "private, no-store");
    return res.json({ dailyPassSales: sales.map(dailyPassResponse) });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const sale = await createDailyPassSale({
      ...validateDailyPassSaleInput(req.body),
      adminId: req.user._id
    });
    return res.status(201).json({ dailyPassSale: dailyPassResponse(sale) });
  } catch (error) {
    if (error instanceof PaymentRequestValidationError) {
      return res.status(400).json({ error: { code: "INVALID_DAILY_PASS", message: error.message } });
    }
    if (error instanceof DailyPassError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: { code: "DUPLICATE_TRANSACTION_REFERENCE", message: "That transaction reference has already been recorded." } });
    }
    return next(error);
  }
});

export default router;
