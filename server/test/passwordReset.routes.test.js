import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createPasswordResetRoutes } from "../src/modules/auth/passwordReset.routes.js";

async function postJson(path, body) {
  const app = express();
  app.use(express.json());
  app.use("/auth", createPasswordResetRoutes({
    clientOrigin: "http://localhost:5173",
    emailService: { isConfigured: false }
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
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

test("password reset request returns 503 when email not configured", async () => {
  const response = await postJson("/auth/reset-password/request", {
    email: "test@example.test"
  });

  assert.equal(response.status, 503);
  assert.equal(response.payload.error.code, "EMAIL_NOT_CONFIGURED");
});

test("password reset request requires valid email format", async () => {
  const response = await postJson("/auth/reset-password/request", {
    email: "invalid-email"
  });

  assert.equal(response.status, 400);
  assert.equal(response.payload.error.code, "INVALID_INPUT");
});

test("password reset confirm rejects malformed tokens", async () => {
  const response = await postJson("/auth/reset-password/confirm", {
    token: "invalid",
    password: "new-secure-password"
  });

  assert.equal(response.status, 400);
  assert.equal(response.payload.error.code, "INVALID_INPUT");
});

test("password reset confirm rejects short passwords", async () => {
  const response = await postJson("/auth/reset-password/confirm", {
    token: "a".repeat(64),
    password: "short"
  });

  assert.equal(response.status, 400);
  assert.equal(response.payload.error.code, "INVALID_INPUT");
});