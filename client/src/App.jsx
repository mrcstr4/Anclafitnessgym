import { lazy, Suspense } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import AdminAttendancePage from "./features/attendance/AdminAttendancePage.jsx";
import MemberAttendancePage from "./features/attendance/MemberAttendancePage.jsx";
import { useAuth } from "./features/auth/AuthContext.jsx";
import AuthPage from "./features/auth/AuthPage.jsx";
import AcceptMemberInvitePage from "./features/auth/AcceptMemberInvitePage.jsx";
import VerifyEmailPage from "./features/auth/VerifyEmailPage.jsx";
import PasswordResetConfirmPage from "./features/auth/PasswordResetConfirmPage.jsx";
import EmailChangeRequestPage from "./features/auth/EmailChangeRequestPage.jsx";
import EmailChangeConfirmPage from "./features/auth/EmailChangeConfirmPage.jsx";
import ProfileSettingsPage from "./features/auth/ProfileSettingsPage.jsx";
import AdminMembershipPlansPage from "./features/memberships/AdminMembershipPlansPage.jsx";
import AdminSubscriptionsPage from "./features/memberships/AdminSubscriptionsPage.jsx";
import AdminWalkInPage from "./features/memberships/AdminWalkInPage.jsx";
import AdminAccountingPage from "./features/analytics/AdminAccountingPage.jsx";
import MyMembershipsPage from "./features/memberships/MyMembershipsPage.jsx";
import MemberPaymentReceiptPage from "./features/memberships/MemberPaymentReceiptPage.jsx";
import MembershipPlansPage from "./features/memberships/MembershipPlansPage.jsx";
import SubscriptionRequestPage from "./features/memberships/SubscriptionRequestPage.jsx";
import AdminPaymentMethodsPage from "./features/payments/AdminPaymentMethodsPage.jsx";
import AdminPaymentsPage from "./features/payments/AdminPaymentsPage.jsx";
import FacilitiesPage from "./features/public/FacilitiesPage.jsx";
import ContactPage from "./features/public/ContactPage.jsx";
import ForgotPasswordPage from "./features/auth/ForgotPasswordPage.jsx";
import FAQPage from "./features/public/FAQPage.jsx";
import PublicAnnouncementsPage, { PublicAnnouncementBanner } from "./features/public/PublicAnnouncements.jsx";
import AdminAnnouncementsPage from "./features/public/AdminAnnouncementsPage.jsx";


const AdminAnalyticsPage = lazy(() => import("./features/analytics/AdminAnalyticsPage.jsx"));
const AdminExpensesPage = lazy(() => import("./features/analytics/AdminExpensesPage.jsx"));
const AdminFinancePage = lazy(() => import("./features/analytics/AdminFinancePage.jsx"));
const AdminReportsPage = lazy(() => import("./features/analytics/AdminReportsPage.jsx"));
const AdminChartOfAccountsPage = lazy(() => import("./features/analytics/AdminChartOfAccountsPage.jsx"));

function HomePage() {
  const { user, logout } = useAuth();

  return (
    <main className="home-shell">
      <header className="site-header">
        <Link className="wordmark" to="/" aria-label="ANCLA Fitness home">
          <span>ANCLA <b>FITNESS</b></span>
        </Link>
        <nav className="header-actions" aria-label="Main navigation">
          {user ? (
            <>
              <Link className="button button-quiet" to={user.role === "admin" ? "/admin" : "/account"}>
                My account
              </Link>
              <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
            </>
          ) : (
            <>
              <Link className="button button-quiet" to="/login">Log in</Link>
              <Link className="button button-accent" to="/register">Join the community</Link>
            </>
          )}
        </nav>
      </header>

      <PublicAnnouncementBanner />

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> SAN JUAN, MEXICO, PAMPANGA</p>
          <h1>Build strength.<br /><span>Find your anchor.</span></h1>
          <p className="hero-description">
            A stronger you starts with showing up. Discover ANCLA Fitness Gym and take your first step.
          </p>
          <div className="hero-actions">
            <Link className="button button-accent button-large" to={user ? (user.role === "admin" ? "/admin" : "/account") : "/register"}>
              {user ? "Go to my account" : "Get started"} <span aria-hidden="true">→</span>
            </Link>
            <Link className="text-link" to="/plans">View membership plans <span aria-hidden="true">→</span></Link>
            <Link className="text-link" to="/facilities">Facilities <span aria-hidden="true">→</span></Link>
            <Link className="text-link" to="/faq">FAQ <span aria-hidden="true">→</span></Link>
            <Link className="text-link" to="/announcements">Announcements <span aria-hidden="true">→</span></Link>
            <Link className="text-link" to="/contact">Contact <span aria-hidden="true">→</span></Link>
            <a className="text-link" href="https://www.facebook.com/profile.php?id=61591301382869" target="_blank" rel="noreferrer">
              Find us on Facebook <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="graphic-ring ring-one" />
          <div className="graphic-ring ring-two" />
          <div className="graphic-core" />
          <div className="graphic-caption">STRENGTH IS BUILT<br />ONE DAY AT A TIME</div>
          <div className="graphic-index">001 / ANCLA</div>
        </div>
        <div className="hero-foot">
          <span>YOUR LOCAL GYM. YOUR NEXT CHAPTER.</span>
          <span>01 — 03</span>
        </div>
      </section>

      <section className="intro-section" id="about">
        <div>
          <p className="eyebrow">WELCOME TO ANCLA</p>
          <h2>Make room<br />for stronger.</h2>
        </div>
        <div className="intro-detail">
          <p>
            ANCLA Fitness Gym is located in Centro 3, San Juan, Mexico, Pampanga.
            Come train with us and become part of the community.
          </p>
          <Link className="text-link" to="/plans">Explore membership options <span aria-hidden="true">→</span></Link>
          <a className="text-link facebook-link" href="https://www.facebook.com/profile.php?id=61591301382869" target="_blank" rel="noreferrer">
            Follow ANCLA Fitness Gym <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>
      <footer className="site-footer">
        <span>ANCLA FITNESS GYM</span>
        <span>CENTRO 3 · SAN JUAN, MEXICO, PAMPANGA</span>
      </footer>
    </main>
  );
}

function ProtectedPage({ role, children }) {
  const { user, loading } = useAuth();

  if (loading) return <main className="center-state">Checking your session…</main>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/account" replace />;
  return children;
}

function AccountPage() {
  const { user, logout } = useAuth();
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
      </header>
      <section className="account-card">
        <p className="eyebrow">MEMBER ACCOUNT</p>
        <h1>Welcome, {user.fullName.split(" ")[0]}.</h1>
        <p>Your account is ready. Browse plans, track payment verification, and check in at the gym with your active membership.</p>
        <div className="account-actions">
          <Link className="button button-accent" to="/plans">View membership plans <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/facilities">Facilities &amp; equipment <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/faq">Frequently asked questions <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/contact">Contact &amp; location <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/account/attendance">Gym check-in <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/account/profile">Profile settings <span aria-hidden="true">→</span></Link>
          <Link className="text-link" to="/account/memberships">Membership status & requests <span aria-hidden="true">→</span></Link>
          <Link className="text-link" to="/">Back to home <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}

function AdminPage() {
  const { user, logout } = useAuth();
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
      </header>
      <section className="account-card">
        <p className="eyebrow">ADMIN CONSOLE</p>
        <h1>Welcome, {user.fullName.split(" ")[0]}.</h1>
        <p>Manage the plans shown on the public membership page.</p>
        <div className="admin-home-actions">
          <Link className="button button-quiet" to="/admin/profile">Profile settings <span aria-hidden="true">→</span></Link>
          <Link className="button button-accent" to="/admin/memberships">Manage membership plans <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/subscriptions">View member subscriptions <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/walk-in">Record membership / walk-in payment <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/attendance">Attendance check-in <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/payment-methods">Payment methods <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/payments">Review payments <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/analytics">Financial analytics <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/expenses">Manage expenses <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/finance">Capital, assets &amp; liabilities <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/reports">Accounting reports <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/chart-of-accounts">Chart of accounts <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/accounting">Accounting safeguards <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/admin/announcements">Manage announcements <span aria-hidden="true">→</span></Link>
          <Link className="text-link" to="/plans">View public membership page <span aria-hidden="true">→</span></Link>
        </div>
        <Link className="text-link" to="/">Back to public site <span aria-hidden="true">→</span></Link>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/accept-invite" element={<AcceptMemberInvitePage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<PasswordResetConfirmPage />} />
      <Route path="/reset-password/:token" element={<PasswordResetConfirmPage />} />
      <Route path="/change-email" element={<EmailChangeRequestPage />} />
      <Route path="/confirm-email-change" element={<EmailChangeConfirmPage />} />
      <Route path="/confirm-email-change/:token" element={<EmailChangeConfirmPage />} />
      <Route path="/plans" element={<MembershipPlansPage />} />
      <Route path="/facilities" element={<FacilitiesPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/faq" element={<FAQPage />} />
      <Route path="/announcements" element={<PublicAnnouncementsPage />} />
      <Route path="/subscribe/:planId" element={<ProtectedPage role="member"><SubscriptionRequestPage /></ProtectedPage>} />
      <Route path="/account" element={<ProtectedPage><AccountPage /></ProtectedPage>} />
      <Route path="/account/profile" element={<ProtectedPage role="member"><ProfileSettingsPage /></ProtectedPage>} />
      <Route path="/account/memberships" element={<ProtectedPage role="member"><MyMembershipsPage /></ProtectedPage>} />
      <Route path="/account/receipts/:paymentId" element={<ProtectedPage role="member"><MemberPaymentReceiptPage /></ProtectedPage>} />
      <Route path="/account/attendance" element={<ProtectedPage role="member"><MemberAttendancePage /></ProtectedPage>} />
      <Route path="/admin/memberships" element={<ProtectedPage role="admin"><AdminMembershipPlansPage /></ProtectedPage>} />
      <Route path="/admin/profile" element={<ProtectedPage role="admin"><ProfileSettingsPage /></ProtectedPage>} />
      <Route path="/admin/members" element={<Navigate to="/admin" replace />} />
      <Route path="/admin/subscriptions" element={<ProtectedPage role="admin"><AdminSubscriptionsPage /></ProtectedPage>} />
      <Route path="/admin/walk-in" element={<ProtectedPage role="admin"><AdminWalkInPage /></ProtectedPage>} />
      <Route path="/admin/attendance" element={<ProtectedPage role="admin"><AdminAttendancePage /></ProtectedPage>} />
      <Route path="/admin/payment-methods" element={<ProtectedPage role="admin"><AdminPaymentMethodsPage /></ProtectedPage>} />
      <Route path="/admin/payments" element={<ProtectedPage role="admin"><AdminPaymentsPage /></ProtectedPage>} />
      <Route path="/admin/analytics" element={
        <Suspense fallback={<main className="center-state">Loading analytics…</main>}>
          <ProtectedPage role="admin"><AdminAnalyticsPage /></ProtectedPage>
        </Suspense>
      } />
      <Route path="/admin/expenses" element={
        <Suspense fallback={<main className="center-state">Loading expense management…</main>}>
          <ProtectedPage role="admin"><AdminExpensesPage /></ProtectedPage>
        </Suspense>
      } />
      <Route path="/admin/finance" element={
        <Suspense fallback={<main className="center-state">Loading finance management…</main>}>
          <ProtectedPage role="admin"><AdminFinancePage /></ProtectedPage>
        </Suspense>
      } />
      <Route path="/admin/reports" element={
        <Suspense fallback={<main className="center-state">Loading accounting reports…</main>}>
          <ProtectedPage role="admin"><AdminReportsPage /></ProtectedPage>
        </Suspense>
      } />
      <Route path="/admin/chart-of-accounts" element={
        <Suspense fallback={<main className="center-state">Loading chart of accounts…</main>}>
          <ProtectedPage role="admin"><AdminChartOfAccountsPage /></ProtectedPage>
        </Suspense>
      } />
      <Route path="/admin/accounting" element={<ProtectedPage role="admin"><AdminAccountingPage /></ProtectedPage>} />
      <Route path="/admin/announcements" element={<ProtectedPage role="admin"><AdminAnnouncementsPage /></ProtectedPage>} />
      <Route path="/admin/*" element={<ProtectedPage role="admin"><AdminPage /></ProtectedPage>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
