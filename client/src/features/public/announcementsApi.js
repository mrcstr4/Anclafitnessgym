async function request(path, options = {}) {
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Could not load announcements.");
  }
  return payload;
}

export function getPublicAnnouncements() {
  return request("/announcements", { cache: "no-store" });
}

export function getAdminAnnouncements() {
  return request("/admin/announcements", { cache: "no-store" });
}

export function createAnnouncement(announcement) {
  return request("/admin/announcements", {
    method: "POST",
    body: JSON.stringify(announcement)
  });
}

export function updateAnnouncement(announcementId, changes) {
  return request(`/admin/announcements/${encodeURIComponent(announcementId)}`, {
    method: "PATCH",
    body: JSON.stringify(changes)
  });
}
