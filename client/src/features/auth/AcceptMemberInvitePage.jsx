import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function AcceptMemberInvitePage() {
  const { acceptInvitation } = useAuth();
  const { hash } = useLocation();
  const token = hash.startsWith("#") ? hash.slice(1) : "";
  const validToken = /^[a-f\d]{64}$/i.test(token);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await acceptInvitation({ token, password });
      setPassword("");
      setConfirmPassword("");
      setComplete(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <Link className="text-link" to="/">Back to home</Link>
      </header>
      <section className="auth-card">
        <p className="eyebrow">MEMBER INVITATION</p>
        <h1>Set your password.</h1>
        {complete ? (
          <>
            <p className="auth-description" role="status">Your member account is ready. Sign in with the email address that received this invitation.</p>
            <Link className="button button-accent button-large submit-button" to="/login">Go to login</Link>
          </>
        ) : !validToken ? (
          <>
            <p className="form-error" role="alert">This invitation link is missing, invalid, or expired. You can create an account using public registration.</p>
            <Link className="text-link" to="/register">Create an account</Link>
          </>
        ) : (
          <>
            <p className="auth-description">Choose a password to activate your member account. The invitation can only be used once.</p>
            <form className="auth-form" onSubmit={submit}>
              <label>
                New password
                <input
                  autoComplete="new-password"
                  maxLength="72"
                  minLength="12"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                <span className="field-note">Use at least 12 characters. Passwords are limited to 72 UTF-8 bytes.</span>
              </label>
              <label>
                Confirm password
                <input
                  autoComplete="new-password"
                  maxLength="72"
                  minLength="12"
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  type="password"
                  value={confirmPassword}
                />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="button button-accent button-large submit-button" disabled={submitting} type="submit">
                {submitting ? "Activating…" : "Activate member account"}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
