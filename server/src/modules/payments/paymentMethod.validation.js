const ALLOWED_FIELDS = new Set(["name", "instructions", "requiresProofImage", "requiresTransactionReference", "isActive"]);

export class PaymentMethodValidationError extends Error {}

export function validatePaymentMethodInput(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PaymentMethodValidationError("Provide payment method details.");
  }
  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new PaymentMethodValidationError(`Unsupported payment method field: ${key}.`);
    }
  }
  if (!partial && !body.name) {
    throw new PaymentMethodValidationError("Payment method name is required.");
  }

  const method = {};
  if (Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 80) {
      throw new PaymentMethodValidationError("Payment method name must be between 1 and 80 characters.");
    }
    method.name = body.name.trim();
  }
  if (Object.hasOwn(body, "instructions")) {
    if (typeof body.instructions !== "string" || body.instructions.trim().length > 1000) {
      throw new PaymentMethodValidationError("Payment instructions must be 1000 characters or fewer.");
    }
    method.instructions = body.instructions.trim();
  }
  for (const key of ["requiresProofImage", "requiresTransactionReference", "isActive"]) {
    if (Object.hasOwn(body, key)) {
      if (typeof body[key] !== "boolean") {
        throw new PaymentMethodValidationError(`${key} must be true or false.`);
      }
      if (key === "isActive") method.isActive = body[key];
      else method.requiresProofImage = body[key];
    }
  }

  return method;
}
