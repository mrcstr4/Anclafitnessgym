import { useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";

export default function PasswordResetRequestPage() {
  const { requestPasswordReset } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const redirectToLogin = () => navigate("/login");

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Forgot Password</h1>
        
        {error && <div className="error-message">{error}</div>}
        {message && <div className="success-message">{message}</div>}
        
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          
          <button type="submit" disabled={loading}>
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
        
        <button type="button" className="toggle-mode" onClick={redirectToLogin}>
          Back to Sign In
        </button>
      </div>
    </div>
  );
}
