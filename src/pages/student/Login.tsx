import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { AuthError } from "@supabase/supabase-js";
import { useApp } from "@/context/AppContext";
import { Spinner } from "@/components/ui/Spinner";
import { supabase } from "@/lib/supabase";
import { Chrome, AlertCircle } from "lucide-react";

const MAX_EMAIL = 254;
const MAX_PASSWORD = 72;
const MAX_REDIRECT_MESSAGE = 200;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MSG_INVALID = "Invalid email or password.";
const MSG_RATE_LIMIT = "Too many attempts. Please wait a moment and try again.";
const MSG_GENERIC = "Login failed. Please try again.";
const MSG_UNVERIFIED = "Please verify your email first.";

type LoginFailure = "invalid" | "unverified" | "rate_limit" | "generic";

function classifyLoginError(error: AuthError): LoginFailure {
  const code = (error as { code?: string }).code;
  const message = error.message.toLowerCase();

  if (
    error.status === 429 ||
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    message.includes("rate")
  ) {
    return "rate_limit";
  }
  if (code === "email_not_confirmed" || message.includes("not confirmed")) {
    return "unverified";
  }
  if (
    code === "invalid_credentials" ||
    message.includes("invalid login credentials")
  ) {
    return "invalid";
  }
  return "generic";
}

// Navigation state arrives as `unknown`. Narrow it field by field, and cap
// lengths, rather than trusting its shape.
interface LoginRedirectState {
  message?: string;
  email?: string;
}

function readRedirectState(value: unknown): LoginRedirectState {
  if (typeof value !== "object" || value === null) return {};
  const v = value as Record<string, unknown>;
  const message =
    typeof v.message === "string" && v.message.trim()
      ? v.message.trim().slice(0, MAX_REDIRECT_MESSAGE)
      : undefined;
  const email =
    typeof v.email === "string" && v.email.length <= MAX_EMAIL ? v.email : undefined;
  return { message, email };
}

export function StudentLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useApp();

  const isMountedRef = useRef(true);
  const redirectHandledRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showVerifyLink, setShowVerifyLink] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Message handed over by another page (e.g. signup found an existing
  // account). Show it once, pre-fill the email, then clear the navigation
  // state so a refresh or the back button doesn't repeat it. The ref also
  // stops React StrictMode's double-run from showing it twice in dev.
  useEffect(() => {
    if (redirectHandledRef.current) return;
    const { message, email } = readRedirectState(location.state);
    if (!message && !email) return;

    redirectHandledRef.current = true;
    if (email) setForm((prev) => ({ ...prev, email }));
    if (message) showToast(message, "info");
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, showToast]);

  function validate(): boolean {
    const e: Record<string, string> = {};

    const email = form.email.trim();
    if (!email) e.email = "Enter your email";
    else if (!EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL)
      e.email = "Enter a valid email";

    if (!form.password) e.password = "Enter your password";
    else if (form.password.length > MAX_PASSWORD)
      e.password = `Must be ${MAX_PASSWORD} characters or fewer`;

    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setFormError(null);
    setShowVerifyLink(false);
    if (!validate()) return;

    setSubmitting(true);
    const email = form.email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: form.password,
      });

      if (!isMountedRef.current) return;

      if (error) {
        console.error(
          "StudentLogin: signInWithPassword failed —",
          (error as { code?: string }).code ?? "no_code",
          error.message,
        );
        const failure = classifyLoginError(error);
        if (failure === "invalid") setFormError(MSG_INVALID);
        else if (failure === "rate_limit") setFormError(MSG_RATE_LIMIT);
        else if (failure === "unverified") {
          setFormError(MSG_UNVERIFIED);
          setShowVerifyLink(true);
        } else setFormError(MSG_GENERIC);
        return;
      }

      if (!data.session) {
        console.error("StudentLogin: sign-in returned no session");
        setFormError(MSG_GENERIC);
        return;
      }

      navigate("/explore", { replace: true });
    } catch (err) {
      console.error("StudentLogin: unexpected error —", err);
      if (isMountedRef.current) setFormError(MSG_GENERIC);
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }

  function handleGoogleSignIn() {
    // TEMPORARY: the Google Cloud project behind this app's OAuth client is
    // suspended, so the Google provider can't be enabled in Supabase yet.
    // To re-enable later:
    //   1. Supabase Dashboard → Authentication → Providers → Google → enable.
    //   2. Replace this body with:
    //        const { error } = await supabase.auth.signInWithOAuth({
    //          provider: "google",
    //          options: { redirectTo: `${window.location.origin}/explore` },
    //        });
    showToast(
      "Google sign-in is temporarily unavailable. Please use email/password instead.",
      "info",
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-4 py-12">
      <div className="flex w-full max-w-sm mx-auto overflow-hidden bg-white rounded-lg shadow-lg dark:bg-gray-800 lg:max-w-4xl">
        {/* Left image column — hidden below lg */}
        <div
          className="hidden lg:block lg:w-1/2 bg-cover bg-center"
          style={{
            backgroundImage: "url('/images/download_(1).jpg')",
            backgroundPosition: "80% center",
          }}
        />

        {/* Right form column */}
        <div className="w-full px-6 py-8 md:px-8 lg:w-1/2">
          {/* Wordmark */}
          <div className="flex justify-center mx-auto mb-1">
            <span className="text-2xl font-bold tracking-wide text-teal-600">
              the platform
            </span>
          </div>

          <p className="mt-2 text-xl text-center text-gray-600 dark:text-gray-200">
            Welcome back, Student
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="student-email"
                className="block mb-2 text-sm font-medium text-gray-600 dark:text-gray-200"
              >
                Email Address
              </label>
              <input
                id="student-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={MAX_EMAIL}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                disabled={submitting}
                className="block w-full px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 focus:border-teal-500 focus:ring-opacity-40 dark:focus:border-teal-400 focus:outline-none focus:ring focus:ring-teal-300 transition-colors duration-200 disabled:opacity-60"
                placeholder="you@students.uni.ac.tz"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-500">{errors.email}</p>
              )}
            </div>

            <div>
              <div className="flex justify-between items-center">
                <label
                  htmlFor="student-password"
                  className="block mb-2 text-sm font-medium text-gray-600 dark:text-gray-200"
                >
                  Password
                </label>
                <span className="text-xs text-gray-500 dark:text-gray-300 mb-2 cursor-default select-none">
                  Forgot Password?
                </span>
              </div>
              <input
                id="student-password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={MAX_PASSWORD}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                disabled={submitting}
                className="block w-full px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 focus:border-teal-500 focus:ring-opacity-40 dark:focus:border-teal-400 focus:outline-none focus:ring focus:ring-teal-300 transition-colors duration-200 disabled:opacity-60"
                placeholder="••••••••"
              />
              {errors.password && (
                <p className="mt-1 text-xs text-red-500">{errors.password}</p>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3"
              >
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-red-600">{formError}</p>
                  {showVerifyLink && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate("/verify-email", {
                          state: { email: form.email.trim().toLowerCase() },
                        })
                      }
                      className="mt-1 text-sm text-teal-600 font-medium hover:underline"
                    >
                      Resend verification email
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="mt-6">
              <button
                type="submit"
                disabled={submitting}
                className="w-full px-6 py-3 text-sm font-medium tracking-wide text-white capitalize transition-colors duration-300 transform bg-teal-600 rounded-lg hover:bg-teal-700 focus:outline-none focus:ring focus:ring-teal-300 focus:ring-opacity-50 disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Spinner className="w-4 h-4" /> Signing in...
                  </>
                ) : (
                  "Sign In"
                )}
              </button>
            </div>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-white px-3 text-gray-400">or</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium border border-gray-300 rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors disabled:opacity-60"
          >
            <Chrome className="w-4 h-4" />
            Continue with Google
          </button>

          <div className="flex items-center justify-between mt-4">
            <span className="w-1/5 border-b dark:border-gray-600 md:w-1/4" />
            <Link
              to="/student/signup"
              className="text-xs text-gray-500 uppercase dark:text-gray-400 hover:underline"
            >
              or sign up
            </Link>
            <span className="w-1/5 border-b dark:border-gray-600 md:w-1/4" />
          </div>
        </div>
      </div>
    </div>
  );
}