const ALLOWED_FIELDS = new Set(["name", "description", "type", "durationCount", "pricePesos", "status"]);
const PLAN_TYPES = new Set(["daily", "weekly", "monthly", "yearly"]);
const PLAN_STATUSES = new Set(["draft", "active", "inactive"]);

export class PlanValidationError extends Error {}

function parsePricePesos(value) {
  if (value === "" || value === null) return null;
  if (typeof value !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) {
    throw new PlanValidationError("Enter a non-negative price with up to two decimal places.");
  }

  const [wholePesos, fractionalPesos = ""] = value.split(".");
  return Number(wholePesos) * 100 + Number(fractionalPesos.padEnd(2, "0"));
}

function parseDurationCount(value) {
  const text = String(value);
  if (!/^\d{1,3}$/.test(text)) {
    throw new PlanValidationError("Duration must be a whole number between 1 and 365.");
  }

  const durationCount = Number(text);
  if (durationCount < 1 || durationCount > 365) {
    throw new PlanValidationError("Duration must be a whole number between 1 and 365.");
  }

  return durationCount;
}

export function validateMembershipPlanInput(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PlanValidationError("Provide membership plan details.");
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new PlanValidationError(`Unsupported membership plan field: ${key}.`);
    }
  }

  if (!partial && (!body.name || !body.type || body.durationCount === undefined)) {
    throw new PlanValidationError("Name, plan type, and duration are required.");
  }

  const plan = {};

  if (Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
      throw new PlanValidationError("Plan name must be between 1 and 100 characters.");
    }
    plan.name = body.name.trim();
  }

  if (Object.hasOwn(body, "description")) {
    if (typeof body.description !== "string" || body.description.trim().length > 500) {
      throw new PlanValidationError("Description must be 500 characters or fewer.");
    }
    plan.description = body.description.trim();
  }

  if (Object.hasOwn(body, "type")) {
    if (!PLAN_TYPES.has(body.type)) {
      throw new PlanValidationError("Choose a daily, weekly, monthly, or yearly plan type.");
    }
    plan.type = body.type;
  }

  if (Object.hasOwn(body, "durationCount")) {
    plan.durationCount = parseDurationCount(body.durationCount);
  }

  if (Object.hasOwn(body, "pricePesos")) {
    plan.priceCents = parsePricePesos(body.pricePesos);
  }

  if (Object.hasOwn(body, "status")) {
    if (!PLAN_STATUSES.has(body.status)) {
      throw new PlanValidationError("Choose draft, active, or inactive status.");
    }
    plan.status = body.status;
  }

  if (plan.status === "active" && Object.hasOwn(plan, "priceCents") && plan.priceCents === null) {
    throw new PlanValidationError("Set a price before publishing this plan.");
  }

  return plan;
}
