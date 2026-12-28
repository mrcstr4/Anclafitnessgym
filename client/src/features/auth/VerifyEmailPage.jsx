import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function VerifyEmailPage() {
  const { confirmEmailVerification } = useAuth();
  const { hash } = useLocation();
  const token = hash.startsWith("#") ? hash.slice(1) : "";
  const validToken = /^[a-f\d]{64}$/i.test(token);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);

  async function verifyEmail() {
    setError("");
    setVerifying(true);
    try {
      await confirmEmailVerification(token);
      setVerified(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main className="auth-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <Link className="text-link" to="/">Back to home</Link>
      </header>
      <section className="auth-card">
        <p className="eyebrow">EMAIL VERIFICATION</p>
        <h1>Verify your email.</h1>
        {verified ? (
          <>
            <p className="form-success" role="status">Your email is verified. You can now sign in.</p>
            <Link className="button button-accent button-large submit-button" to="/login">Go to login</Link>
          </>
        ) : !validToken ? (
          <>
            <p className="form-error" role="alert">This verification link is missing or invalid. Request a new verification email.</p>
            <Link className="text-link" to="/login">Go to login</Link>
          </>
        ) : (
          <>
            <p className="auth-description">Confirm the email address used to create your member account.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-accent button-large submit-button" disabled={verifying} onClick={verifyEmail} type="button">
              {verifying ? "Verifying…" : "Verify email"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
