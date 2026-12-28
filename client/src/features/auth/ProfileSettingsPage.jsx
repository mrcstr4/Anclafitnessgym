import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function ProfileSettingsPage() {
  const { user, logout, updateProfile, changePassword, requestEmailChange } = useAuth();
  const homePath = user.role === "admin" ? "/admin" : "/account";
  const [fullName, setFullName] = useState(user.fullName);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "" });
  const [passwordError, setPasswordError] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [emailForm, setEmailForm] = useState({ newEmail: "" });
  const [emailError, setEmailError] = useState("");
  const [emailStatus, setEmailStatus] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    setSaving(true);

    try {
      const updatedUser = await updateProfile({ fullName });
      setFullName(updatedUser.fullName);
      setStatus("Your profile name has been updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setPasswordError("");
    setPasswordStatus("");
    setSavingPassword(true);

    try {
      await changePassword(passwordForm);
      setPasswordForm({ currentPassword: "", newPassword: "" });
      setPasswordStatus("Password updated. Other signed-in sessions have been signed out.");
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setSavingPassword(false);
    }
  }

  async function requestNewEmail(event) {
    event.preventDefault();
    setEmailError("");
    setEmailStatus("");
    setSavingEmail(true);

    try {
      await requestEmailChange(emailForm.newEmail);
      setEmailStatus("If the email is valid, a confirmation link has been sent to your current email address.");
      setEmailForm({ newEmail: "" });
    } catch (requestError) {
      setEmailError(requestError.message);
    } finally {
      setSavingEmail(false);
    }
  }

  return (
    <main className="auth-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <div className="header-actions">
          <Link className="text-link" to={homePath}>Back to my account</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </div>
      </header>
      <section className="auth-card">
        <p className="eyebrow">ACCOUNT SETTINGS</p>
        <h1>Your profile.</h1>
        <p className="auth-description">Update your display name or password.</p>
        <form className="auth-form" onSubmit={saveProfile}>
          <label>
            Full name
            <input
              autoComplete="name"
              maxLength="100"
              name="fullName"
              onChange={(event) => {
                setFullName(event.target.value);
                setStatus("");
              }}
              required
              value={fullName}
            />
          </label>
          <label>
            Email address
            <input autoComplete="email" readOnly value={user.email} />
            <Link className="text-link" to="/change-email">Change email address</Link>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {status && <p className="form-success" role="status">{status}</p>}
          <button className="button button-accent button-large submit-button" disabled={saving} type="submit">
            {saving ? "Saving…" : "Save profile"}
          </button>
        </form>
        <section className="profile-setting-group" aria-labelledby="change-password-heading">
          <h2 id="change-password-heading">Change password</h2>
          <p className="field-note">Enter your current password and choose a new password with at least 12 characters.</p>
          <form className="auth-form" onSubmit={savePassword}>
            <label>
              Current password
              <input
                autoComplete="current-password"
                maxLength="72"
                onChange={(event) => {
                  setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }));
                  setPasswordStatus("");
                }}
                required
                type="password"
                value={passwordForm.currentPassword}
              />
            </label>
            <label>
              New password
              <input
                autoComplete="new-password"
                maxLength="72"
                minLength="12"
                onChange={(event) => {
                  setPasswordForm((current) => ({ ...current, newPassword: event.target.value }));
                  setPasswordStatus("");
                }}
                required
                type="password"
                value={passwordForm.newPassword}
              />
              <span className="field-note">Passwords are limited to 72 UTF-8 bytes.</span>
            </label>
            {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
            {passwordStatus && <p className="form-success" role="status">{passwordStatus}</p>}
            <button className="button button-accent button-large submit-button" disabled={savingPassword} type="submit">
              {savingPassword ? "Updating…" : "Change password"}
            </button>
          </form>
        </section>
        <section className="profile-setting-group" aria-labelledby="change-email-heading">
          <h2 id="change-email-heading">Change email address</h2>
          <p className="field-note">Enter a new email address to request a change. A confirmation link will be sent to your current email.</p>
          <form className="auth-form" onSubmit={requestNewEmail}>
            <label>
              New email address
              <input
                autoComplete="email"
                maxLength="255"
                onChange={(event) => {
                  setEmailForm({ newEmail: event.target.value });
                  setEmailStatus("");
                }}
                required
                type="email"
                value={emailForm.newEmail}
              />
            </label>
            {emailError && <p className="form-error" role="alert">{emailError}</p>}
            {emailStatus && <p className="form-success" role="status">{emailStatus}</p>}
            <button className="button button-accent button-large submit-button" disabled={savingEmail} type="submit">
              {savingEmail ? "Sending…" : "Request email change"}
            </button>
          </form>
        </section>
      </section>
    </main>
  );
}
