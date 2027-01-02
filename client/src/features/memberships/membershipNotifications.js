const manilaDateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "numeric",
  day: "numeric"
});

function manilaDayNumber(date) {
  const parts = Object.fromEntries(
    manilaDateParts.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  );
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000);
}

export function getMembershipExpiryReminders(subscriptions, now = new Date()) {
  const today = manilaDayNumber(now);
  return subscriptions
    .filter((subscription) => subscription.status === "active" && subscription.expiresAt)
    .map((subscription) => ({
      subscription,
      daysRemaining: manilaDayNumber(new Date(subscription.expiresAt)) - today
    }))
    .filter(({ daysRemaining }) => daysRemaining >= 0 && daysRemaining <= 7);
}
