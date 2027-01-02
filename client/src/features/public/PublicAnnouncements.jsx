import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getPublicAnnouncements } from "./announcementsApi.js";

const typeLabels = {
  announcement: "Announcement",
  promotion: "Promotion",
  closure: "Closure notice"
};

function dateLabel(value) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeZone: "Asia/Manila"
  }).format(new Date(value));
}

function AnnouncementCards({ announcements }) {
  return (
    <div className="public-announcement-list">
      {announcements.map((announcement) => (
        <article className={`public-announcement announcement-${announcement.type}`} key={announcement.id}>
          <div className="public-announcement-heading">
            <span className="announcement-type">{typeLabels[announcement.type]}</span>
            <span className="announcement-dates">
              {dateLabel(announcement.displayStartAt)}
              {announcement.displayEndAt && ` – ${dateLabel(announcement.displayEndAt)}`}
            </span>
          </div>
          <h3>{announcement.title}</h3>
          <p>{announcement.message}</p>
        </article>
      ))}
    </div>
  );
}

export function PublicAnnouncementBanner() {
  const [announcements, setAnnouncements] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getPublicAnnouncements()
      .then((result) => {
        if (active) setAnnouncements(result.announcements);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return <p className="public-announcement-error" role="alert">Announcements could not load: {error}</p>;
  }
  if (!announcements.length) return null;

  return (
    <section className="public-announcement-banner" aria-labelledby="latest-announcements-heading">
      <div className="public-announcement-banner-heading">
        <p className="eyebrow">FROM THE GYM</p>
        <h2 id="latest-announcements-heading">News &amp; notices</h2>
      </div>
      <AnnouncementCards announcements={announcements.slice(0, 3)} />
    </section>
  );
}

export default function PublicAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getPublicAnnouncements()
      .then((result) => {
        if (active) setAnnouncements(result.announcements);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Public navigation">
          <Link className="button button-quiet" to="/plans">Plans</Link>
          <Link className="button button-quiet" to="/faq">FAQ</Link>
          <Link className="button button-quiet" to="/contact">Contact</Link>
        </nav>
      </header>
      <main className="public-announcements-page">
        <p className="eyebrow">ANCLA FITNESS GYM</p>
        <h1>News &amp; notices</h1>
        <p className="plans-intro">Updates, promotions, and schedule notices from the gym.</p>
        {loading && <p className="plans-message" role="status">Loading announcements…</p>}
        {error && <p className="plans-error" role="alert">Announcements could not load: {error}</p>}
        {!loading && !error && announcements.length === 0 && (
          <p className="plans-message">There are no current announcements. Check back soon.</p>
        )}
        {!loading && !error && <AnnouncementCards announcements={announcements} />}
      </main>
    </div>
  );
}
