import { useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useLocation, useNavigate, useParams } from "react-router-dom";

export default function EmailChangeConfirmPage() {
  const { confirmEmailChange, user } = useAuth();
  const navigate = useNavigate();
  const { token: tokenParam } = useParams();
  const { hash } = useLocation();
  const token = (hash.startsWith("#") ? hash.slice(1) : "") || tokenParam || "";
  const profilePath = user ? (user.role === "admin" ? "/admin/profile" : "/account/profile") : "/login";
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(true);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await confirmEmailChange(token);
      setMessage("Email address updated successfully.");
      setTimeout(() => navigate(profilePath), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const redirectToProfile = () => navigate(profilePath);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Confirm Email Change</h1>
        
        {error && <div className="error-message">{error}</div>}
        {message && <div className="success-message">{message}</div>}
        
        {!message && (
          <form onSubmit={handleSubmit}>
            <p>Are you sure you want to change your email address?</p>
            <button type="submit" disabled={loading}>
              {loading ? "Confirming..." : "Confirm Email Change"}
            </button>
          </form>
        )}
        
        <button type="button" className="toggle-mode" onClick={redirectToProfile}>
          Back to Profile
        </button>
      </div>
    </div>
  );
}
