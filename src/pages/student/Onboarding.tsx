import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { isStudentProfileComplete, readAcademicProfile } from "@/utils/studentProfile";
import type { YearOfStudy } from "@/types";
import { ArrowLeft, GraduationCap, Info } from "lucide-react";

const OTHER_OPTION = "Other";

const years: YearOfStudy[] = [
  "Year 1",
  "Year 2",
  "Year 3",
  "Year 4",
  "Year 5",
  "Postgraduate",
];

// Client-side caps (mirrored by the optional CHECK constraints in the SQL).
const MAX_UNIVERSITY = 150;
const MAX_COURSE = 150;

type UniversitiesStatus = "loading" | "ready" | "failed";

interface UniversityNameRow {
  name: string;
}

function isYear(value: string): value is YearOfStudy {
  return (years as string[]).includes(value);
}

export function StudentOnboarding() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user, profile, loading: authLoading, refreshProfile, signOut } = useAuth();
  const userId = user?.id ?? null;
  const alreadyComplete = isStudentProfileComplete(profile);

  const isMountedRef = useRef(true);
  const prefilledRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [universityNames, setUniversityNames] = useState<string[]>([]);
  const [universitiesStatus, setUniversitiesStatus] =
    useState<UniversitiesStatus>("loading");

  // universityChoice is the dropdown value. universityText is used both for
  // the "Other" box and for the text fallback when the list can't load.
  const [universityChoice, setUniversityChoice] = useState("");
  const [universityText, setUniversityText] = useState("");
  const [course, setCourse] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState<YearOfStudy | "">("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset on every mount so React StrictMode's mount/unmount/mount cycle in
  // dev doesn't leave the flag stuck at false.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // University dropdown: public-readable via RLS.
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
        console.error("StudentOnboarding: failed to load universities —", error.message);
        setUniversitiesStatus("failed");
        return;
      }

      const names = (data as UniversityNameRow[]).map((row) => row.name);
      setUniversityNames(names);
      setUniversitiesStatus(names.length > 0 ? "ready" : "failed");
    }

    loadUniversities();
    return () => {
      cancelled = true;
    };
  }, []);

  // Pre-fill once, after both the profile and the university list are known.
  // A completed student revisiting this page sees their current values.
  useEffect(() => {
    if (prefilledRef.current || !profile || universitiesStatus === "loading") return;
    prefilledRef.current = true;

    const saved = readAcademicProfile(profile);
    if (universitiesStatus === "failed") {
      setUniversityText(saved.university);
    } else if (saved.university && universityNames.includes(saved.university)) {
      setUniversityChoice(saved.university);
    } else if (saved.university === OTHER_OPTION) {
      setUniversityChoice(OTHER_OPTION); // older rows stored the literal "Other"
    } else if (saved.university) {
      setUniversityChoice(OTHER_OPTION);
      setUniversityText(saved.university);
    }
    setCourse(saved.course);
    setYearOfStudy(isYear(saved.yearOfStudy) ? saved.yearOfStudy : "");
  }, [profile, universitiesStatus, universityNames]);

  const showTextFallback = universitiesStatus === "failed";
  const usingOther = !showTextFallback && universityChoice === OTHER_OPTION;
  const showUniversityText = showTextFallback || usingOther;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const university = showUniversityText ? universityText.trim() : universityChoice.trim();
    const courseValue = course.trim();

    const errs: Record<string, string> = {};

    if (!university) {
      errs.university = showUniversityText
        ? "Enter your university's full name"
        : "Select your university";
    } else if (university.length > MAX_UNIVERSITY) {
      errs.university = `Must be ${MAX_UNIVERSITY} characters or fewer`;
    } else if (usingOther && university.toLowerCase() === OTHER_OPTION.toLowerCase()) {
      errs.university = "Enter your university's full name";
    } else if (!showUniversityText && !universityNames.includes(university)) {
      errs.university = "Select a university from the list";
    }

    if (!courseValue) errs.course = "Enter your course or programme";
    else if (courseValue.length > MAX_COURSE)
      errs.course = `Must be ${MAX_COURSE} characters or fewer`;

    if (!isYear(yearOfStudy)) errs.yearOfStudy = "Select your year of study";

    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    if (!userId || !isYear(yearOfStudy)) {
      showToast("Your session has expired. Please log in again.", "error");
      return;
    }

    setSubmitting(true);
    try {
      // .select("id") makes a silently-blocked update (0 rows) detectable
      const { data, error } = await supabase
        .from("students")
        .update({ university, course: courseValue, year_of_study: yearOfStudy })
        .eq("id", userId)
        .select("id");

      if (error || !data || data.length === 0) {
        console.error(
          "StudentOnboarding: profile update failed —",
          error?.message ?? "no row matched (blocked by RLS or missing profile)",
        );
        showToast("Failed to save. Please try again.", "error");
        return;
      }

      // Reload the cached profile so the route guard and the Explore filter
      // see the new values. navigate() below lands in the same React batch,
      // so the guard never renders the old profile.
      await refreshProfile();

      showToast("All set — here are companies for you", "success");
      if (isMountedRef.current) navigate("/explore", { replace: true });
    } catch (err) {
      console.error("StudentOnboarding: unexpected error —", err);
      showToast("Failed to save. Please try again.", "error");
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }

  async function handleLogout() {
    await signOut();
    navigate("/", { replace: true });
  }

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">
          {alreadyComplete ? "Update your studies" : "Tell us about your studies"}
        </h1>
        <p className="text-sm text-gray-500 mb-5">
          Three quick details. Everything else on your profile can wait.
        </p>

        <div className="flex items-start gap-2.5 rounded-xl bg-teal-50 border border-teal-100 px-4 py-3 mb-5">
          <Info className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
          <p className="text-sm text-teal-800">
            Companies choose which courses and years they accept. We use these
            details to show you the ones that fit, and to fill in your application
            letters. You can change them any time.
          </p>
        </div>

        <Card className="p-6">
          <div className="flex items-center gap-2 mb-5 text-teal-600">
            <GraduationCap className="w-5 h-5" />
            <span className="text-sm font-medium">Academic profile</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {showTextFallback ? (
              <div>
                <Input
                  label="University"
                  name="university"
                  placeholder="Type your university's full name"
                  maxLength={MAX_UNIVERSITY}
                  value={universityText}
                  onChange={(e) => setUniversityText(e.target.value)}
                  error={errors.university}
                  disabled={submitting}
                />
                <p className="mt-1.5 text-xs text-gray-500">
                  We couldn't load the university list, so please type it in.
                </p>
              </div>
            ) : (
              <div>
                <Select
                  label="University"
                  name="university"
                  value={universityChoice}
                  onChange={(e) => setUniversityChoice(e.target.value)}
                  error={errors.university}
                  disabled={submitting}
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
                {usingOther && (
                  <div className="mt-3">
                    <Input
                      label="Your university's name"
                      name="universityOther"
                      placeholder="e.g. Open University of Tanzania"
                      maxLength={MAX_UNIVERSITY}
                      value={universityText}
                      onChange={(e) => setUniversityText(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                )}
                <p className="mt-1.5 text-xs text-gray-500">
                  Used to connect you with your university's placement coordinator.
                </p>
              </div>
            )}

            <div>
              <Input
                label="Course / programme"
                name="course"
                placeholder="e.g. B.Sc. Land Management and Valuation"
                maxLength={MAX_COURSE}
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                error={errors.course}
                disabled={submitting}
              />
              <p className="mt-1.5 text-xs text-gray-500">
                Use your full programme name. Companies list the programmes they
                prefer, and we match against this.
              </p>
            </div>

            <div>
              <Select
                label="Year of study"
                name="yearOfStudy"
                value={yearOfStudy}
                onChange={(e) => {
                  const value = e.target.value;
                  setYearOfStudy(isYear(value) ? value : "");
                }}
                error={errors.yearOfStudy}
                disabled={submitting}
              >
                <option value="">Select your year</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
              <p className="mt-1.5 text-xs text-gray-500">
                Companies decide which years they take for field placement.
              </p>
            </div>

            <Button type="submit" className="w-full" disabled={submitting || authLoading}>
              {submitting ? "Saving..." : alreadyComplete ? "Save changes" : "Finish & explore"}
            </Button>
          </form>
        </Card>

        {alreadyComplete ? (
          <button
            onClick={() => navigate("/explore")}
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Explore
          </button>
        ) : (
          <button
            onClick={() => void handleLogout()}
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
          >
            <ArrowLeft className="w-4 h-4" /> Log out
          </button>
        )}
      </div>
    </PublicLayout>
  );
}