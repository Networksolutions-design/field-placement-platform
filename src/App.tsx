import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  Navigate,
} from "react-router-dom";
import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { AppProvider } from "@/context/AppContext";
import { ToastContainer } from "@/components/ui/Toast";
import { useAuth, type Role } from "@/context/AuthContext";
import { PageWrapper } from "@/components/motion/PageWrapper";
import { isStudentProfileComplete } from "@/utils/studentProfile";

import { Landing } from "@/pages/Landing";
import { StudentLogin } from "@/pages/student/Login";
import { StudentSignup } from "@/pages/student/Signup";
import { StudentOnboarding } from "@/pages/student/Onboarding";
import { VerifyEmailPage } from "@/pages/VerifyEmailPage";
import { CompanyLogin } from "@/pages/company/Login";
import { CompanyDetail } from "@/pages/company/Detail";
import { CompanyDashboard } from "@/pages/company/Dashboard";
import { AdminLogin } from "@/pages/admin/Login";
import { AdminDashboard } from "@/pages/admin/Dashboard";
import { AdminCompanyReview } from "@/pages/admin/CompanyReview";
import { Explore } from "@/pages/student/Explore";
import { StudentProfile } from "@/pages/student/Profile";
import { InstitutionRegister } from "@/pages/institution/Register";
import { UniversityDashboard } from "@/pages/university/Dashboard";
import { Terms } from "@/pages/Terms";
import { Privacy } from "@/pages/Privacy";
import { PlaceholderPage } from "@/pages/Placeholder";

type AppRole = Exclude<Role, null>;

// Where each role lands. Used for every "wrong place" redirect, so nothing
// ever defaults to /explore by accident.
function homeFor(role: AppRole): string {
  if (role === "admin") return "/admin/dashboard";
  if (role === "company") return "/company/dashboard";
  if (role === "university") return "/university/dashboard";
  return "/explore";
}

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-gray-500 text-sm">Loading…</div>
    </div>
  );
}

function CenteredMessage({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-sm w-full bg-white rounded-xl shadow-sm p-6 text-center">
        <h1 className="text-lg font-semibold text-gray-900 mb-1">{title}</h1>
        <p className="text-sm text-gray-500 mb-5">{body}</p>
        <div className="flex flex-col gap-2">{children}</div>
      </div>
    </div>
  );
}

// Signed in, but the role lookup itself failed (network, JWT, etc.). We don't
// guess a role, and we don't spin forever.
function IdentityErrorScreen() {
  const { refreshProfile, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    setRetrying(true);
    await refreshProfile();
    setRetrying(false);
  }

  return (
    <CenteredMessage
      title="We couldn't load your account"
      body="Something went wrong while checking your access. Please try again."
    >
      <button
        onClick={handleRetry}
        disabled={retrying}
        className="px-4 py-2.5 rounded-lg text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-60"
      >
        {retrying ? "Retrying…" : "Try again"}
      </button>
      <button
        onClick={() => void signOut()}
        className="px-4 py-2.5 rounded-lg text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50"
      >
        Sign out
      </button>
    </CenteredMessage>
  );
}

// Signed in and the lookups succeeded, but this account has no profile row.
function NoProfileScreen() {
  const { signOut } = useAuth();
  return (
    <CenteredMessage
      title="No profile found for this account"
      body="You're signed in, but there's no student, company, university or admin profile attached to it."
    >
      <button
        onClick={() => void signOut()}
        className="px-4 py-2.5 rounded-lg text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50"
      >
        Sign out
      </button>
    </CenteredMessage>
  );
}

function SessionGuard({ children }: { children: ReactNode }) {
  const { user, role, loading, emailVerified, profile } = useAuth();
  const location = useLocation();
  const path = location.pathname;

  // `loading` is derived in AuthContext: it is true until the role for the
  // CURRENT user has been resolved, so nothing below can run on a stale role.
  if (loading) return <FullScreenLoader />;
  if (!user) return <>{children}</>;

  if (role === "admin") {
    if (path === "/" || path === "/admin/login") {
      return <Navigate to="/admin/dashboard" replace />;
    }
    return <>{children}</>;
  }

  if (!emailVerified) {
    const unverifiedAllowedPaths = [
      "/",
      "/student/signup",
      "/verify-email",
      "/institution/register",
      "/student/login",
      "/company/login",
      "/admin/login",
      "/terms",
      "/privacy",
    ];
    if (!unverifiedAllowedPaths.includes(path)) {
      return <Navigate to="/verify-email" replace />;
    }
    return <>{children}</>;
  }

  // A null role (lookup failed, or no profile row) makes none of the branches
  // below match, so no redirect happens on an unknown role. RequireRole shows
  // the right screen on protected routes.
  if (role === "student") {
    if (
      path === "/" ||
      path.startsWith("/student/login") ||
      path.startsWith("/student/signup") ||
      path === "/verify-email"
    ) {
      // Students who haven't given their university, course and year go
      // straight to onboarding instead of bouncing through /explore.
      const target = isStudentProfileComplete(profile) ? "/explore" : "/student/onboarding";
      return <Navigate to={target} replace />;
    }
  }

  if (role === "company") {
    if (path === "/" || path.startsWith("/company/login") || path === "/verify-email") {
      return <Navigate to="/company/dashboard" replace />;
    }
  }

  if (role === "university") {
    if (path === "/" || path === "/verify-email") {
      return <Navigate to="/university/dashboard" replace />;
    }
  }

  return <>{children}</>;
}

function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: AppRole[];
  children: ReactNode;
}) {
  const { user, role, loading, emailVerified, identityError } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;

  if (!user) {
    // Admin-only routes send signed-out visitors to the admin login.
    const loginPath =
      allowedRoles.length === 1 && allowedRoles[0] === "admin" ? "/admin/login" : "/";
    return <Navigate to={loginPath} replace state={{ from: location }} />;
  }

  if (identityError) return <IdentityErrorScreen />;
  if (!role) return <NoProfileScreen />;

  if (role === "admin") {
    return allowedRoles.includes("admin") ? (
      <>{children}</>
    ) : (
      <Navigate to={homeFor("admin")} replace />
    );
  }

  if (!emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (!allowedRoles.includes(role)) {
    return <Navigate to={homeFor(role)} replace />;
  }

  return <>{children}</>;
}

// Students must have given their university, course and year before they can
// browse. Always nested INSIDE RequireRole, which has already handled
// loading, signed-out and wrong-role cases. Universities and admins pass
// straight through. /profile is deliberately NOT wrapped, so an incomplete
// student can still reach it and log out.
function RequireCompletedProfile({ children }: { children: ReactNode }) {
  const { role, profile, loading } = useAuth();

  if (loading) return <FullScreenLoader />;

  if (role === "student" && !isStudentProfileComplete(profile)) {
    return <Navigate to="/student/onboarding" replace />;
  }

  return <>{children}</>;
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        {/* Public routes */}
        <Route path="/" element={<PageWrapper><Landing /></PageWrapper>} />
        <Route path="/student/login" element={<PageWrapper><StudentLogin /></PageWrapper>} />
        <Route path="/student/signup" element={<PageWrapper><StudentSignup /></PageWrapper>} />
        <Route path="/verify-email" element={<PageWrapper><VerifyEmailPage /></PageWrapper>} />
        <Route path="/company/login" element={<PageWrapper><CompanyLogin /></PageWrapper>} />
        <Route path="/institution/register" element={<PageWrapper><InstitutionRegister /></PageWrapper>} />
        <Route path="/terms" element={<PageWrapper><Terms /></PageWrapper>} />
        <Route path="/privacy" element={<PageWrapper><Privacy /></PageWrapper>} />

        {/* Student routes */}
        <Route
          path="/student/onboarding"
          element={
            <RequireRole allowedRoles={["student"]}>
              <PageWrapper><StudentOnboarding /></PageWrapper>
            </RequireRole>
          }
        />
        <Route
          path="/explore"
          element={
            <RequireRole allowedRoles={["student", "university"]}>
              <RequireCompletedProfile>
                <PageWrapper><Explore /></PageWrapper>
              </RequireCompletedProfile>
            </RequireRole>
          }
        />
        <Route
          path="/company/:id"
          element={
            <RequireRole allowedRoles={["student", "university", "admin"]}>
              <RequireCompletedProfile>
                <PageWrapper><CompanyDetail /></PageWrapper>
              </RequireCompletedProfile>
            </RequireRole>
          }
        />
        <Route
          path="/profile"
          element={
            <RequireRole allowedRoles={["student"]}>
              <PageWrapper><StudentProfile /></PageWrapper>
            </RequireRole>
          }
        />

        {/* Company routes */}
        <Route
          path="/company/dashboard"
          element={
            <RequireRole allowedRoles={["company"]}>
              <PageWrapper><CompanyDashboard /></PageWrapper>
            </RequireRole>
          }
        />
        <Route
          path="/company/profile/complete"
          element={
            <RequireRole allowedRoles={["company"]}>
              <PageWrapper><InstitutionRegister mode="complete" /></PageWrapper>
            </RequireRole>
          }
        />

        {/* University routes */}
        <Route
          path="/university/dashboard"
          element={
            <RequireRole allowedRoles={["university"]}>
              <PageWrapper><UniversityDashboard /></PageWrapper>
            </RequireRole>
          }
        />

        {/* Admin routes */}
        <Route path="/admin/login" element={<PageWrapper><AdminLogin /></PageWrapper>} />
        <Route
          path="/admin/dashboard"
          element={
            <RequireRole allowedRoles={["admin"]}>
              <PageWrapper><AdminDashboard /></PageWrapper>
            </RequireRole>
          }
        />
        <Route
          path="/admin/company/:id"
          element={
            <RequireRole allowedRoles={["admin"]}>
              <PageWrapper><AdminCompanyReview /></PageWrapper>
            </RequireRole>
          }
        />

        {/* Placeholder */}
        <Route
          path="/university/:id"
          element={
            <RequireRole allowedRoles={["student", "university", "admin"]}>
              <PageWrapper><PlaceholderPage
                title="University profile"
                description="Public university profile page."
                ctaLabel="Back to home"
                ctaTo="/"
              /></PageWrapper>
            </RequireRole>
          }
        />
      </Routes>
    </AnimatePresence>
  );
}

function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <SessionGuard>
          <AnimatedRoutes />
        </SessionGuard>
        <ToastContainer />
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;