import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { clearAdminSession, markAdminSession } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { Shield, AlertCircle } from "lucide-react";

const GENERIC_ERROR = "Invalid admin credentials.";
const MAX_EMAIL = 254;
const MAX_PASSWORD = 72; // bcrypt ignores anything beyond this
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminLogin() {
  const navigate = useNavigate();
  const isMountedRef = useRef(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reset on mount so React StrictMode's mount/unmount/mount cycle in dev
  // doesn't leave the flag stuck at false.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError("");

    const cleanEmail = email.trim().toLowerCase();
    if (
      !EMAIL_PATTERN.test(cleanEmail) ||
      cleanEmail.length > MAX_EMAIL ||
      !password ||
      password.length > MAX_PASSWORD
    ) {
      setError(GENERIC_ERROR);
      return;
    }

    setSubmitting(true);

    // Set the marker BEFORE signing in. The moment sign-in succeeds, the
    // auth provider starts resolving the role, which can finish before this
    // page gets its next await back. If the marker were set after, that
    // resolution could see "admin without a marker" and sign the admin out.
    // Every failure path below clears it again.
    markAdminSession();

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError || !data.user) {
        clearAdminSession();
        if (isMountedRef.current) {
          setError(
            signInError?.status === 429
              ? "Too many attempts. Please wait a moment and try again."
              : GENERIC_ERROR,
          );
        }
        return;
      }

      // Confirm this user really is an admin. RLS on `admins` only returns a
      // row to admins, so anyone else gets null here.
      const { data: adminRow, error: adminError } = await supabase
        .from("admins")
        .select("id")
        .eq("id", data.user.id)
        .maybeSingle();

      if (adminError) {
        console.error("AdminLogin: admin lookup failed —", adminError.message);
      }

      if (adminError || !adminRow) {
        clearAdminSession();
        await supabase.auth.signOut();
        if (isMountedRef.current) setError(GENERIC_ERROR);
        return;
      }

      // The marker is already set. If this page has been swapped for the
      // loader by now, the route guard performs the same redirect.
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      console.error("AdminLogin: unexpected error —", err);
      clearAdminSession();
      if (isMountedRef.current) setError("Login failed. Please try again.");
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }

  return (
    <AdminLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <Card className="p-8">
          <div className="w-14 h-14 rounded-full bg-gray-900 flex items-center justify-center mx-auto mb-5">
            <Shield className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900 text-center mb-1">
            Admin Console
          </h1>
          <p className="text-sm text-gray-500 text-center mb-6">
            Sign in to manage company approvals and platform reports.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="admin@theplatform.co.tz"
              maxLength={MAX_EMAIL}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              maxLength={MAX_PASSWORD}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3"
              >
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <p className="text-sm text-red-600">{error}</p>
              </div>
            )}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign in to Admin"}
            </Button>
          </form>

          <div className="mt-6 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3">
            <p className="text-xs text-gray-500 text-center">
              Admin credentials were set during database seeding.
            </p>
          </div>
        </Card>
      </div>
    </AdminLayout>
  );
}