import mongoose from "mongoose";
import { getConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { Payment } from "../models/Payment.js";
import { Subscription } from "../models/Subscription.js";
import { postOperationalRevenue } from "../modules/accounting/revenuePosting.service.js";

async function backfillPaidMemberships() {
  if (!process.argv.includes("--confirm-existing-payments")) {
    throw new Error("Pass --confirm-existing-payments to post existing paid membership records to the ledger.");
  }
  const config = getConfig();
  if (!["development", "test"].includes(config.nodeEnv)) {
    throw new Error("Existing membership payments may only be backfilled when NODE_ENV is development or test.");
  }
  await connectDatabase(config.mongoUri, config.dnsServers);

  const payments = await Payment.find({ status: "paid" })
    .populate({ path: "subscriptionId", select: "planSnapshot startsAt", model: Subscription })
    .sort({ verifiedAt: 1, createdAt: 1 });
  for (const payment of payments) {
    const entryDate = payment.verifiedAt || payment.subscriptionId?.startsAt || payment.updatedAt || payment.createdAt;
    const session = await Payment.startSession();
    try {
      await session.withTransaction(async () => {
        await postOperationalRevenue({
          amountCents: payment.amountCents,
          entryDate,
          methodName: payment.paymentMethodName,
          memo: `${payment.subscriptionId?.planSnapshot?.name || "Membership"} payment`,
          recordedBy: payment.verifiedBy,
          source: "payment",
          sourceKey: `membership-payment:${payment._id}`,
          record: payment,
          session
        });
      });
    } finally {
      await session.endSession();
    }
  }
  return payments.length;
}

backfillPaidMemberships()
  .then((count) => {
    console.info(`Backfilled ${count} paid membership payment(s) into the operational ledger.`);
  })
  .catch((error) => {
    console.error(`Could not backfill paid membership payments (${error.name || "Error"}). Check development database configuration.`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
