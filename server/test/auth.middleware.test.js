import test from "node:test";
import assert from "node:assert/strict";
import {
  hasCurrentAuthVersion,
  isEmailAccessBlocked
} from "../src/modules/auth/auth.middleware.js";

test("existing sessions default to auth version zero", () => {
  assert.equal(hasCurrentAuthVersion(undefined, 0), true);
  assert.equal(hasCurrentAuthVersion(null, null), true);
});

test("password changes invalidate sessions with an older auth version", () => {
  assert.equal(hasCurrentAuthVersion(0, 1), false);
  assert.equal(hasCurrentAuthVersion(2, 2), true);
});

test("email verification blocks only accounts that require verification and are still unverified", () => {
  assert.equal(isEmailAccessBlocked({ emailVerificationRequired: true, emailVerifiedAt: null }), true);
  assert.equal(isEmailAccessBlocked({ emailVerificationRequired: true, emailVerifiedAt: new Date() }), false);
  assert.equal(isEmailAccessBlocked({ emailVerificationRequired: false, emailVerifiedAt: null }), false);
  assert.equal(isEmailAccessBlocked({}), false);
});
