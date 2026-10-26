import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { supabase } from "@/lib/supabase";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Button } from "@/components/ui/Button";
import { Mail, CheckCircle2 } from "lucide-react";

export function VerifyEmailPage() {
  const { user, role, loading, emailVerified, refreshEmailVerified } = useAuth();
  const { showToast } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [checking, setChecking] = useState(false);
  const [redirected, setRedirected] = useState(false);

  // Email to display: prefer the live session's email (e.g. if they revisit this page
  // after confirming), fall back to what Signup.tsx passed via navigation state,
  // since `user` is null immediately after signup (no session until confirmed).
  const displayEmail = user?.email ?? (location.state as { email?: string } | null)?.email ?? "your email";

  function getRedirectPath(): string {
    if (role === "company") return "/company/dashboard";
    if (role === "university") return "/university/dashboard";
    return "/student/onboarding";
  }

  // React to the session appearing via cross-tab sync (AuthContext's onAuthStateChange
  // picks this up automatically once the user clicks the link in another tab).
  useEffect(() => {
    if (redirected) return;
    if (!loading && user && emailVerified) {
      setRedirected(true);
      navigate(getRedirectPath(), { replace: true });
    }
  }, [loading, user, emailVerified, role, redirected, navigate]);

  async function handleCheckNow() {
    setChecking(true);
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setChecking(false);
      showToast("Not verified yet — click the link in your email first.", "error");
      return;
    }
    const ok = await refreshEmailVerified();
    setChecking(false);
    if (ok) {
      setRedirected(true);
      navigate(getRedirectPath(), { replace: true });
    } else {
      showToast("Not verified yet — click the link in your email first.", "error");
    }
  }

  async function handleResend() {
    if (displayEmail === "your email") {
      showToast("Couldn't find your email — try signing up again.", "error");
      return;
    }
    const { error } = await supabase.auth.resend({ type: "signup", email: displayEmail });
    if (error) {
      showToast(
        error.message.toLowerCase().includes("security")
          ? "Please wait a bit before requesting another email."
          : "Couldn't resend — try again shortly.",
        "error"
      );
    } else {
      showToast("Verification email resent", "success");
    }
  }

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white rounded-xl shadow-sm p-8 text-center">
          <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center mx-auto mb-5">
            <Mail className="w-7 h-7 text-teal-600" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">
            Check your email
          </h1>
          <p className="text-sm text-gray-600 mb-6">
            We sent a verification link to{" "}
            <span className="font-medium text-gray-900">{displayEmail}</span>
            . Click it, then come back here — this page will update automatically.
          </p>
          <Button className="w-full" onClick={handleCheckNow} disabled={checking}>
            <CheckCircle2 className="w-4 h-4" />
            {checking ? "Checking..." : "I've verified — continue"}
          </Button>
          <button
            onClick={handleResend}
            className="mt-3 text-sm text-teal-600 font-medium hover:underline"
          >
            Resend verification email
          </button>
          <p className="text-xs text-gray-400 mt-4">
            Didn't receive it? Check your spam folder and mark it as "Not spam" so future emails go to your inbox.
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}