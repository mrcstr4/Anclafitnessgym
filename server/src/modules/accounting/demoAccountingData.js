const BUSINESS_TIME_ZONE = "Asia/Manila";

export const DEMO_ACCOUNT_DEFINITIONS = [
  { code: "1010", name: "Cash on Hand", type: "asset", description: "Illustrative demo cash account." },
  { code: "3010", name: "Owner Capital", type: "equity", description: "Illustrative demo capital contribution." },
  { code: "4010", name: "Membership Revenue", type: "revenue", description: "Illustrative demo revenue entries." },
  { code: "5010", name: "Rent Expense", type: "expense", description: "Illustrative demo rent entries." },
  { code: "5020", name: "Utilities Expense", type: "expense", description: "Illustrative demo utility entries." },
  { code: "5030", name: "Equipment Maintenance", type: "expense", description: "Illustrative demo maintenance entries." }
];

function getManilaYearMonth(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return { year: Number(values.year), month: Number(values.month) };
}

function monthAtOffset(year, month, offset) {
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return date.toISOString().slice(0, 7);
}

function makeEntry({ month, key, memo, entryDate, lines }) {
  return {
    dataset: "demo",
    source: "demo",
    sourceKey: `demo-${month}-${key}`,
    status: "posted",
    entryDate,
    postedAt: entryDate,
    memo: `DEMO — ${memo}`,
    lines: lines.map((line) => ({
      ...line,
      debitCents: line.debitCents || 0,
      creditCents: line.creditCents || 0
    }))
  };
}

export function buildDemoJournalEntries(accountIds, now = new Date()) {
  const requiredCodes = DEMO_ACCOUNT_DEFINITIONS.map(({ code }) => code);
  if (requiredCodes.some((code) => !accountIds[code])) {
    throw new Error("All demo chart-of-account IDs are required to build sample entries.");
  }

  const { year, month } = getManilaYearMonth(now);
  const revenueByMonth = [5_200_000, 5_600_000, 6_100_000, 6_400_000, 7_000_000, 7_400_000];
  const utilitiesByMonth = [365_000, 390_000, 410_000, 430_000, 455_000, 480_000];
  const entries = [];

  for (let offset = -5; offset <= 0; offset += 1) {
    const monthKey = monthAtOffset(year, month, offset);
    const entryDate = new Date(`${monthKey}-10T10:00:00+08:00`);
    const periodIndex = offset + 5;
    entries.push(makeEntry({
      month: monthKey,
      key: "membership-revenue",
      memo: `sample membership revenue for ${monthKey}`,
      entryDate,
      lines: [
        { accountId: accountIds["1010"], debitCents: revenueByMonth[periodIndex] },
        { accountId: accountIds["4010"], creditCents: revenueByMonth[periodIndex] }
      ]
    }));
    entries.push(makeEntry({
      month: monthKey,
      key: "rent-expense",
      memo: `sample rent expense for ${monthKey}`,
      entryDate,
      lines: [
        { accountId: accountIds["5010"], debitCents: 1_800_000 },
        { accountId: accountIds["1010"], creditCents: 1_800_000 }
      ]
    }));
    entries.push(makeEntry({
      month: monthKey,
      key: "utilities-expense",
      memo: `sample utilities expense for ${monthKey}`,
      entryDate,
      lines: [
        { accountId: accountIds["5020"], debitCents: utilitiesByMonth[periodIndex] },
        { accountId: accountIds["1010"], creditCents: utilitiesByMonth[periodIndex] }
      ]
    }));
    if (periodIndex % 2 === 0) {
      entries.push(makeEntry({
        month: monthKey,
        key: "maintenance-expense",
        memo: `sample equipment maintenance for ${monthKey}`,
        entryDate,
        lines: [
          { accountId: accountIds["5030"], debitCents: 240_000 },
          { accountId: accountIds["1010"], creditCents: 240_000 }
        ]
      }));
    }
  }

  const firstMonth = monthAtOffset(year, month, -5);
  const capitalDate = new Date(`${firstMonth}-02T10:00:00+08:00`);
  entries.push(makeEntry({
    month: firstMonth,
    key: "capital-contribution",
    memo: "sample owner capital contribution; not revenue",
    entryDate: capitalDate,
    lines: [
      { accountId: accountIds["1010"], debitCents: 20_000_000 },
      { accountId: accountIds["3010"], creditCents: 20_000_000 }
    ]
  }));
  return entries;
}
