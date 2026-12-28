import { AccountingValidationError } from "../accounting/accounting.validation.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BUSINESS_TIME_ZONE = "Asia/Manila";

function manilaDateParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function toDateKey({ year, month, day }) {
  return `${year}-${month}-${day}`;
}

function shiftMonth(dateKey, offset) {
  const [year, month] = dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1));
  return shifted.toISOString().slice(0, 7) + "-01";
}

function parseDateKey(value, field) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new AccountingValidationError(`${field} must use YYYY-MM-DD.`);
  }
  const calendarDate = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) {
    throw new AccountingValidationError(`${field} is not a valid calendar date.`);
  }
  return value;
}

export function validateFinancialQuery(query, now = new Date()) {
  const dataset = query.dataset === undefined ? "operational" : query.dataset;
  if (dataset !== "operational" && dataset !== "demo") {
    throw new AccountingValidationError("Dataset must be operational or demo.");
  }

  const today = toDateKey(manilaDateParts(now));
  const defaultFrom = shiftMonth(`${today.slice(0, 7)}-01`, -5);
  const from = query.from === undefined ? defaultFrom : parseDateKey(query.from, "Start date");
  const to = query.to === undefined ? today : parseDateKey(query.to, "End date");
  if (from > to) throw new AccountingValidationError("Start date must be on or before end date.");

  const firstMonth = from.slice(0, 7);
  const lastMonth = to.slice(0, 7);
  const [firstYear, firstMonthNumber] = firstMonth.split("-").map(Number);
  const [lastYear, lastMonthNumber] = lastMonth.split("-").map(Number);
  const monthCount = (lastYear - firstYear) * 12 + lastMonthNumber - firstMonthNumber + 1;
  if (monthCount > 36) {
    throw new AccountingValidationError("Date range cannot exceed 36 calendar months.");
  }

  const startAt = new Date(`${from}T00:00:00+08:00`);
  const endBefore = new Date(`${to}T00:00:00+08:00`);
  endBefore.setUTCDate(endBefore.getUTCDate() + 1);
  return { dataset, from, to, startAt, endBefore };
}

export function createMonthBuckets(from, to) {
  const buckets = [];
  let month = from.slice(0, 7);
  const finalMonth = to.slice(0, 7);
  while (month <= finalMonth) {
    const [year, monthNumber] = month.split("-").map(Number);
    const dateForLabel = new Date(Date.UTC(year, monthNumber - 1, 15, 12));
    buckets.push({
      month,
      label: new Intl.DateTimeFormat("en-PH", {
        month: "short",
        year: "numeric",
        timeZone: BUSINESS_TIME_ZONE
      }).format(dateForLabel)
    });
    month = shiftMonth(`${month}-01`, 1).slice(0, 7);
  }
  return buckets;
}
