import { useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useNavigate } from "react-router-dom";

export default function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      await requestPasswordReset(email);
      setMessage("If an account exists with that email, a reset link has been sent.");
    } catch (err) {
      setError(err.message || "Failed to send reset link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <header className="site-header">
        <a className="wordmark" href="/"><span>ANCLA <b>FITNESS</b></span></a>
      </header>
      <div className="auth-card" style={{ marginTop: "60px" }}>
        <h1>Forgot Password</h1>
        <p className="auth-description">Enter your email address to receive a password reset link.</p>
        
        {error && <div className="form-error" style={{ marginBottom: "16px" }}>{error}</div>}
        {message && <div className="form-success" style={{ marginBottom: "16px", color: "var(--lime)", fontWeight: 600, padding: "12px", background: "rgba(204, 255, 0, 0.1)", borderRadius: "4px" }}>{message}</div>}
        
        <form className="auth-form" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email">Email</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="button button-accent submit-button" disabled={loading}>
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>

        <div className="auth-switch" style={{ marginTop: "20px" }}>
          <button
            type="button"
            style={{
              background: "none",
              border: "0",
              color: "var(--lime)",
              font: "inherit",
              fontWeight: 700,
              cursor: "pointer"
            }}
            onClick={() => navigate("/login")}
          >
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}