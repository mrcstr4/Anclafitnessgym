import test from "node:test";
import assert from "node:assert/strict";
import { MembershipPlan } from "../src/models/MembershipPlan.js";

test("membership plans cannot be published without a configured price", async () => {
  const plan = new MembershipPlan({
    name: "Monthly Access",
    type: "monthly",
    durationCount: 1,
    status: "active"
  });

  await assert.rejects(plan.validate(), /Set a price before publishing this plan/);
});

test("membership plan prices and durations must use whole centavos and counts", async () => {
  const plan = new MembershipPlan({
    name: "Weekly Access",
    type: "weekly",
    durationCount: 1.5,
    priceCents: 500.5,
    status: "draft"
  });

  await assert.rejects(plan.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors.durationCount);
    assert.ok(error.errors.priceCents);
    return true;
  });
});
