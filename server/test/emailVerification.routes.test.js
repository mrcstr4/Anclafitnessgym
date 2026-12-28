import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createEmailVerificationRoutes } from "../src/modules/auth/emailVerification.routes.js";

async function postJson(path, body) {
  const app = express();
  app.use(express.json());
  app.use("/auth", createEmailVerificationRoutes({
    clientOrigin: "http://localhost:5173",
    emailService: { isConfigured: false }
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return { status: response.status, payload: await response.json() };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("public registration does not create an unverified account without email delivery", async () => {
  const response = await postJson("/register", {
    fullName: "Test Member",
    email: "member@example.test",
    password: "a-secure-test-password"
  });

  assert.equal(response.status, 503);
  assert.equal(response.payload.error.code, "EMAIL_NOT_CONFIGURED");
});

test("verification endpoint rejects malformed tokens before database access", async () => {
  const response = await postJson("/email-verification/confirm", { token: "invalid" });

  assert.equal(response.status, 400);
  assert.equal(response.payload.error.code, "INVALID_INPUT");
});
