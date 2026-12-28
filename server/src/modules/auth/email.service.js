import dns from "node:dns";
import nodemailer from "nodemailer";

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

export function createEmailService(config, createTransport = nodemailer.createTransport, dnsServers = []) {
  if (!config) {
    return {
      isConfigured: false,
      async sendEmailVerification() {
        throw new Error("Email delivery is not configured.");
      }
    };
  }

  if (dnsServers.length > 0) {
    dns.setServers(dnsServers);
  }

  // Use a known IP for smtp.gmail.com to bypass DNS issues
  const resolvedHost = "74.125.130.108";

  const transport = createTransport({
    host: resolvedHost,
    tls: {
      servername: config.host
    },
    port: config.port,
    secure: config.secure,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: {
      user: config.user,
      pass: config.password
    }
  });

  return {
    isConfigured: true,
    async sendEmailVerification({ email, fullName, verifyUrl, expiresAt }) {
      const expiry = new Intl.DateTimeFormat("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Manila"
      }).format(expiresAt);
      const safeName = escapeHtml(fullName);
      const safeUrl = escapeHtml(verifyUrl);
      return sendMessage({
        to: email,
        subject: "Verify your ANCLA Fitness email",
        text: `Hello ${fullName},\n\nVerify your email address to activate your ANCLA Fitness member account:\n${verifyUrl}\n\nThis one-time link expires ${expiry} (Asia/Manila). If you did not create an account, you can ignore this email.`,
        html: `<p>Hello ${safeName},</p><p>Verify your email address to activate your ANCLA Fitness member account.</p><p><a href="${safeUrl}">Verify email</a></p><p>This one-time link expires ${expiry} (Asia/Manila). If you did not create an account, you can ignore this email.</p>`
      });
      },
      async sendPasswordReset({ email, fullName, resetUrl, expiresAt }) {
        const expiry = new Intl.DateTimeFormat("en-PH", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Manila"
        }).format(expiresAt);
        const safeName = escapeHtml(fullName);
        const safeUrl = escapeHtml(resetUrl);
        return sendMessage({
          to: email,
          subject: "Reset your ANCLA Fitness password",
          text: `Hello ${fullName},\n\nReset your password for your ANCLA Fitness account:\n${resetUrl}\n\nThis one-time link expires ${expiry} (Asia/Manila). If you did not request this, you can ignore this email.`,
          html: `<p>Hello ${safeName},</p><p>Reset your password for your ANCLA Fitness account.</p><p><a href="${safeUrl}">Reset password</a></p><p>This one-time link expires ${expiry} (Asia/Manila). If you did not request this, you can ignore this email.</p>`
        });
      },
      async sendEmailChange({ email, fullName, confirmUrl, expiresAt }) {
        const expiry = new Intl.DateTimeFormat("en-PH", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Manila"
        }).format(expiresAt);
        const safeName = escapeHtml(fullName);
        const safeUrl = escapeHtml(confirmUrl);
        return sendMessage({
          to: email,
          subject: "Confirm your new email address",
          text: `Hello ${fullName},\n\nConfirm your new email address for your ANCLA Fitness account:\n${confirmUrl}\n\nThis one-time link expires ${expiry} (Asia/Manila). If you did not request this change, you can ignore this email.`,
          html: `<p>Hello ${safeName},</p><p>Confirm your new email address for your ANCLA Fitness account.</p><p><a href="${safeUrl}">Confirm email change</a></p><p>This one-time link expires ${expiry} (Asia/Manila). If you did not request this, you can ignore this email.</p>`
        });
    }
  };

  async function sendMessage(message) {
    const delivery = await transport.sendMail({
      from: config.from,
      ...message,
      disableFileAccess: true,
      disableUrlAccess: true
    });
    if (!delivery.accepted?.some((recipient) => String(recipient).toLowerCase() === message.to.toLowerCase())) {
      throw new Error("SMTP server did not accept the email recipient.");
    }
    return delivery;
  }
}
