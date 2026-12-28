import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "../auth/AuthContext.jsx";
import QrCameraScanner from "./QrCameraScanner.jsx";
import {
  ATTENDANCE_QR_REFRESH_MS,
  checkInWithGymQr,
  getMyAttendance,
  getMemberAttendanceQr
} from "./attendanceApi.js";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila"
});

export default function MemberAttendancePage() {
  const { logout } = useAuth();
  const [qr, setQr] = useState(null);
  const [qrError, setQrError] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [attendance, setAttendance] = useState([]);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [attendanceError, setAttendanceError] = useState("");

  const refreshQr = useCallback(async () => {
    try {
      const result = await getMemberAttendanceQr();
      setQr(result);
      setQrError("");
    } catch (requestError) {
      setQr(null);
      setQrError(requestError.message);
    }
  }, []);

  const loadAttendance = useCallback(async (initial = false) => {
    if (initial) setAttendanceLoading(true);
    setAttendanceError("");
    try {
      const result = await getMyAttendance();
      setAttendance(result.attendance);
    } catch (requestError) {
      setAttendanceError(requestError.message);
    } finally {
      setAttendanceLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshQr();
    loadAttendance(true);
    const qrIntervalId = window.setInterval(refreshQr, ATTENDANCE_QR_REFRESH_MS);
    const attendanceIntervalId = window.setInterval(() => loadAttendance(), 15000);
    const refreshOnFocus = () => loadAttendance();
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.clearInterval(qrIntervalId);
      window.clearInterval(attendanceIntervalId);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [loadAttendance, refreshQr]);

  const scanGymQr = useCallback(async (token) => {
    setCheckingIn(true);
    setScanError("");
    setScanResult(null);
    try {
      const result = await checkInWithGymQr(token);
      setScanResult(result);
      await refreshQr();
      await loadAttendance();
    } catch (requestError) {
      setScanError(requestError.message);
    } finally {
      setCheckingIn(false);
    }
  }, [loadAttendance, refreshQr]);

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Member attendance navigation">
          <Link className="button button-quiet" to="/account">My account</Link>
          <Link className="button button-quiet" to="/account/memberships">My memberships</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">MEMBER ACCOUNT · ATTENDANCE</p>
        <h1>Gym check-in</h1>
        <p className="plans-intro">Show your personal QR code to an administrator, or scan the gym’s current check-in QR. Check-in is available only while your membership is active.</p>
        {qrError && <p className="plans-error" role="alert">{qrError}</p>}
        <div className="attendance-grid">
          <section className="attendance-panel">
            <h2>Your member QR</h2>
            <p>Ask an administrator to scan this code. It refreshes every 10 minutes.</p>
            {qr && (
              <>
                <div className="attendance-qr">
                  <QRCodeSVG value={qr.token} size={240} level="M" />
                </div>
                {qr.membershipStatus === "active"
                  ? <p className="field-note">{qr.membership.planName} · active until {dateFormatter.format(new Date(qr.membership.expiresAt))}</p>
                  : <p className="attendance-inactive">No active subscription. Show this QR to an admin to check your membership; no attendance will be recorded unless it is active.</p>}
                <p className="field-note">Code expires {dateFormatter.format(new Date(qr.expiresAt))}</p>
              </>
            )}
          </section>
          <section className="attendance-panel">
            <h2>Scan gym QR</h2>
            <p>Use your camera to scan the temporary QR shown by the gym administrator.</p>
            <QrCameraScanner onScan={scanGymQr} />
            {checkingIn && <p className="plans-message" role="status">Checking membership…</p>}
            {scanError && <p className="plans-error" role="alert">{scanError}</p>}
            {scanResult?.checkedIn && (
              <p className="attendance-result" role="status">
                Check-in successful. {scanResult.membership.planName} membership is active; your record appears below.
              </p>
            )}
            {scanResult && !scanResult.checkedIn && (
              <p className="attendance-result attendance-result-warning" role="status">{scanResult.message}</p>
            )}
          </section>
        </div>
        <section className="plan-list attendance-history" aria-label="My recent check-ins">
          <div className="section-heading">
            <h2>My recent check-ins</h2>
            <button className="text-button" onClick={() => loadAttendance()} type="button">Refresh</button>
          </div>
          {attendanceError && <p className="plans-error" role="alert">{attendanceError}</p>}
          {attendanceLoading && <p className="plans-message" role="status">Loading your check-ins…</p>}
          {!attendanceLoading && attendance.length === 0 && (
            <p className="plans-message">No check-ins recorded yet. Successful check-ins will appear here.</p>
          )}
          {!attendanceLoading && attendance.length > 0 && (
            <div className="admin-plan-items">
              {attendance.map((record) => (
                <article className="admin-plan-item attendance-row" key={record.id}>
                  <div className="admin-plan-info">
                    <div className="plan-title-row">
                      <strong>{dateFormatter.format(new Date(record.checkedInAt))}</strong>
                      <span className="plan-status status-active">checked in</span>
                    </div>
                    <p>{record.planName}</p>
                    <p>{record.source === "member_scan" ? "You scanned the gym QR" : "An admin scanned your member QR"}</p>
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
