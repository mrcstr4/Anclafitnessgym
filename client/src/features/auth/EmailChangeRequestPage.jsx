import { useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useNavigate } from "react-router-dom";

export default function EmailChangeRequestPage() {
  const { requestEmailChange, user } = useAuth();
  const navigate = useNavigate();
  const profilePath = user?.role === "admin" ? "/admin/profile" : "/account/profile";
  const [newEmail, setNewEmail] = useState("");
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      await requestEmailChange(newEmail);
      setMessage("If the email is valid, a confirmation link has been sent to your current email address.");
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
        <h1>Change Email Address</h1>
        <p>Current email: {user?.email}</p>
        
        {error && <div className="error-message">{error}</div>}
        {message && <div className="success-message">{message}</div>}
        
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="newEmail">New Email Address</label>
            <input
              type="email"
              id="newEmail"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              required
            />
          </div>
          
          <button type="submit" disabled={loading}>
            {loading ? "Sending..." : "Request Email Change"}
          </button>
        </form>
        
        <button type="button" className="toggle-mode" onClick={redirectToProfile}>
          Back to Profile
        </button>
      </div>
    </div>
  );
}
