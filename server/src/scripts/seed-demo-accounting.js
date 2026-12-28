import mongoose from "mongoose";
import { getConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { ChartOfAccount } from "../models/ChartOfAccount.js";
import { JournalEntry } from "../models/JournalEntry.js";
import {
  buildDemoJournalEntries,
  DEMO_ACCOUNT_DEFINITIONS
} from "../modules/accounting/demoAccountingData.js";

async function seedDemoAccounting() {
  if (!process.argv.includes("--confirm-demo-data")) {
    throw new Error("Pass --confirm-demo-data to add clearly labeled sample records to the development database.");
  }

  const config = getConfig();
  if (!["development", "test"].includes(config.nodeEnv)) {
    throw new Error("Demo accounting data may only be seeded when NODE_ENV is development or test.");
  }
  await connectDatabase(config.mongoUri, config.dnsServers);

  await ChartOfAccount.bulkWrite(DEMO_ACCOUNT_DEFINITIONS.map((account) => ({
    updateOne: {
      filter: { dataset: "demo", code: account.code },
      update: { $setOnInsert: { ...account, dataset: "demo" } },
      upsert: true
    }
  })));
  const accounts = await ChartOfAccount.find({ dataset: "demo" }).select("_id code").lean();
  const accountIds = Object.fromEntries(accounts.map((account) => [account.code, account._id]));
  const entries = buildDemoJournalEntries(accountIds);
  await JournalEntry.bulkWrite(entries.map((entry) => ({
    updateOne: {
      filter: { dataset: "demo", sourceKey: entry.sourceKey },
      update: { $setOnInsert: entry },
      upsert: true
    }
  })));

  return { accountCount: DEMO_ACCOUNT_DEFINITIONS.length, entryCount: entries.length };
}

seedDemoAccounting()
  .then(({ accountCount, entryCount }) => {
    console.info(`Confirmed ${accountCount} demo accounts and ${entryCount} sample journal entries in the development database.`);
  })
  .catch((error) => {
    console.error(`Could not seed demo accounting data (${error.name || "Error"}). Check development database configuration.`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
