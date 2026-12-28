import test from "node:test";
import assert from "node:assert/strict";
import { getConfig } from "../src/config/env.js";

const validEnvironment = {
  MONGODB_URI: "mongodb://localhost:27017/ancla",
  SESSION_SECRET: "a-session-secret-that-is-long-enough",
  CLIENT_ORIGIN: "http://localhost:5173"
};

test("environment configuration validates required connection settings", () => {
  const config = getConfig(validEnvironment);
  assert.equal(config.port, 4000);
  assert.equal(config.clientOrigin, "http://localhost:5173");
  assert.deepEqual(config.dnsServers, []);
  assert.equal(config.email, null);
  assert.equal(config.roiInvestedCapitalCents, null);
  assert.equal(getConfig({ ...validEnvironment, ROI_INVESTED_CAPITAL_PHP: "500000.25" }).roiInvestedCapitalCents, 50000025);
  assert.throws(() => getConfig({ ...validEnvironment, PORT: "70000" }), /PORT must be an integer/);
  assert.throws(() => getConfig({ ...validEnvironment, SESSION_SECRET: "short" }), /at least 32 characters/);
  assert.throws(() => getConfig({ ...validEnvironment, SMTP_HOST: "smtp.example.test" }), /Email delivery requires/);
  assert.throws(() => getConfig({
    ...validEnvironment,
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: "mailer",
    SMTP_PASSWORD: "test-password",
    EMAIL_FROM: "ANCLA <noreply@example.test>",
    SMTP_PORT: "70000"
  }), /SMTP_PORT must be an integer/);
  assert.throws(() => getConfig({
    ...validEnvironment,
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: "mailer",
    SMTP_PASSWORD: "test-password",
    EMAIL_FROM: "ANCLA\r\nBcc: other@example.test"
  }), /single-line sender address/);
  assert.throws(
    () => getConfig({ ...validEnvironment, ROI_INVESTED_CAPITAL_PHP: "500,000" }),
    /positive PHP amount/
  );
  assert.throws(
    () => getConfig({ ...validEnvironment, ROI_INVESTED_CAPITAL_PHP: "0" }),
    /positive PHP amount/
  );
  assert.deepEqual(getConfig({ ...validEnvironment, DNS_SERVERS: "1.1.1.1, 2001:4860:4860::8888" }).dnsServers, [
    "1.1.1.1",
    "2001:4860:4860::8888"
  ]);
  assert.throws(() => getConfig({ ...validEnvironment, DNS_SERVERS: "not-an-ip" }), /comma-separated IPv4 or IPv6/);
});

test("email configuration defaults to secure SMTP on port 465", () => {
  const config = getConfig({
    ...validEnvironment,
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: "mailer",
    SMTP_PASSWORD: "test-password",
    EMAIL_FROM: "ANCLA <noreply@example.test>",
    SMTP_PORT: "465"
  });
  assert.deepEqual(config.email, {
    from: "ANCLA <noreply@example.test>",
    host: "smtp.example.test",
    password: "test-password",
    port: 465,
    secure: true,
    user: "mailer"
  });
});

test("google configuration requires both client id and secret", () => {
  assert.equal(getConfig(validEnvironment).google, null);
  assert.deepEqual(
    getConfig({
      ...validEnvironment,
      GOOGLE_CLIENT_ID: "  google-client-id  ",
      GOOGLE_CLIENT_SECRET: "google-client-secret"
    }).google,
    { clientId: "google-client-id", clientSecret: "google-client-secret" }
  );
  assert.throws(
    () => getConfig({ ...validEnvironment, GOOGLE_CLIENT_ID: "google-client-id" }),
    /Google Sign-In requires both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET/
  );
  assert.throws(
    () => getConfig({ ...validEnvironment, GOOGLE_CLIENT_SECRET: "google-client-secret" }),
    /Google Sign-In requires both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET/
  );
});
