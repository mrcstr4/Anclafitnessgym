import test from "node:test";
import assert from "node:assert/strict";
import { PlanValidationError, validateMembershipPlanInput } from "../src/modules/memberships/membershipPlan.validation.js";

test("valid plan input stores prices as integer centavos", () => {
  const plan = validateMembershipPlanInput({
    name: "Monthly Access",
    type: "monthly",
    durationCount: "1",
    pricePesos: "1250.50",
    status: "active"
  });

  assert.deepEqual(plan, {
    name: "Monthly Access",
    type: "monthly",
    durationCount: 1,
    priceCents: 125050,
    status: "active"
  });
});

test("draft plans can omit price but active plans cannot", () => {
  const plan = validateMembershipPlanInput({
    name: "Weekly Access",
    type: "weekly",
    durationCount: "1",
    pricePesos: "",
    status: "draft"
  });

  assert.equal(plan.priceCents, null);
  assert.throws(() => validateMembershipPlanInput({
    name: "Weekly Access",
    type: "weekly",
    durationCount: "1",
    pricePesos: "",
    status: "active"
  }), PlanValidationError);
});

test("plan input rejects excess decimal places, invalid durations, and caller-supplied fields", () => {
  const base = { name: "Daily Access", type: "daily", durationCount: "1" };
  assert.throws(() => validateMembershipPlanInput({ ...base, pricePesos: "10.999" }), /up to two decimal places/);
  assert.throws(() => validateMembershipPlanInput({ ...base, durationCount: "0" }), /between 1 and 365/);
  assert.throws(() => validateMembershipPlanInput({ ...base, role: "admin" }), /Unsupported membership plan field/);
});
