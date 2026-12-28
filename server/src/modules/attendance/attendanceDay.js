const MANILA_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

// The Philippines stays at UTC+8 year-round, so local midnight is a fixed offset.
export function getManilaDayStart(now) {
  return new Date(`${MANILA_DAY_FORMATTER.format(now)}T00:00:00+08:00`);
}

export function getManilaDayKey(now) {
  const parts = MANILA_DAY_FORMATTER.formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
