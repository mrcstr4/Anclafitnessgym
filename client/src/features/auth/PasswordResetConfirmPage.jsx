import { useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useLocation, useNavigate, useParams } from "react-router-dom";

export default function PasswordResetConfirmPage() {
  const { confirmPasswordReset } = useAuth();
  const navigate = useNavigate();
  const { token: tokenParam } = useParams();
  const { hash } = useLocation();
  const token = (hash.startsWith("#") ? hash.slice(1) : "") || tokenParam || "";
  
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    
    setLoading(true);
    try {
      await confirmPasswordReset(token, password);
      setMessage("Password updated. You can now sign in.");
      setTimeout(() => navigate("/login"), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const redirectToLogin = () => navigate("/login");

  return (
    <div className="auth-shell">
      <header className="site-header">
        <a className="wordmark" href="/"><span>ANCLA <b>FITNESS</b></span></a>
      </header>
      <div className="auth-card" style={{ marginTop: "60px" }}>
        <h1>Reset Password</h1>
        <p className="auth-description">Enter your new password below.</p>
        
        {error && <div className="form-error" style={{ marginBottom: "16px" }}>{error}</div>}
        {message && <div className="form-success" style={{ marginBottom: "16px", color: "var(--lime)", fontWeight: 600, padding: "12px", background: "rgba(204, 255, 0, 0.1)", borderRadius: "4px" }}>{message}</div>}
        
        <form className="auth-form" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="password">New Password</label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          
          <div>
            <label htmlFor="confirmPassword">Confirm Password</label>
            <input
              type="password"
              id="confirmPassword"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
          
          <button type="submit" className="button button-accent submit-button" disabled={loading}>
            {loading ? "Updating..." : "Update Password"}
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
            onClick={redirectToLogin}
          >
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}
