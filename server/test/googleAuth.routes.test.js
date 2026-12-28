import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { createGoogleAuthRoutes } from "../src/modules/auth/googleAuth.routes.js";
import { User } from "../src/models/User.js";

async function postJson(path, body, { googleConfigured = true, verifyIdToken } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = {
      regenerate: (callback) => callback(null),
      save: (callback) => callback(null)
    };
    next();
  });
  app.use("/auth", createGoogleAuthRoutes({
    clientOrigin: "http://localhost:5173",
    googleConfig: googleConfigured ? { clientId: "test-client-id", clientSecret: "test-client-secret" } : undefined,
    verifyIdToken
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

test("Google login rejects missing idToken", async () => {
  const response = await postJson("/auth/google/login", {});

  assert.equal(response.status, 400);
  assert.equal(response.payload.error.code, "INVALID_INPUT");
});

test("Google login returns 503 when not configured", async () => {
  const response = await postJson("/auth/google/login", { idToken: "test-token" }, { googleConfigured: false });

  assert.equal(response.status, 503);
  assert.equal(response.payload.error.code, "GOOGLE_NOT_CONFIGURED");
});

test("Google login returns 401 when the id token fails verification", async () => {
  const response = await postJson("/auth/google/login", { idToken: "bad-token" }, {
    verifyIdToken: async () => {
      throw new Error("signature verification failed");
    }
  });

  assert.equal(response.status, 401);
  assert.equal(response.payload.error.code, "INVALID_GOOGLE_TOKEN");
});

test("Google login creates a new verified member and starts a session", async () => {
  const createdId = new mongoose.Types.ObjectId();
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  let createCall = null;

  User.findOne = async () => null;
  User.create = async (data) => {
    createCall = { data };
    return {
      _id: createdId,
      id: createdId.toString(),
      fullName: data.fullName,
      email: data.email,
      role: data.role,
      status: "active",
      authVersion: 0,
      emailVerifiedAt: data.emailVerifiedAt,
      emailVerificationRequired: data.emailVerificationRequired,
      googleId: data.googleId
    };
  };

  try {
    const response = await postJson("/auth/google/login", { idToken: "valid-token" }, {
      verifyIdToken: async () => ({
        sub: "google-sub-123",
        email: "NewUser@Example.com",
        email_verified: true,
        name: "New Google User"
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.payload.user.email, "newuser@example.com");
    assert.equal(response.payload.user.fullName, "New Google User");
    assert.equal(response.payload.user.role, "member");
    assert.equal(createCall.data.googleId, "google-sub-123");
    assert.equal(createCall.data.email, "newuser@example.com");
    assert.equal(createCall.data.emailVerificationRequired, false);
    assert.ok(createCall.data.emailVerifiedAt instanceof Date);
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }
});

test("Google login links an existing email account to the Google id", async () => {
  const existingId = new mongoose.Types.ObjectId();
  const originalFindOne = User.findOne;
  let saved = false;

  const existingUser = {
    _id: existingId,
    id: existingId.toString(),
    fullName: "Existing User",
    email: "existing@example.com",
    role: "member",
    status: "active",
    authVersion: 0,
    googleId: null,
    emailVerifiedAt: null,
    emailVerificationRequired: true,
    save: async function () {
      saved = true;
      return this;
    }
  };

  User.findOne = async (query) => {
    if (query.googleId) return null;
    if (query.email === "existing@example.com") return existingUser;
    return null;
  };

  try {
    const response = await postJson("/auth/google/login", { idToken: "valid-token" }, {
      verifyIdToken: async () => ({
        sub: "google-sub-456",
        email: "existing@example.com",
        email_verified: true,
        name: "Existing User"
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.payload.user.id, existingId.toString());
    assert.equal(saved, true);
    assert.equal(existingUser.googleId, "google-sub-456");
    assert.equal(existingUser.emailVerificationRequired, false);
    assert.ok(existingUser.emailVerifiedAt instanceof Date);
  } finally {
    User.findOne = originalFindOne;
  }
});

test("Google login rejects mismatched Google accounts with 409", async () => {
  const existingId = new mongoose.Types.ObjectId();
  const originalFindOne = User.findOne;

  User.findOne = async (query) => {
    if (query.googleId) return null;
    if (query.email === "linked@example.com") {
      return {
        _id: existingId,
        id: existingId.toString(),
        email: "linked@example.com",
        googleId: "different-google-sub",
        status: "active"
      };
    }
    return null;
  };

  try {
    const response = await postJson("/auth/google/login", { idToken: "valid-token" }, {
      verifyIdToken: async () => ({
        sub: "google-sub-789",
        email: "linked@example.com",
        email_verified: true,
        name: "Linked User"
      })
    });

    assert.equal(response.status, 409);
    assert.equal(response.payload.error.code, "GOOGLE_ACCOUNT_MISMATCH");
  } finally {
    User.findOne = originalFindOne;
  }
});
