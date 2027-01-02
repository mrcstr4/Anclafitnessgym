import { getMembershipExpiryReminders } from "./membershipNotifications.js";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "long",
  timeZone: "Asia/Manila"
});

export default function MembershipExpiryNotices({ subscriptions }) {
  const reminders = getMembershipExpiryReminders(subscriptions);
  if (reminders.length === 0) return null;

  return (
    <section className="membership-expiry-notices" aria-label="Membership reminders">
      {reminders.map(({ subscription, daysRemaining }) => (
        <article className="membership-expiry-notice" key={subscription.id} role="status">
          <strong>
            {daysRemaining === 0
              ? "Your membership expires today."
              : `Your membership expires in ${daysRemaining} ${daysRemaining === 1 ? "day" : "days"}.`}
          </strong>
          <span>
            {subscription.plan.name} expires {dateFormatter.format(new Date(subscription.expiresAt))}. Renew early to continue without interruption.
          </span>
        </article>
      ))}
    </section>
  );
}
