import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const AuthContext = createContext(null);

async function request(path, options = {}) {
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    },
    ...options
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(payload?.error?.message || "The request could not be completed.");
    error.code = payload?.error?.code;
    throw error;
  }

  return payload;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const payload = await request("/auth/me");
      setUser(payload.user);
    } catch (error) {
      setUser(null);
      if (error.message !== "Not authenticated.") {
        console.error("Could not restore the signed-in session.", error);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (credentials) => {
    const payload = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    setUser(payload.user);
    return payload.user;
  }, []);

  const register = useCallback(async (details) => {
    return request("/auth/register", {
      method: "POST",
      body: JSON.stringify(details)
    });
  }, []);

  const updateProfile = useCallback(async (profile) => {
    const payload = await request("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(profile)
    });
    setUser(payload.user);
    return payload.user;
  }, []);

  const changePassword = useCallback((credentials) => request("/auth/password", {
    method: "PATCH",
    body: JSON.stringify(credentials)
  }), []);

  const acceptInvitation = useCallback((credentials) => request("/auth/invitations/accept", {
    method: "POST",
    body: JSON.stringify(credentials)
  }), []);

  const confirmEmailVerification = useCallback((token) => request("/auth/email-verification/confirm", {
    method: "POST",
    body: JSON.stringify({ token })
  }), []);

  const resendEmailVerification = useCallback((email) => request("/auth/email-verification/resend", {
    method: "POST",
    body: JSON.stringify({ email })
  }), []);

  const requestPasswordReset = useCallback((email) => request("/auth/reset-password/request", {
    method: "POST",
    body: JSON.stringify({ email })
  }), []);

  const confirmPasswordReset = useCallback((token, password) => request("/auth/reset-password/confirm", {
    method: "POST",
    body: JSON.stringify({ token, password })
  }), []);

  const requestEmailChange = useCallback((newEmail) => request("/auth/email-change/request", {
    method: "POST",
    body: JSON.stringify({ newEmail })
  }), []);

  const confirmEmailChange = useCallback((token) => request("/auth/email-change/confirm", {
    method: "POST",
    body: JSON.stringify({ token })
  }), []);

  const googleLogin = useCallback(async (idToken) => {
    const payload = await request("/auth/google/login", {
      method: "POST",
      body: JSON.stringify({ idToken })
    });
    setUser(payload.user);
    return payload.user;
  }, []);

  const logout = useCallback(async () => {
    await request("/auth/logout", { method: "POST" });
    setUser(null);
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    login,
    register,
    updateProfile,
    changePassword,
    acceptInvitation,
    confirmEmailVerification,
    resendEmailVerification,
    requestPasswordReset,
    confirmPasswordReset,
    requestEmailChange,
    confirmEmailChange,
    googleLogin,
    logout
  }), [
    user,
    loading,
    login,
    register,
    updateProfile,
    changePassword,
    acceptInvitation,
    confirmEmailVerification,
    resendEmailVerification,
    requestPasswordReset,
    confirmPasswordReset,
    requestEmailChange,
    confirmEmailChange,
    googleLogin,
    logout
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
