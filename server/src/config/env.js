import dotenv from "dotenv";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

function parseOptionalPhpCents(value, envName) {
  if (value === undefined || value.trim() === "") return null;
  const normalized = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`${envName} must be a positive PHP amount with at most two decimal places.`);
  }
  const [wholePesos, centavos = ""] = normalized.split(".");
  const cents = Number(wholePesos) * 100 + Number(centavos.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error(`${envName} must be a positive PHP amount within the supported range.`);
  }
  return cents;
}

function parseOptionalEmailConfig(env) {
  const emailKeys = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_SECURE", "EMAIL_FROM"];
  if (!emailKeys.some((key) => env[key]?.trim())) return null;

  const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"];
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length) {
    throw new Error(`Email delivery requires: ${missing.join(", ")}.`);
  }

  const port = Number.parseInt(env.SMTP_PORT || "587", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be an integer between 1 and 65535.");
  }

  const secureValue = env.SMTP_SECURE?.trim().toLowerCase();
  if (secureValue && !["true", "false"].includes(secureValue)) {
    throw new Error("SMTP_SECURE must be true or false.");
  }
  const from = env.EMAIL_FROM.trim();
  if (from.length > 254 || /[\r\n]/.test(from)) {
    throw new Error("EMAIL_FROM must be a valid single-line sender address.");
  }

  return {
    from,
    host: env.SMTP_HOST.trim(),
    password: env.SMTP_PASSWORD,
    port,
    secure: secureValue ? secureValue === "true" : port === 465,
    user: env.SMTP_USER.trim()
  };
}

function parseOptionalGoogleConfig(env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new Error("Google Sign-In requires both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
  }
  return { clientId, clientSecret };
}

export function getConfig(env = process.env) {
  const required = ["MONGODB_URI", "SESSION_SECRET", "CLIENT_ORIGIN"];
  const missing = required.filter((key) => !env[key]);

  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

  if (env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }

  let clientOrigin;
  try {
    clientOrigin = new URL(env.CLIENT_ORIGIN).origin;
  } catch {
    throw new Error("CLIENT_ORIGIN must be a valid absolute URL.");
  }

  const port = Number.parseInt(env.PORT || "4000", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const dnsServers = env.DNS_SERVERS
    ? env.DNS_SERVERS.split(",").map((server) => server.trim()).filter(Boolean)
    : [];
  if (dnsServers.some((server) => isIP(server) === 0)) {
    throw new Error("DNS_SERVERS must contain comma-separated IPv4 or IPv6 addresses.");
  }

  const roiInvestedCapitalCents = parseOptionalPhpCents(
    env.ROI_INVESTED_CAPITAL_PHP,
    "ROI_INVESTED_CAPITAL_PHP"
  );

  return {
    clientOrigin,
    dnsServers,
    mongoUri: env.MONGODB_URI,
    nodeEnv: env.NODE_ENV || "development",
    port,
    email: parseOptionalEmailConfig(env),
    google: parseOptionalGoogleConfig(env),
    roiInvestedCapitalCents,
    sessionSecret: env.SESSION_SECRET
  };
}
