import { ChartOfAccount } from "../../models/ChartOfAccount.js";
import { JournalEntry } from "../../models/JournalEntry.js";
import { REVENUE_SYSTEM_ACCOUNTS } from "./accounting.defaults.js";
import { assertAndTouchOpenAccountingPeriod } from "./accountingPeriod.service.js";

function isCashPayment(methodName) {
  return String(methodName).trim().toLowerCase() === "cash";
}

async function findOrCreateSystemAccount(definition, session) {
  const options = { upsert: true, returnDocument: "after", setDefaultsOnInsert: true };
  if (session) options.session = session;
  const account = await ChartOfAccount.findOneAndUpdate(
    { dataset: "operational", code: definition.code },
    { $setOnInsert: { ...definition, dataset: "operational" } },
    options
  );
  if (!account || account.type !== definition.type || !account.isActive) {
    throw new Error(`Accounting system account ${definition.code} is unavailable or has the wrong type.`);
  }
  return account;
}

async function findEntry(sourceKey, session) {
  const query = JournalEntry.findOne({ dataset: "operational", sourceKey });
  if (session) query.session(session);
  return query;
}

async function linkJournalEntry(record, entry, session) {
  if (!record || record.journalEntryId?.toString() === entry._id.toString()) return;
  record.journalEntryId = entry._id;
  if (session) await record.save({ session });
  else await record.save();
}

export async function postOperationalRevenue({
  amountCents,
  entryDate,
  methodName,
  memo,
  recordedBy,
  source,
  sourceKey,
  record,
  session
}) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new TypeError("Revenue postings require a positive whole-centavo amount.");
  }
  if (!["payment", "daily_pass"].includes(source)) {
    throw new TypeError("Revenue posting source is not supported.");
  }

  const existing = await findEntry(sourceKey, session);
  if (existing) {
    const total = existing.lines.reduce((sum, line) => sum + line.debitCents, 0);
    if (total !== amountCents || existing.source !== source) {
      throw new Error("An existing journal entry does not match the confirmed revenue source.");
    }
    await linkJournalEntry(record, existing, session);
    return existing;
  }

  const debitAccountDefinition = isCashPayment(methodName) ? REVENUE_SYSTEM_ACCOUNTS.cash : REVENUE_SYSTEM_ACCOUNTS.electronic;
  const revenueAccountDefinition = source === "payment"
    ? REVENUE_SYSTEM_ACCOUNTS.membershipRevenue
    : REVENUE_SYSTEM_ACCOUNTS.dailyPassRevenue;
  await assertAndTouchOpenAccountingPeriod(entryDate, session);
  const debitAccount = await findOrCreateSystemAccount(debitAccountDefinition, session);
  const revenueAccount = await findOrCreateSystemAccount(revenueAccountDefinition, session);
  const entryDetails = {
    dataset: "operational",
    source,
    sourceKey,
    status: "posted",
    entryDate,
    postedAt: entryDate,
    memo,
    createdBy: recordedBy || null,
    postedBy: recordedBy || null,
    lines: [
      { accountId: debitAccount._id, debitCents: amountCents, creditCents: 0 },
      { accountId: revenueAccount._id, debitCents: 0, creditCents: amountCents }
    ]
  };
  const [entry] = await JournalEntry.create(
    [entryDetails],
    session ? { session } : {}
  );
  await linkJournalEntry(record, entry, session);
  return entry;
}
