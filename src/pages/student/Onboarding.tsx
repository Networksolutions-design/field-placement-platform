import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import type { YearOfStudy } from "@/types";
import { ArrowLeft, GraduationCap } from "lucide-react";

const OTHER_OPTION = "Other";

const years: YearOfStudy[] = [
  "Year 1",
  "Year 2",
  "Year 3",
  "Year 4",
  "Year 5",
  "Postgraduate",
];

// Client-side caps. The database has no length CHECK constraints on these yet.
const MAX_UNIVERSITY = 150;
const MAX_PROGRAMME = 150;
const MAX_BIO = 1000;

type UniversitiesStatus = "loading" | "ready" | "failed";

interface UniversityNameRow {
  name: string;
}

interface OnboardingForm {
  university: string;
  programme: string;
  yearOfStudy: YearOfStudy;
  bio: string;
}

function isYear(value: string): value is YearOfStudy {
  return (years as string[]).includes(value);
}

export function StudentOnboarding() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user, loading: authLoading, refreshProfile } = useAuth();
  const userId = user?.id ?? null;

  const isMountedRef = useRef(true);
  const [submitting, setSubmitting] = useState(false);
  const [universityNames, setUniversityNames] = useState<string[]>([]);
  const [universitiesStatus, setUniversitiesStatus] =
    useState<UniversitiesStatus>("loading");

  const [form, setForm] = useState<OnboardingForm>({
    university: "",
    programme: "",
    yearOfStudy: "Year 3",
    bio: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset on every mount so React StrictMode's mount/unmount/mount cycle in dev
  // doesn't leave the flag stuck at false.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Load the university dropdown from the master list (public-readable via RLS).
  useEffect(() => {
    let cancelled = false;

    async function loadUniversities() {
      const { data, error } = await supabase
        .from("universities_master_list")
        .select("name")
        .eq("active", true)
        .order("name");

      if (cancelled) return;

      if (error) {
        console.error(
          "StudentOnboarding: failed to load universities —",
          error.message,
        );
        setUniversitiesStatus("failed");
        return;
      }

      const names = (data as UniversityNameRow[]).map((row) => row.name);
      if (names.length === 0) {
        console.warn("StudentOnboarding: universities_master_list returned no active rows");
      }
      setUniversityNames(names);
      setUniversitiesStatus(names.length > 0 ? "ready" : "failed");
    }

    loadUniversities();

    return () => {
      cancelled = true;
    };
  }, []);

  const showTextFallback = universitiesStatus === "failed";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const university = form.university.trim();
    const programme = form.programme.trim();
    const bio = form.bio.trim();

    const errs: Record<string, string> = {};

    if (!university) {
      errs.university = showTextFallback
        ? "Enter your university"
        : "Select your university";
    } else if (university.length > MAX_UNIVERSITY) {
      errs.university = `Must be ${MAX_UNIVERSITY} characters or fewer`;
    } else if (
      !showTextFallback &&
      university !== OTHER_OPTION &&
      !universityNames.includes(university)
    ) {
      errs.university = "Select a university from the list";
    }

    if (!programme) {
      errs.programme = "Enter your course";
    } else if (programme.length > MAX_PROGRAMME) {
      errs.programme = `Must be ${MAX_PROGRAMME} characters or fewer`;
    }

    if (!isYear(form.yearOfStudy)) {
      errs.yearOfStudy = "Select your year";
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    if (!userId) {
      showToast("Your session has expired. Please log in again.", "error");
      return;
    }

    setSubmitting(true);

    try {
      // .select("id") makes a silently-blocked update (0 rows) detectable
      const { data, error } = await supabase
        .from("students")
        .update({
          university,
          course: programme,
          year_of_study: form.yearOfStudy,
          bio: bio || null,
        })
        .eq("id", userId)
        .select("id");

      if (error || !data || data.length === 0) {
        console.error(
          "StudentOnboarding: profile update failed —",
          error?.message ?? "no row matched (blocked by RLS or missing profile)",
        );
        showToast("Failed to save profile. Please try again.", "error");
        return;
      }

      // Reload the cached profile in AuthContext so other pages see the new values
      await refreshProfile();

      showToast("Profile set up — welcome aboard!", "success");
      if (isMountedRef.current) navigate("/explore");
    } catch (err) {
      console.error("StudentOnboarding: unexpected error —", err);
      showToast("Failed to save profile. Please try again.", "error");
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">
          Tell us about your studies
        </h1>
        <p className="text-sm text-gray-500 mb-6">
          We use this to match you with the right field placements.
        </p>
        <Card className="p-6">
          <div className="flex items-center gap-2 mb-5 text-teal-600">
            <GraduationCap className="w-5 h-5" />
            <span className="text-sm font-medium">Academic profile</span>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            {showTextFallback ? (
              <div>
                <Input
                  label="University"
                  name="university"
                  placeholder="Type your university's full name"
                  maxLength={MAX_UNIVERSITY}
                  value={form.university}
                  onChange={(e) =>
                    setForm({ ...form, university: e.target.value })
                  }
                  error={errors.university}
                />
                <p className="mt-1.5 text-xs text-gray-500">
                  We couldn't load the university list, so please type it in.
                </p>
              </div>
            ) : (
              <Select
                label="University"
                name="university"
                value={form.university}
                onChange={(e) =>
                  setForm({ ...form, university: e.target.value })
                }
                error={errors.university}
              >
                <option value="">
                  {universitiesStatus === "loading"
                    ? "Loading universities…"
                    : "Select your university"}
                </option>
                {universityNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value={OTHER_OPTION}>{OTHER_OPTION}</option>
              </Select>
            )}
            <Input
              label="Course / programme"
              name="programme"
              placeholder="e.g. B.Sc. Land Management and Valuation"
              maxLength={MAX_PROGRAMME}
              value={form.programme}
              onChange={(e) => setForm({ ...form, programme: e.target.value })}
              error={errors.programme}
            />
            <Select
              label="Year of study"
              name="yearOfStudy"
              value={form.yearOfStudy}
              onChange={(e) => {
                const value = e.target.value;
                if (isYear(value)) setForm({ ...form, yearOfStudy: value });
              }}
              error={errors.yearOfStudy}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Textarea
              label="Short bio (optional)"
              name="bio"
              rows={3}
              placeholder="Tell companies a bit about your interests and goals."
              value={form.bio}
              onChange={(e) =>
                setForm({ ...form, bio: e.target.value.slice(0, MAX_BIO) })
              }
            />
            <Button
              type="submit"
              className="w-full"
              disabled={submitting || authLoading}
            >
              {submitting ? "Saving..." : "Finish & explore"}
            </Button>
          </form>
        </Card>
        <button
          onClick={() => navigate("/explore")}
          className="mt-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="w-4 h-4" /> Skip for now
        </button>
      </div>
    </PublicLayout>
  );
}