export const ATTENDANCE_QR_REFRESH_MS = 10 * 60 * 1000;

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
    const error = new Error(payload?.error?.message || "The attendance request could not be completed.");
    error.code = payload?.error?.code;
    throw error;
  }

  return payload;
}

function postToken(path, token) {
  return request(path, {
    method: "POST",
    body: JSON.stringify({ token })
  });
}

export function getMemberAttendanceQr() {
  return request("/attendance/member-qr", { cache: "no-store" });
}

export function getMyAttendance() {
  return request("/attendance/mine", { cache: "no-store" });
}

export function checkInWithGymQr(token) {
  return postToken("/attendance/check-in", token);
}

export function getAdminGymQr() {
  return request("/admin/attendance/gym-qr", { cache: "no-store" });
}

export function checkInMemberWithQr(token) {
  return postToken("/admin/attendance/check-in", token);
}

export function confirmAdminCheckIn(memberId) {
  return request("/admin/attendance/check-in/confirm", {
    method: "POST",
    body: JSON.stringify({ memberId })
  });
}

export function getAdminAttendance() {
  return request("/admin/attendance?limit=50");
}

export function getAdminAttendanceAttempts() {
  return request("/admin/attendance/attempts?limit=50", { cache: "no-store" });
}
