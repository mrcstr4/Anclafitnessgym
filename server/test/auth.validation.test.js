import test from "node:test";
import assert from "node:assert/strict";
import {
  validateInvitationAcceptanceInput,
  validateEmailVerificationResendInput,
  validateEmailVerificationTokenInput,
  validateLoginInput,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
  validateRegistrationInput
} from "../src/modules/auth/auth.validation.js";

test("registration normalizes email and never accepts a caller-selected role", () => {
  const input = validateRegistrationInput({
    fullName: "  Ancla Member  ",
    email: " MEMBER@EXAMPLE.COM ",
    password: "a-secure-password",
    role: "admin"
  });

  assert.deepEqual(input, {
    fullName: "Ancla Member",
    email: "member@example.com",
    password: "a-secure-password"
  });
  assert.equal(Object.hasOwn(input, "role"), false);
});

test("registration rejects short passwords and bcrypt-overlong UTF-8 passwords", () => {
  assert.throws(() => validateRegistrationInput({
    fullName: "Member",
    email: "member@example.com",
    password: "short"
  }), /at least 12 characters/);

  assert.throws(() => validateRegistrationInput({
    fullName: "Member",
    email: "member@example.com",
    password: "é".repeat(37)
  }), /no more than 72 bytes/);
});

test("login normalizes email without accepting an invalid address", () => {
  assert.deepEqual(validateLoginInput({ email: " MEMBER@example.com ", password: "password" }), {
    email: "member@example.com",
    password: "password"
  });
  assert.throws(() => validateLoginInput({ email: "invalid", password: "password" }), /valid email address/);
});

test("profile updates normalize the name and ignore protected account fields", () => {
  assert.deepEqual(validateProfileUpdateInput({
    fullName: "  Updated Member  ",
    email: "changed@example.com",
    role: "admin"
  }), { fullName: "Updated Member" });
});

test("profile updates reject blank, non-string, and overlong names", () => {
  assert.throws(() => validateProfileUpdateInput({ fullName: "   " }), /name between 1 and 100 characters/);
  assert.throws(() => validateProfileUpdateInput({ fullName: 123 }), /name between 1 and 100 characters/);
  assert.throws(() => validateProfileUpdateInput({ fullName: "x".repeat(101) }), /name between 1 and 100 characters/);
});

test("password changes require the current password and a valid new password", () => {
  assert.deepEqual(validatePasswordChangeInput({
    currentPassword: "old-secure-password",
    newPassword: "new-secure-password",
    role: "admin"
  }), {
    currentPassword: "old-secure-password",
    newPassword: "new-secure-password"
  });
  assert.throws(() => validatePasswordChangeInput({
    currentPassword: "",
    newPassword: "new-secure-password"
  }), /current password/);
  assert.throws(() => validatePasswordChangeInput({
    currentPassword: "old-secure-password",
    newPassword: "short"
  }), /at least 12 characters/);
  assert.throws(() => validatePasswordChangeInput({
    currentPassword: "old-secure-password",
    newPassword: "é".repeat(37)
  }), /no more than 72 bytes/);
});

test("invitation acceptance requires an opaque token and a valid password", () => {
  assert.deepEqual(validateInvitationAcceptanceInput({
    token: "a".repeat(64),
    password: "a-secure-password"
  }), {
    token: "a".repeat(64),
    password: "a-secure-password"
  });
  assert.throws(() => validateInvitationAcceptanceInput({ token: "short", password: "a-secure-password" }), /invalid or expired/);
  assert.throws(() => validateInvitationAcceptanceInput({ token: "a".repeat(64), password: "short" }), /at least 12 characters/);
});

test("email verification requests normalize valid email addresses", () => {
  assert.deepEqual(validateEmailVerificationResendInput({ email: " MEMBER@EXAMPLE.COM " }), {
    email: "member@example.com"
  });
  assert.deepEqual(validateEmailVerificationTokenInput({ token: "a".repeat(64) }), {
    token: "a".repeat(64)
  });
  assert.throws(() => validateEmailVerificationResendInput({ email: "invalid" }), /valid email address/);
  assert.throws(() => validateEmailVerificationTokenInput({ token: "invalid" }), /invalid or expired/);
});
