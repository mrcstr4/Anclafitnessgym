import test from "node:test";
import assert from "node:assert/strict";
import { createEmailService } from "../src/modules/auth/email.service.js";

test("email service reports missing SMTP configuration instead of silently sending", async () => {
  const emailService = createEmailService(null);

  assert.equal(emailService.isConfigured, false);
  await assert.rejects(emailService.sendEmailVerification({}), /not configured/);
});

test("verification email sends the one-time verification link", async () => {
  let sentMessage;
  const emailService = createEmailService({
    from: "ANCLA <noreply@example.test>",
    host: "smtp.example.test",
    password: "test-password",
    port: 587,
    secure: false,
    user: "mailer"
  }, () => ({
    async sendMail(message) {
      sentMessage = message;
      return { accepted: ["member@example.test"], rejected: [] };
    }
  }));

  await emailService.sendEmailVerification({
    email: "member@example.test",
    fullName: "Ancla Member",
    verifyUrl: "https://gym.example.test/verify-email#opaque-token",
    expiresAt: new Date("2026-12-19T00:00:00.000Z")
  });

  assert.equal(sentMessage.to, "member@example.test");
  assert.ok(sentMessage.text.includes("https://gym.example.test/verify-email#opaque-token"));
  assert.equal(sentMessage.subject, "Verify your ANCLA Fitness email");
});
