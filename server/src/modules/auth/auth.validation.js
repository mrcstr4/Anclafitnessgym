const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class InputValidationError extends Error {}

export function validateRegistrationInput(body = {}) {
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!fullName || fullName.length > 100) {
    throw new InputValidationError("Enter a name between 1 and 100 characters.");
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new InputValidationError("Enter a valid email address.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new InputValidationError("Password must be at least 12 characters and no more than 72 bytes.");
  }

  return { fullName, email, password };
}

export function validateLoginInput(body = {}) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (email.length > 254 || !EMAIL_PATTERN.test(email) || !password || Buffer.byteLength(password, "utf8") > 72) {
    throw new InputValidationError("Enter a valid email address and password.");
  }

  return { email, password };
}

export function validateProfileUpdateInput(body = {}) {
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";

  if (!fullName || fullName.length > 100) {
    throw new InputValidationError("Enter a name between 1 and 100 characters.");
  }

  return { fullName };
}

export function validatePasswordChangeInput(body = {}) {
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword || Buffer.byteLength(currentPassword, "utf8") > 72) {
    throw new InputValidationError("Enter your current password.");
  }
  if (newPassword.length < 12 || Buffer.byteLength(newPassword, "utf8") > 72) {
    throw new InputValidationError("New password must be at least 12 characters and no more than 72 bytes.");
  }

  return { currentPassword, newPassword };
}

export function validateInvitationAcceptanceInput(body = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!/^[a-f\d]{64}$/i.test(token)) {
    throw new InputValidationError("This invitation link is invalid or expired.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new InputValidationError("Password must be at least 12 characters and no more than 72 bytes.");
  }

  return { token, password };
}

export function validateEmailVerificationTokenInput(body = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  if (!/^[a-f\d]{64}$/i.test(token)) {
    throw new InputValidationError("This verification link is invalid or expired.");
  }
  return { token };
}

export function validateEmailVerificationResendInput(body = {}) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new InputValidationError("Enter a valid email address.");
  }
  return { email };
}

export function validatePasswordResetRequestInput(body = {}) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new InputValidationError("Enter a valid email address.");
  }
  return { email };
}

export function validatePasswordResetConfirmInput(body = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!/^[a-f\d]{64}$/i.test(token)) {
    throw new InputValidationError("This reset link is invalid or expired.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new InputValidationError("Password must be at least 12 characters and no more than 72 bytes.");
  }
  return { token, password };
}

export function validateEmailChangeRequestInput(body = {}) {
  const newEmail = typeof body.newEmail === "string" ? body.newEmail.trim().toLowerCase() : "";
  if (newEmail.length > 254 || !EMAIL_PATTERN.test(newEmail)) {
    throw new InputValidationError("Enter a valid email address.");
  }
  return { newEmail };
}

export function validateEmailChangeConfirmInput(body = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  if (!/^[a-f\d]{64}$/i.test(token)) {
    throw new InputValidationError("This email change link is invalid or expired.");
  }
  return { token };
}

export function validateGoogleLoginInput(body = {}) {
  const idToken = typeof body.idToken === "string" ? body.idToken : "";
  if (!idToken || idToken.length > 8192) {
    throw new InputValidationError("Provide a valid Google ID token.");
  }
  return { idToken };
}
