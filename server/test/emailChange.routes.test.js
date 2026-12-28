import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { createEmailChangeRoutes } from "../src/modules/auth/emailChange.routes.js";
import { User } from "../src/models/User.js";

async function postJson(path, body, userId) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = { userId };
    next();
  });
  app.use("/auth", createEmailChangeRoutes({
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

test("email change request validates email format", async () => {
  const userId = new mongoose.Types.ObjectId();
  const originalFindById = User.findById;
  User.findById = async () => ({
    _id: userId,
    role: "member",
    status: "active",
    email: "test@example.com",
    fullName: "Test User"
  });

  try {
    const response = await postJson("/auth/email-change/request", {
      newEmail: "invalid-email"
    }, userId.toString());

    assert.equal(response.status, 400);
    assert.equal(response.payload.error.code, "INVALID_INPUT");
  } finally {
    User.findById = originalFindById;
  }
});

test("email change confirm rejects malformed tokens", async () => {
  const userId = new mongoose.Types.ObjectId();
  const originalFindById = User.findById;
  User.findById = async () => ({
    _id: userId,
    role: "member",
    status: "active",
    email: "test@example.com",
    fullName: "Test User"
  });

  try {
    const response = await postJson("/auth/email-change/confirm", {
      token: "invalid"
    }, userId.toString());

    assert.equal(response.status, 400);
    assert.equal(response.payload.error.code, "INVALID_INPUT");
  } finally {
    User.findById = originalFindById;
  }
});