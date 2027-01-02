import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  createAnnouncement,
  getAdminAnnouncements,
  updateAnnouncement
} from "./announcementsApi.js";

function localDateTimeValue(value = new Date()) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila"
  }).format(new Date(value));
}

const emptyForm = {
  title: "",
  message: "",
  type: "announcement",
  displayStartAt: localDateTimeValue(),
  displayEndAt: "",
  status: "draft"
};

export default function AdminAnnouncementsPage() {
  const { logout } = useAuth();
  const [announcements, setAnnouncements] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAnnouncements = useCallback(async () => {
    setError("");
    try {
      const result = await getAdminAnnouncements();
      setAnnouncements(result.announcements);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  function resetForm() {
    setEditingId("");
    setForm({ ...emptyForm, displayStartAt: localDateTimeValue() });
  }

  function editAnnouncement(announcement) {
    setEditingId(announcement.id);
    setForm({
      title: announcement.title,
      message: announcement.message,
      type: announcement.type,
      displayStartAt: localDateTimeValue(announcement.displayStartAt),
      displayEndAt: announcement.displayEndAt ? localDateTimeValue(announcement.displayEndAt) : "",
      status: announcement.status
    });
    setError("");
    setNotice("");
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const values = {
      ...form,
      displayStartAt: new Date(form.displayStartAt).toISOString(),
      displayEndAt: form.displayEndAt ? new Date(form.displayEndAt).toISOString() : null
    };
    try {
      const result = editingId
        ? await updateAnnouncement(editingId, values)
        : await createAnnouncement(values);
      setAnnouncements((current) => editingId
        ? current.map((item) => item.id === result.announcement.id ? result.announcement : item)
        : [result.announcement, ...current]);
      setNotice(editingId ? "Announcement updated." : "Announcement created.");
      resetForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(announcement, status) {
    setError("");
    setNotice("");
    setUpdatingId(announcement.id);
    try {
      const result = await updateAnnouncement(announcement.id, { status });
      setAnnouncements((current) => current.map((item) => (
        item.id === announcement.id ? result.announcement : item
      )));
      setNotice(status === "published" ? "Announcement published." : status === "archived" ? "Announcement archived." : "Announcement moved to draft.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdatingId("");
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Admin navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/announcements">Public announcements</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · PUBLIC SITE</p>
        <h1>Announcements</h1>
        <p className="plans-intro">Publish owner-approved announcements, promotions, and closure notices. Drafts and archived items stay private.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}

        <div className="admin-plans-layout">
          <form className="plan-editor" onSubmit={submit}>
            <div className="section-heading">
              <h2>{editingId ? "Edit announcement" : "Create announcement"}</h2>
              {editingId && <button className="text-button" onClick={resetForm} type="button">Cancel edit</button>}
            </div>
            <label>
              Title
              <input maxLength="120" onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))} required value={form.title} />
            </label>
            <label>
              Message
              <textarea maxLength="2000" onChange={(event) => setForm((value) => ({ ...value, message: event.target.value }))} required rows="5" value={form.message} />
              <span className="field-note">Use confirmed gym information only.</span>
            </label>
            <label>
              Notice type
              <select onChange={(event) => setForm((value) => ({ ...value, type: event.target.value }))} value={form.type}>
                <option value="announcement">Announcement</option>
                <option value="promotion">Promotion</option>
                <option value="closure">Closure</option>
              </select>
            </label>
            <div className="announcement-date-fields">
              <label>
                Display from
                <input onChange={(event) => setForm((value) => ({ ...value, displayStartAt: event.target.value }))} required type="datetime-local" value={form.displayStartAt} />
              </label>
              <label>
                Display until (optional)
                <input onChange={(event) => setForm((value) => ({ ...value, displayEndAt: event.target.value }))} type="datetime-local" value={form.displayEndAt} />
              </label>
            </div>
            <label>
              Status
              <select onChange={(event) => setForm((value) => ({ ...value, status: event.target.value }))} value={form.status}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <button className="button button-accent button-large submit-button" disabled={saving} type="submit">
              {saving ? "Saving…" : editingId ? "Save changes" : "Create announcement"}
            </button>
          </form>

          <section className="plan-list" aria-labelledby="announcement-list-heading">
            <div className="section-heading">
              <h2 id="announcement-list-heading">All notices</h2>
              <button className="text-button" onClick={loadAnnouncements} type="button">Refresh</button>
            </div>
            {loading && <p className="plans-message" role="status">Loading announcements…</p>}
            {!loading && announcements.length === 0 && <p className="plans-message">No notices created yet.</p>}
            <div className="admin-plan-items">
              {announcements.map((announcement) => (
                <article className="admin-plan-item" key={announcement.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <h3>{announcement.title}</h3>
                      <span className={`plan-status status-${announcement.status}`}>{announcement.status}</span>
                    </div>
                    <p className="announcement-admin-type">{announcement.type} · From {formatDate(announcement.displayStartAt)}</p>
                    {announcement.displayEndAt && <p className="announcement-admin-type">Until {formatDate(announcement.displayEndAt)}</p>}
                    <p className="announcement-admin-message">{announcement.message}</p>
                  </div>
                  <div className="plan-item-actions">
                    <button className="text-button" onClick={() => editAnnouncement(announcement)} type="button">Edit</button>
                    {announcement.status !== "published" && (
                      <button className="text-button" disabled={updatingId === announcement.id} onClick={() => changeStatus(announcement, "published")} type="button">Publish</button>
                    )}
                    {announcement.status !== "archived" && (
                      <button className="text-button" disabled={updatingId === announcement.id} onClick={() => changeStatus(announcement, "archived")} type="button">Archive</button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
