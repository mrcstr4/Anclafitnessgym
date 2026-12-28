import { useState, useEffect, useRef } from "react";
import { useAuth } from "./AuthContext.jsx";
import { useNavigate, Link } from "react-router-dom";

export default function AuthPage({ mode: initialMode = "login" }) {
  const { login, register, googleLogin, requestPasswordReset } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState(initialMode);
  const [formData, setFormData] = useState({ email: "", password: "", fullName: "" });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState(null);
  const [resetMessage, setResetMessage] = useState(null);

  const redirectToDashboard = (user) => {
    navigate(user.role === "admin" ? "/admin" : "/account", { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login({ email: formData.email, password: formData.password });
        redirectToDashboard(user);
      } else {
        await register(formData);
        setSuccessMessage("Account created successfully. Please check your email to verify your account.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetError(null);
    setResetMessage(null);
    setLoading(true);
    try {
      await requestPasswordReset(resetEmail);
      setResetMessage("If an account exists with that email, a reset link has been sent.");
      setResetEmail("");
    } catch (err) {
      setResetError(err.message || "Failed to send reset link. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const googleButtonRef = useRef(null);

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId || !googleButtonRef.current) return;

    const loadGoogleScript = () => {
      const existingScript = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (existingScript) {
        renderGoogleButton(clientId);
        return;
      }

      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = () => renderGoogleButton(clientId);
      script.onerror = () => {
        setError("Failed to load Google Sign-In. Please try again later.");
        setLoading(false);
      };
      document.head.appendChild(script);
    };

    const renderGoogleButton = (clientId) => {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredentialResponse
        });
        window.google.accounts.id.renderButton(googleButtonRef.current, {
          theme: "outline",
          size: "large",
          width: "100%",
          text: "signin_with",
          shape: "rectangular",
          logo_alignment: "left"
        });
      }
    };

    loadGoogleScript();
  }, []);

  const handleGoogleCredentialResponse = async (response) => {
    setLoading(true);
    setError(null);
    try {
      const user = await googleLogin(response.credential);
      redirectToDashboard(user);
    } catch (err) {
      setError(err.message);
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
        {mode === "forgot-password" && (
          <>
            <h1>Forgot Password</h1>
            <p className="auth-description">Enter your email address to receive a password reset link.</p>
            {resetError && <div className="form-error" style={{ marginBottom: "16px" }}>{resetError}</div>}
            {resetMessage && <div className="form-success" style={{ marginBottom: "16px", color: "var(--lime)", fontWeight: 600, padding: "12px", background: "rgba(204, 255, 0, 0.1)", borderRadius: "4px" }}>{resetMessage}</div>}
            <form className="auth-form" onSubmit={handleResetPassword}>
              <div>
                <label htmlFor="resetEmail">Email</label>
                <input
                  type="email"
                  id="resetEmail"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="button button-accent submit-button" disabled={loading}>
                {loading ? "Sending..." : "Send Reset Link"}
              </button>
            </form>
            <button
              type="button"
              style={{
                marginTop: "16px",
                background: "none",
                border: "0",
                color: "var(--lime)",
                font: "inherit",
                fontWeight: 700,
                cursor: "pointer"
              }}
              onClick={() => {
                setMode("login");
                setResetError(null);
                setResetMessage(null);
                setResetEmail("");
              }}
            >
              Back to Sign In
            </button>
          </>
        )}
        {mode !== "forgot-password" && (
          <>
            <h1>{mode === "login" ? "Sign In" : "Create Account"}</h1>
            <p className="auth-description">
              {mode === "login" ? "Sign in to manage your membership and gym access." : "Create your community account."}
            </p>
            {error && <div className="form-error" style={{ marginBottom: "16px" }}>{error}</div>}
            {successMessage && <div className="form-success" style={{ marginBottom: "16px", color: "var(--lime)", fontWeight: 600, padding: "12px", background: "rgba(204, 255, 0, 0.1)", borderRadius: "4px" }}>{successMessage}</div>}
            <form className="auth-form" onSubmit={handleSubmit}>
              {mode === "register" && (
                <div>
                  <label htmlFor="fullName">Full Name</label>
                  <input
                    type="text"
                    id="fullName"
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    required
                  />
                </div>
              )}
              <div>
                <label htmlFor="email">Email</label>
                <input
                  type="email"
                  id="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="password">Password</label>
                <input
                  type="password"
                  id="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                />
              </div>
              <button type="submit" className="button button-accent submit-button" disabled={loading}>
                {loading ? "Loading..." : mode === "login" ? "Sign In" : "Create Account"}
              </button>
              {mode === "login" && (
                <div style={{ textAlign: "right", marginTop: "-8px" }}>
                  <button
                    type="button"
                    style={{
                      background: "none",
                      border: "0",
                      color: "var(--lime)",
                      font: "inherit",
                      fontWeight: 700,
                      cursor: "pointer",
                      textAlign: "left",
                      padding: 0,
                      width: "100%"
                    }}
                    onClick={() => {
                      setMode("forgot-password");
                      setError(null);
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>
            <div style={{ marginTop: "20px", display: "grid", gap: "12px" }}>
              <div ref={googleButtonRef} style={{ width: "100%" }} />
              <div className="auth-switch">
                <button
                  type="button"
                  style={{ background: "none", border: "0", cursor: "pointer", color: "var(--lime)", font: "inherit", fontWeight: 700 }}
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login");
                    setError(null);
                  }}
                >
                  {mode === "login"
                    ? "Don't have an account? Register"
                    : "Already have an account? Sign In"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}