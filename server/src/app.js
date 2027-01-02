import cors from "cors";
import MongoStore from "connect-mongo";
import express from "express";
import { rateLimit } from "express-rate-limit";
import session from "express-session";
import helmet from "helmet";
import authRoutes from "./modules/auth/auth.routes.js";
import { createEmailVerificationRoutes } from "./modules/auth/emailVerification.routes.js";
import { createPasswordResetRoutes } from "./modules/auth/passwordReset.routes.js";
import { createEmailChangeRoutes } from "./modules/auth/emailChange.routes.js";
import { createGoogleAuthRoutes } from "./modules/auth/googleAuth.routes.js";
import { adminMembershipPlanRoutes, publicMembershipPlanRoutes } from "./modules/memberships/membershipPlan.routes.js";
import adminSubscriptionRoutes from "./modules/memberships/subscription.admin.routes.js";
import { createAttendanceRoutes } from "./modules/attendance/attendance.routes.js";
import { createAccountingRoutes } from "./modules/accounting/accounting.routes.js";
import { createAnalyticsRoutes } from "./modules/analytics/analytics.routes.js";
import { createAccountingReportRoutes } from "./modules/accounting/reports.routes.js";
import { createAdminMemberRoutes } from "./modules/memberships/member.admin.routes.js";
import { createEmailService } from "./modules/auth/email.service.js";
import dailyPassRoutes from "./modules/payments/dailyPass.routes.js";
import { memberSubscriptionRoutes, adminPaymentRoutes } from "./modules/payments/payment.routes.js";
import { memberPaymentMethodRoutes, adminPaymentMethodRoutes } from "./modules/payments/paymentMethod.routes.js";
import { createAnnouncementRoutes } from "./modules/announcements/announcements.routes.js";

export function createApp(config) {
  const app = express();
  const emailService = createEmailService(config.email, undefined, config.dnsServers);
  const attendanceRoutes = createAttendanceRoutes(config.sessionSecret);
  const announcementRoutes = createAnnouncementRoutes();
  const cookieOptions = {
    httpOnly: true,
    secure: config.nodeEnv === "production",
    sameSite: "strict",
    maxAge: 8 * 60 * 60 * 1000,
    path: "/"
  };

  if (config.nodeEnv === "production") app.set("trust proxy", 1);

    const globalLimiter = rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } }
    });

    app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"]
        }
      },
      xssFilter: true,
      noSniff: true,
      hidePoweredBy: true,
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
      }
    }));
  app.use(cors({
    origin: config.clientOrigin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"]
  }));
    app.use(globalLimiter);
  app.use(express.json({ limit: "20kb" }));
  app.use((req, res, next) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      const origin = req.get("origin");
      if (origin !== config.clientOrigin) {
        return res.status(403).json({ error: { code: "ORIGIN_REJECTED", message: "Request origin is not allowed." } });
      }
    }
    return next();
  });
  app.use((req, res, next) => {
      console.log("BEFORE SESSION:", req.method, req.path);
      next();
    });
    app.use(session({
    name: "ancla.sid",
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: config.mongoUri,
      collectionName: "sessions",
      ttl: 8 * 60 * 60
    }),
    cookie: cookieOptions
  }));

  app.get("/api/v1/health", (req, res) => res.json({ status: "ok" }));
    app.use("/api/v1/auth", authRoutes);
    app.use("/api/v1/auth", createEmailVerificationRoutes({
      clientOrigin: config.clientOrigin,
      emailService
    }));
    app.use("/api/v1/auth", createPasswordResetRoutes({
      clientOrigin: config.clientOrigin,
      emailService
    }));
        app.use("/api/v1/auth", createGoogleAuthRoutes({
          clientOrigin: config.clientOrigin,
          googleConfig: config.google
        }));
        app.use("/api/v1/auth", createEmailChangeRoutes({
          clientOrigin: config.clientOrigin,
          emailService
        }));
  app.use("/api/v1/membership-plans", publicMembershipPlanRoutes);
  app.use("/api/v1/announcements", announcementRoutes.publicRouter);
  app.use("/api/v1/admin/announcements", announcementRoutes.adminRouter);
  app.use("/api/v1/admin/membership-plans", adminMembershipPlanRoutes);
  app.use("/api/v1/admin/subscriptions", adminSubscriptionRoutes);
  app.use("/api/v1/admin/members", createAdminMemberRoutes());
  app.use("/api/v1/admin/daily-passes", dailyPassRoutes);
  app.use("/api/v1/attendance", attendanceRoutes.memberRouter);
  app.use("/api/v1/admin/attendance", attendanceRoutes.adminRouter);
  app.use("/api/v1/admin/accounting/reports", createAccountingReportRoutes());
  app.use("/api/v1/admin/accounting", createAccountingRoutes(config));
  app.use("/api/v1/admin/analytics", createAnalyticsRoutes(config));
  app.use("/api/v1/payment-methods", memberPaymentMethodRoutes);
  app.use("/api/v1/admin/payment-methods", adminPaymentMethodRoutes);
  app.use("/api/v1/subscriptions", memberSubscriptionRoutes);
  app.use("/api/v1/admin/payments", adminPaymentRoutes);
  app.use((req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error("Request failed.", error);
    return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } });
  });

  return app;
}
