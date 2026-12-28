import { Router } from "express";
import mongoose from "mongoose";
import { PaymentMethod } from "../../models/PaymentMethod.js";
import { requireAdmin, requireAuth, requireMember } from "../auth/auth.middleware.js";
import { PaymentMethodValidationError, validatePaymentMethodInput } from "./paymentMethod.validation.js";

const memberRouter = Router();
const adminRouter = Router();

function paymentMethodResponse(method) {
  return {
    id: method._id.toString(),
    name: method.name,
    instructions: method.instructions,
    requiresProofImage: method.requiresProofImage ?? method.requiresTransactionReference,
    isActive: method.isActive
  };
}

memberRouter.use(requireAuth, requireMember);
memberRouter.get("/", async (req, res, next) => {
  try {
    const methods = await PaymentMethod.find({ isActive: true }).sort({ name: 1 }).lean();
    return res.json({ methods: methods.map(paymentMethodResponse) });
  } catch (error) {
    return next(error);
  }
});

adminRouter.use(requireAuth, requireAdmin);
adminRouter.get("/", async (req, res, next) => {
  try {
    const methods = await PaymentMethod.find().sort({ name: 1 }).lean();
    return res.json({ methods: methods.map(paymentMethodResponse) });
  } catch (error) {
    return next(error);
  }
});

adminRouter.post("/", async (req, res, next) => {
  try {
    const method = await PaymentMethod.create(validatePaymentMethodInput(req.body));
    return res.status(201).json({ method: paymentMethodResponse(method) });
  } catch (error) {
    if (error instanceof PaymentMethodValidationError || error.name === "ValidationError") {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_METHOD", message: error.message } });
    }
    return next(error);
  }
});

adminRouter.patch("/:methodId", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.methodId)) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_METHOD_ID", message: "Invalid payment method ID." } });
    }
    const fields = validatePaymentMethodInput(req.body, { partial: true });
    if (Object.keys(fields).length === 0) {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_METHOD", message: "Provide at least one field to update." } });
    }

    const method = await PaymentMethod.findById(req.params.methodId);
    if (!method) {
      return res.status(404).json({ error: { code: "PAYMENT_METHOD_NOT_FOUND", message: "Payment method not found." } });
    }
    Object.assign(method, fields);
    await method.save();
    return res.json({ method: paymentMethodResponse(method) });
  } catch (error) {
    if (error instanceof PaymentMethodValidationError || error.name === "ValidationError") {
      return res.status(400).json({ error: { code: "INVALID_PAYMENT_METHOD", message: error.message } });
    }
    return next(error);
  }
});

export { adminRouter as adminPaymentMethodRoutes, memberRouter as memberPaymentMethodRoutes };
