import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AuthError } from "@supabase/supabase-js";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { useApp } from "@/context/AppContext";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, Chrome } from "lucide-react";

type Stage = "form" | "loading";

const MAX_NAME = 150;
const MAX_EMAIL = 254;
const MAX_PASSWORD = 72; // bcrypt silently ignores anything beyond this
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// When true, signing up with an email that already has an account sends the
// user to the login page with a message. This tells anyone who tries that the
// email is registered (account enumeration). Set to false to go back to
// treating "already registered" exactly like a fresh signup.
const REVEAL_EXISTING_ACCOUNT = true;
const EXISTING_ACCOUNT_MESSAGE =
  "An account with this email already exists. Please log in.";

interface PasswordChecks {
  length: boolean;
  lower: boolean;
  upper: boolean;
  number: boolean;
  symbol: boolean;
}

function getPasswordChecks(password: string): PasswordChecks {
  return {
    length: password.length >= 6,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^a-zA-Z0-9]/.test(password),
  };
}

function isPasswordValid(password: string): boolean {
  return Object.values(getPasswordChecks(password)).every(Boolean);
}

// Supabase reports "already registered" a few different ways depending on
// configuration. Code names are checked first, with a message check as backup.
function isUserAlreadyExistsError(error: AuthError): boolean {
  const code = (error as { code?: string }).code;
  if (code === "user_already_exists" || code === "email_exists") return true;
  return error.message.toLowerCase().includes("already registered");
}

function getSignUpErrorMessage(error: AuthError): string {
  const code = (error as { code?: string }).code;
  if (
    error.status === 429 ||
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  ) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (code === "weak_password") {
    return "Password is too weak. Please choose a stronger one.";
  }
  if (code === "email_address_invalid" || code === "validation_failed") {
    return "Please enter a valid email address.";
  }
  if (code === "signup_disabled") {
    return "Sign-ups are currently unavailable. Please try again later.";
  }
  return "Failed to create account. Please try again.";
}

export function StudentSignup() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const [stage, setStage] = useState<Stage>("form");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    terms: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPasswordChecks, setShowPasswordChecks] = useState(false);

  const passwordChecks = getPasswordChecks(form.password);

  function validate(): boolean {
    const e: Record<string, string> = {};

    const name = form.fullName.trim();
    if (!name) e.fullName = "Enter your full name";
    else if (name.length > MAX_NAME) e.fullName = `Must be ${MAX_NAME} characters or fewer`;

    const email = form.email.trim();
    if (!email) e.email = "Enter your email";
    else if (!EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL)
      e.email = "Enter a valid email";

    if (!form.password) e.password = "Enter a password";
    else if (!isPasswordValid(form.password)) e.password = "Password does not meet requirements";

    if (!form.terms) e.terms = "You must accept the terms to continue";

    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function redirectToLogin(email: string) {
    // The login page shows the message once, pre-fills the email, then clears
    // this state so a refresh doesn't repeat it.
    navigate("/student/login", {
      replace: true,
      state: { message: EXISTING_ACCOUNT_MESSAGE, email },
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setStage("loading");
    const email = form.email.trim().toLowerCase();

    const { data, error } = await supabase.auth.signUp({
      email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/verify-email`,
        // Read by the handle_new_user() trigger. role must stay exactly
        // 'student': the trigger ignores anything else, and nothing in
        // this file should ever send 'admin'.
        data: {
          role: "student",
          full_name: form.fullName.trim(),
        },
      },
    });

    if (error) {
      if (REVEAL_EXISTING_ACCOUNT && isUserAlreadyExistsError(error)) {
        redirectToLogin(email);
        return;
      }
      // Weak password, rate limit, invalid email, etc. stay on this page.
      console.error("StudentSignup: signUp failed —", error.message);
      showToast(getSignUpErrorMessage(error), "error");
      setStage("form");
      return;
    }

    // With "Confirm email" on, Supabase does NOT return an error for an
    // address that already has a confirmed account. It returns success with a
    // placeholder user whose `identities` array is empty.
    if (
      REVEAL_EXISTING_ACCOUNT &&
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      redirectToLogin(email);
      return;
    }

    // With REVEAL_EXISTING_ACCOUNT off, an existing account also lands here
    // and looks identical to a real signup, so the email is never confirmed
    // to exist.
    showToast("Verification email sent", "success");
    navigate("/verify-email", { replace: true, state: { email } });
  }

  function handleGoogleSignIn() {
    // TEMPORARY: the Google Cloud project backing this Supabase project's
    // OAuth client is currently suspended, so the Google provider cannot be
    // enabled in Supabase yet. Calling supabase.auth.signInWithOAuth here
    // would fail with a provider-not-enabled error.
    //
    // To re-enable once the Google Cloud project is restored:
    //   1. Supabase Dashboard → Authentication → Providers → Google → enable it.
    //   2. Replace this function body with:
    //        const { error } = await supabase.auth.signInWithOAuth({
    //          provider: "google",
    //          options: { redirectTo: `${window.location.origin}/explore` },
    //        });
    //        if (error) {
    //          console.error("StudentSignup: Google sign-in failed —", error.message);
    //          showToast("Google sign-in failed. Please try again.", "error");
    //        }
    //      signInWithOAuth redirects the browser away immediately on success,
    //      so there's no further navigation to add here.
    showToast(
      "Google sign-in is temporarily unavailable. Please use email/password instead.",
      "info",
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-12">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Create your student account</h1>
        <p className="text-sm text-gray-500 mb-6">
          Start discovering field placements in minutes.
        </p>
        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Full name"
              name="fullName"
              placeholder="Amina Hassan"
              maxLength={MAX_NAME}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              error={errors.fullName}
              disabled={stage === "loading"}
            />
            <Input
              label="Email"
              name="email"
              type="email"
              placeholder="you@students.uni.ac.tz"
              maxLength={MAX_EMAIL}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={errors.email}
              disabled={stage === "loading"}
            />
            <div>
              <Input
                label="Password"
                name="password"
                type="password"
                placeholder="At least 6 characters"
                maxLength={MAX_PASSWORD}
                value={form.password}
                onChange={(e) => {
                  setForm({ ...form, password: e.target.value });
                  setShowPasswordChecks(true);
                }}
                error={errors.password}
                disabled={stage === "loading"}
              />
              {showPasswordChecks && (
                <div className="mt-2 space-y-1.5">
                  <PasswordRequirement label="At least 6 characters" met={passwordChecks.length} />
                  <PasswordRequirement label="One lowercase letter" met={passwordChecks.lower} />
                  <PasswordRequirement label="One uppercase letter" met={passwordChecks.upper} />
                  <PasswordRequirement label="One number" met={passwordChecks.number} />
                  <PasswordRequirement label="One symbol (!@#$...)" met={passwordChecks.symbol} />
                </div>
              )}
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="text-sm text-gray-600">
                I agree to the{" "}
                <Link to="/terms" className="text-teal-600 hover:underline">
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link to="/privacy" className="text-teal-600 hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {errors.terms && <p className="text-xs text-red-500 -mt-2">{errors.terms}</p>}
            <Button
              type="submit"
              className="w-full"
              disabled={stage === "loading"}
            >
              {stage === "loading" ? (
                <>
                  <Spinner className="w-4 h-4" /> Creating account...
                </>
              ) : (
                "Create account"
              )}
            </Button>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-white px-3 text-gray-400">or</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleGoogleSignIn}
            disabled={stage === "loading"}
          >
            <Chrome className="w-4 h-4 mr-2" />
            Continue with Google
          </Button>

          <p className="mt-5 text-center text-sm text-gray-500">
            Already have an account?{" "}
            <Link to="/student/login" className="text-teal-600 font-medium hover:underline">
              Log in
            </Link>
          </p>
        </Card>
      </div>
    </PublicLayout>
  );
}

function PasswordRequirement({ label, met }: { label: string; met: boolean }) {
  return (
    <p className={`text-xs flex items-center gap-1.5 ${met ? "text-green-600" : "text-red-500"}`}>
      <span className={`w-3 h-3 rounded-full flex items-center justify-center text-white ${met ? "bg-green-500" : "bg-red-400"}`}>
        {met ? "✓" : "!"}
      </span>
      {label}
    </p>
  );
}