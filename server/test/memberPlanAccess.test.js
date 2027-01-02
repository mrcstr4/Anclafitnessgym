import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { User } from "../src/models/User.js";
import { Subscription } from "../src/models/Subscription.js";
import { Payment } from "../src/models/Payment.js";
import { DailyPassSale } from "../src/models/DailyPassSale.js";
import {
  adminPaymentRoutes,
  memberSubscriptionRoutes
} from "../src/modules/payments/payment.routes.js";
import dailyPassRoutes from "../src/modules/payments/dailyPass.routes.js";
import { createAdminMemberRoutes } from "../src/modules/memberships/member.admin.routes.js";

async function startAccessTestServer() {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    status: "active",
    emailVerificationRequired: false
  };
  const member = {
    _id: new mongoose.Types.ObjectId(),
    role: "member",
    status: "active",
    emailVerificationRequired: false
  };
  const users = new Map([
    [admin._id.toString(), admin],
    [member._id.toString(), member]
  ]);
  const originalFindById = User.findById;
  User.findById = async (id) => users.get(id.toString());

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = { userId: req.get("x-test-user") || null };
    next();
  });
  app.use("/subscriptions", memberSubscriptionRoutes);
  app.use("/admin/payments", adminPaymentRoutes);
  app.use("/admin/daily-passes", dailyPassRoutes);
  app.use("/admin/members", createAdminMemberRoutes());
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    admin,
    member,
    url: `http://127.0.0.1:${server.address().port}`,
    cleanup: async () => {
      try {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      } finally {
        User.findById = originalFindById;
      }
    }
  };
}

test("member subscription history is member-only and scoped to the signed-in member", async () => {
  const server = await startAccessTestServer();
  const originalSubscriptionFind = Subscription.find;
  const originalPaymentFind = Payment.find;
  let subscriptionFilter = null;
  let paymentFilter = null;
  try {
    Subscription.find = (filter) => {
      subscriptionFilter = filter;
      return {
        sort: () => ({
          lean: async () => []
        })
      };
    };
    Payment.find = (filter) => {
      paymentFilter = filter;
      return {
        select: () => ({
          sort: () => ({
            lean: async () => []
          })
        })
      };
    };

    const anonymous = await fetch(`${server.url}/subscriptions/mine`);
    assert.equal(anonymous.status, 401);

    const adminResponse = await fetch(`${server.url}/subscriptions/mine`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(adminResponse.status, 403);
    assert.equal((await adminResponse.json()).error.code, "FORBIDDEN");

    const memberResponse = await fetch(`${server.url}/subscriptions/mine`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberResponse.status, 200);
    assert.equal(subscriptionFilter.memberId.toString(), server.member._id.toString());
    assert.equal(paymentFilter.memberId.toString(), server.member._id.toString());
  } finally {
    Subscription.find = originalSubscriptionFind;
    Payment.find = originalPaymentFind;
    await server.cleanup();
  }
});

test("member payment history exposes rejected status and the administrator note", async () => {
  const server = await startAccessTestServer();
  const originalSubscriptionFind = Subscription.find;
  const originalPaymentFind = Payment.find;
  const rejectedAt = new Date("2027-01-02T10:00:00.000Z");
  const rejectedPayment = {
    _id: new mongoose.Types.ObjectId(),
    subscriptionId: new mongoose.Types.ObjectId(),
    amountCents: 50000,
    paymentMethodName: "Cash",
    transactionReference: null,
    status: "rejected",
    verifiedAt: rejectedAt,
    verificationNote: "Please submit a clearer receipt.",
    createdAt: new Date("2027-01-02T09:00:00.000Z")
  };
  try {
    Subscription.find = () => ({
      sort: () => ({
        lean: async () => []
      })
    });
    Payment.find = () => ({
      select: () => ({
        sort: () => ({
          lean: async () => [rejectedPayment]
        })
      })
    });

    const response = await fetch(`${server.url}/subscriptions/mine`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.payments[0].status, "rejected");
    assert.equal(result.payments[0].verificationNote, "Please submit a clearer receipt.");
    assert.equal(result.payments[0].verifiedAt, rejectedAt.toISOString());
  } finally {
    Subscription.find = originalSubscriptionFind;
    Payment.find = originalPaymentFind;
    await server.cleanup();
  }
});

test("admin can review rejected payments with member and reviewer details", async () => {
  const server = await startAccessTestServer();
  const originalPaymentFind = Payment.find;
  const reviewerId = new mongoose.Types.ObjectId();
  const memberId = new mongoose.Types.ObjectId();
  const subscriptionId = new mongoose.Types.ObjectId();
  const rejectedAt = new Date("2027-01-02T10:00:00.000Z");
  const rejectedPayment = {
    _id: new mongoose.Types.ObjectId(),
    subscriptionId: {
      _id: subscriptionId,
      planSnapshot: { name: "Monthly", type: "monthly", durationCount: 1, priceCents: 50000 }
    },
    memberId: { _id: memberId, fullName: "Test Member", email: "member@example.test" },
    verifiedBy: { _id: reviewerId, fullName: "Review Admin" },
    amountCents: 50000,
    paymentMethodName: "Gcash",
    transactionReference: "TX-123",
    status: "rejected",
    verifiedAt: rejectedAt,
    verificationNote: "Payment amount does not match.",
    createdAt: new Date("2027-01-02T09:00:00.000Z")
  };
  let filter = null;
  let sort = null;
  const populatedPaths = [];
  try {
    Payment.find = (paymentFilter) => {
      filter = paymentFilter;
      const query = {
        select() {
          return this;
        },
        sort(sortValue) {
          sort = sortValue;
          return this;
        },
        populate(path) {
          populatedPaths.push(path);
          return this;
        },
        lean: async () => [rejectedPayment]
      };
      return query;
    };

    const response = await fetch(`${server.url}/admin/payments?status=rejected`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(filter.status, "rejected");
    assert.deepEqual(sort, { verifiedAt: -1, createdAt: -1 });
    assert.ok(populatedPaths.includes("verifiedBy"));
    assert.equal(result.payments[0].member.fullName, "Test Member");
    assert.deepEqual(result.payments[0].reviewedBy, {
      id: reviewerId.toString(),
      fullName: "Review Admin"
    });
    assert.equal(result.payments[0].verificationNote, "Payment amount does not match.");
    assert.equal(result.payments[0].verifiedAt, rejectedAt.toISOString());
  } finally {
    Payment.find = originalPaymentFind;
    await server.cleanup();
  }
});

test("walk-in sale validation rejects invalid input without starting a sale transaction", async () => {
  const server = await startAccessTestServer();
  const originalStartSession = DailyPassSale.startSession;
  let transactionAttempts = 0;
  try {
    DailyPassSale.startSession = () => {
      transactionAttempts += 1;
      throw new Error("No sale transaction should start for invalid input.");
    };

    const paymentMethodId = new mongoose.Types.ObjectId().toString();
    const memberId = new mongoose.Types.ObjectId().toString();
    const post = (body, user) => fetch(`${server.url}/admin/daily-passes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user ? { "x-test-user": user } : {})
      },
      body: JSON.stringify(body)
    });

    const anonymous = await post({ amountCents: 10000, paymentMethodId });
    assert.equal(anonymous.status, 401);

    const memberResponse = await post(
      { amountCents: 10000, paymentMethodId, walkInName: "Member attempt" },
      server.member._id.toString()
    );
    assert.equal(memberResponse.status, 403);

    const missingIdentity = await post(
      { amountCents: 10000, paymentMethodId },
      server.admin._id.toString()
    );
    assert.equal(missingIdentity.status, 400);
    assert.equal((await missingIdentity.json()).error.code, "INVALID_DAILY_PASS");

    const bothIdentities = await post(
      { memberId, walkInName: "Duplicate person", amountCents: 10000, paymentMethodId },
      server.admin._id.toString()
    );
    assert.equal(bothIdentities.status, 400);

    const zeroAmount = await post(
      { walkInName: "Walk-in customer", amountCents: 0, paymentMethodId },
      server.admin._id.toString()
    );
    assert.equal(zeroAmount.status, 400);

    const excessGuests = await post(
      { walkInName: "Walk-in customer", amountCents: 10000, guestCount: 51, paymentMethodId },
      server.admin._id.toString()
    );
    assert.equal(excessGuests.status, 400);

    const unsupportedField = await post(
      { walkInName: "Walk-in customer", amountCents: 10000, paymentMethodId, status: "paid" },
      server.admin._id.toString()
    );
    assert.equal(unsupportedField.status, 400);

    const oversizedName = await post(
      { walkInName: "x".repeat(121), amountCents: 10000, paymentMethodId },
      server.admin._id.toString()
    );
    assert.equal(oversizedName.status, 400);

    assert.equal(transactionAttempts, 0, "Invalid walk-in sales must not start a database transaction.");
  } finally {
    DailyPassSale.startSession = originalStartSession;
    await server.cleanup();
  }
});

test("admin member search enforces role access and search-length validation", async () => {
  const server = await startAccessTestServer();
  const originalUserFind = User.find;
  let searchFilter = null;
  try {
    User.find = (filter) => {
      searchFilter = filter;
      return {
        select: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => []
            })
          })
        })
      };
    };

    const anonymous = await fetch(`${server.url}/admin/members?search=ab`);
    assert.equal(anonymous.status, 401);

    const memberResponse = await fetch(`${server.url}/admin/members?search=ab`, {
      headers: { "x-test-user": server.member._id.toString() }
    });
    assert.equal(memberResponse.status, 403);

    const shortSearch = await fetch(`${server.url}/admin/members?search=a`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(shortSearch.status, 400);
    assert.equal((await shortSearch.json()).error.code, "INVALID_MEMBER_SEARCH");

    const validSearch = await fetch(`${server.url}/admin/members?search=ana`, {
      headers: { "x-test-user": server.admin._id.toString() }
    });
    assert.equal(validSearch.status, 200);
    assert.equal(searchFilter.role, "member");
    assert.equal(searchFilter.status, "active");
    assert.deepEqual(searchFilter.emailVerificationRequired, { $ne: true });
    assert.ok(Array.isArray(searchFilter.$or) && searchFilter.$or.length === 2);
  } finally {
    User.find = originalUserFind;
    await server.cleanup();
  }
});
