import { Router } from "express";
import mongoose from "mongoose";
import { MembershipPlan } from "../../models/MembershipPlan.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import { PlanValidationError, validateMembershipPlanInput } from "./membershipPlan.validation.js";

const publicRouter = Router();
const adminRouter = Router();

function planResponse(plan) {
  return {
    id: plan._id.toString(),
    name: plan.name,
    description: plan.description,
    type: plan.type,
    durationCount: plan.durationCount,
    priceCents: plan.priceCents,
    status: plan.status,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt
  };
}

publicRouter.get("/", async (req, res, next) => {
  try {
    const plans = await MembershipPlan.find({
      status: "active",
      priceCents: { $ne: null }
    }).sort({ type: 1, durationCount: 1, name: 1 }).lean();
    return res.json({ plans: plans.map(planResponse) });
  } catch (error) {
    return next(error);
  }
});

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/", async (req, res, next) => {
  try {
    const plans = await MembershipPlan.find().sort({ updatedAt: -1 }).lean();
    return res.json({ plans: plans.map(planResponse) });
  } catch (error) {
    return next(error);
  }
});

adminRouter.post("/", async (req, res, next) => {
  try {
    const fields = validateMembershipPlanInput(req.body);
    const plan = await MembershipPlan.create(fields);
    return res.status(201).json({ plan: planResponse(plan) });
  } catch (error) {
    if (error instanceof PlanValidationError || error.name === "ValidationError") {
      return res.status(400).json({ error: { code: "INVALID_PLAN", message: error.message } });
    }
    return next(error);
  }
});

adminRouter.patch("/:planId", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.planId)) {
      return res.status(400).json({ error: { code: "INVALID_PLAN_ID", message: "Invalid membership plan ID." } });
    }

    const fields = validateMembershipPlanInput(req.body, { partial: true });
    if (Object.keys(fields).length === 0) {
      return res.status(400).json({ error: { code: "INVALID_PLAN", message: "Provide at least one plan field to update." } });
    }

    const plan = await MembershipPlan.findById(req.params.planId);
    if (!plan) {
      return res.status(404).json({ error: { code: "PLAN_NOT_FOUND", message: "Membership plan not found." } });
    }

    Object.assign(plan, fields);
    await plan.save();
    return res.json({ plan: planResponse(plan) });
  } catch (error) {
    if (error instanceof PlanValidationError || error.name === "ValidationError") {
      return res.status(400).json({ error: { code: "INVALID_PLAN", message: error.message } });
    }
    return next(error);
  }
});

export { adminRouter as adminMembershipPlanRoutes, publicRouter as publicMembershipPlanRoutes };
