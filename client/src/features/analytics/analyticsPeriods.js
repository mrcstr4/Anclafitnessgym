const DAY_MS = 24 * 60 * 60 * 1000;

export function manilaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateKeyToDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError("Dates must use YYYY-MM-DD.");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Provide a valid calendar date.");
  }
  return date;
}

function dateToKey(date) {
  return date.toISOString().slice(0, 10);
}

export function getPresetDateRange(preset, today = manilaDateKey()) {
  const todayDate = dateKeyToDate(today);
  const [year, month] = today.split("-").map(Number);
  if (preset === "month-to-date") {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (preset === "previous-month") {
    const from = new Date(Date.UTC(year, month - 2, 1));
    const to = new Date(Date.UTC(year, month - 1, 0));
    return { from: dateToKey(from), to: dateToKey(to) };
  }
  if (preset === "last-90-days") {
    const from = new Date(todayDate.getTime() - 89 * DAY_MS);
    return { from: dateToKey(from), to: today };
  }
  if (preset === "last-6-months") {
    const from = new Date(Date.UTC(year, month - 1 - 5, 1));
    return { from: dateToKey(from), to: today };
  }
  if (preset === "year-to-date") {
    return { from: `${year}-01-01`, to: today };
  }
  throw new RangeError("Choose a supported analytics period.");
}

export function getPreviousPeriodRange({ from, to }) {
  const start = dateKeyToDate(from);
  const end = dateKeyToDate(to);
  if (start > end) throw new RangeError("The start date must be on or before the end date.");
  const dayCount = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
  const previousTo = new Date(start.getTime() - DAY_MS);
  const previousFrom = new Date(previousTo.getTime() - (dayCount - 1) * DAY_MS);
  return { from: dateToKey(previousFrom), to: dateToKey(previousTo) };
}
