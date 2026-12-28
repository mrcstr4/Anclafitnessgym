import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "../auth/AuthContext.jsx";
import QrCameraScanner from "./QrCameraScanner.jsx";
import {
  ATTENDANCE_QR_REFRESH_MS,
  checkInMemberWithQr,
  confirmAdminCheckIn,
  getAdminAttendance,
  getAdminAttendanceAttempts,
  getAdminGymQr
} from "./attendanceApi.js";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila"
});

export default function AdminAttendancePage() {
  const { logout } = useAuth();
  const [gymQr, setGymQr] = useState(null);
  const [gymQrError, setGymQrError] = useState("");
  const [attendance, setAttendance] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [scanResult, setScanResult] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [scanError, setScanError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [attemptsError, setAttemptsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const refreshGymQr = useCallback(async () => {
    try {
      const result = await getAdminGymQr();
      setGymQr(result);
      setGymQrError("");
    } catch (requestError) {
      setGymQr(null);
      setGymQrError(requestError.message);
    }
  }, []);

  const loadAttendance = useCallback(async () => {
    setHistoryError("");
    try {
      const result = await getAdminAttendance();
      setAttendance(result.attendance);
    } catch (requestError) {
      setHistoryError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAttempts = useCallback(async () => {
    setAttemptsError("");
    try {
      const result = await getAdminAttendanceAttempts();
      setAttempts(result.attempts);
    } catch (requestError) {
      setAttemptsError(requestError.message);
    }
  }, []);

  useEffect(() => {
    refreshGymQr();
    loadAttendance();
    loadAttempts();
    const qrIntervalId = window.setInterval(refreshGymQr, ATTENDANCE_QR_REFRESH_MS);
    const attendanceIntervalId = window.setInterval(loadAttendance, 15000);
    const attemptsIntervalId = window.setInterval(loadAttempts, 15000);
    return () => {
      window.clearInterval(qrIntervalId);
      window.clearInterval(attendanceIntervalId);
      window.clearInterval(attemptsIntervalId);
    };
  }, [loadAttendance, loadAttempts, refreshGymQr]);

  const scanMemberQr = useCallback(async (token) => {
    setScanError("");
    setScanResult(null);
    setScanning(true);
    try {
      const result = await checkInMemberWithQr(token);
      setScanResult(result);
      if (!result.requiresConfirmation) {
        await Promise.all([loadAttendance(), loadAttempts()]);
      }
    } catch (requestError) {
      setScanError(requestError.message);
    } finally {
      setScanning(false);
    }
  }, [loadAttendance, loadAttempts]);

  const confirmEntry = useCallback(async () => {
    if (!scanResult?.member?.id) return;
    setConfirming(true);
    setScanError("");
    try {
      const result = await confirmAdminCheckIn(scanResult.member.id);
      setScanResult(result);
      await Promise.all([loadAttendance(), loadAttempts()]);
    } catch (requestError) {
      setScanError(requestError.message);
    } finally {
      setConfirming(false);
    }
  }, [loadAttendance, loadAttempts, scanResult]);

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Admin attendance navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/subscriptions">Memberships</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · ATTENDANCE</p>
        <h1>Gym check-in</h1>
        <p className="plans-intro">Members may scan the temporary gym QR or show their personal QR for an administrator to scan. Check-ins are recorded only when the member has an active subscription.</p>
        {scanError && <p className="plans-error" role="alert">{scanError}</p>}
        {scanResult?.checkedIn && (
          <div className="attendance-result" role="status">
            <strong>{scanResult.member.fullName} checked in</strong>
            <span>{scanResult.membership.planName} · active until {dateFormatter.format(new Date(scanResult.membership.expiresAt))}</span>
          </div>
        )}
        {scanResult?.requiresConfirmation && !scanResult.alreadyCheckedInToday && (
          <div className="attendance-result" role="status">
            <strong>{scanResult.member.fullName} · {scanResult.membership.planName}</strong>
            <span>Active until {dateFormatter.format(new Date(scanResult.membership.expiresAt))} · not recorded yet</span>
            <button className="button" disabled={confirming} onClick={confirmEntry} type="button">
              {confirming ? "Recording entry…" : "Confirm entry"}
            </button>
          </div>
        )}
        {scanResult?.requiresConfirmation && scanResult.alreadyCheckedInToday && (
          <div className="attendance-result attendance-result-warning" role="status">
            <strong>{scanResult.member.fullName} already checked in today</strong>
            <span>No new check-in was recorded.</span>
          </div>
        )}
                {scanResult?.message && !scanResult.checkedIn && (
                  <p className="attendance-result attendance-result-warning" role="status">{scanResult.message}</p>
                )}
                {scanResult && !scanResult.checkedIn && !scanResult.requiresConfirmation && !scanResult.message && (
          <div className="attendance-result attendance-result-warning" role="status">
            <strong>{scanResult.member.fullName} has no active subscription</strong>
            <span>No check-in was recorded.</span>
          </div>
        )}
        {gymQrError && <p className="plans-error" role="alert">{gymQrError}</p>}
        <div className="attendance-grid">
          <section className="attendance-panel">
            <h2>Gym QR for members</h2>
            <p>Display this temporary code for members to scan. It refreshes every 10 minutes.</p>
            {gymQr && (
              <>
                <div className="attendance-qr">
                  <QRCodeSVG value={gymQr.token} size={240} level="M" />
                </div>
                <p className="field-note">Code expires {dateFormatter.format(new Date(gymQr.expiresAt))}</p>
              </>
            )}
          </section>
          <section className="attendance-panel">
            <h2>Scan member QR</h2>
            <p>Scan the member’s personal code to verify their active membership and record attendance.</p>
            <QrCameraScanner onScan={scanMemberQr} />
            {scanning && <p className="plans-message" role="status">Verifying active membership…</p>}
          </section>
        </div>
        <section className="plan-list attendance-history" aria-label="Recent attendance">
          <div className="section-heading">
            <h2>Recent check-ins</h2>
            <button className="text-button" onClick={loadAttendance} type="button">Refresh</button>
          </div>
          {historyError && <p className="plans-error" role="alert">{historyError}</p>}
          {loading && <p className="plans-message" role="status">Loading attendance…</p>}
          {!loading && attendance.length === 0 && <p className="plans-message">No attendance recorded yet.</p>}
          {!loading && attendance.length > 0 && (
            <div className="admin-plan-items">
              {attendance.map((record) => (
                <article className="admin-plan-item attendance-row" key={record.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <strong>{record.member?.fullName || "Member account unavailable"}</strong>
                      <span className="plan-status status-active">active at check-in</span>
                    </div>
                    <p>{record.membership?.planName || "Membership details unavailable"} · {dateFormatter.format(new Date(record.checkedInAt))}</p>
                    <p>{record.source === "member_scan" ? "Member scanned the gym QR" : "Admin scanned the member QR"}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <section className="plan-list attendance-history" aria-label="Denied check-in attempts">
          <div className="section-heading">
            <h2>Denied attempts</h2>
            <button className="text-button" onClick={loadAttempts} type="button">Refresh</button>
          </div>
          {attemptsError && <p className="plans-error" role="alert">{attemptsError}</p>}
          {attempts.length === 0 && !attemptsError && <p className="plans-message">No denied check-in attempts.</p>}
          {attempts.length > 0 && (
            <div className="admin-plan-items">
              {attempts.map((attempt) => (
                <article className="admin-plan-item attendance-row" key={attempt.id}>
                  <div className="admin-plan-info">
                    <strong>{attempt.member?.fullName || "Member account unavailable"}</strong>
                    <p>{dateFormatter.format(new Date(attempt.attemptedAt))} · {attempt.reason === "duplicate_check_in" ? "already checked in today" : "no active subscription"}</p>
                    <p>{attempt.source === "member_scan" ? "Member scanned the gym QR" : "Admin scanned the member QR"} · no attendance recorded</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
