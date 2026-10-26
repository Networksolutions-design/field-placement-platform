import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentType,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  GraduationCap,
  BookOpen,
  Calendar,
  Camera,
  X,
  Plus,
  Phone,
  Globe,
  Link2,
  Pencil,
  Check,
  LogOut,
  Briefcase,
  Image as ImageIcon,
} from "lucide-react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { useData } from "@/context/DataContext";
import { supabase } from "@/lib/supabase";

const GRAD_YEARS = ["2026", "2027", "2028", "2029", "2030"];

const MAX_BIO = 1000;
const MAX_SKILLS = 30;
const MAX_LANGUAGES = 10;
const MAX_TAG_LENGTH = 40;
const MAX_URL_LENGTH = 300;
const PHONE_PATTERN = /^[0-9+()\-\s]{0,20}$/;

const STUDENT_COLUMNS =
  "full_name, university, course, year_of_study, bio, skills, languages, phone, portfolio_url, expected_graduation_year, photo_url, featured_photo_urls";

interface StudentProfileData {
  full_name: string;
  university: string;
  course: string;
  year_of_study: string;
  bio: string | null;
  skills: string[];
  languages: string[];
  phone: string | null;
  portfolio_url: string | null;
  expected_graduation_year: number | null;
  photo_url: string | null;
  featured_photo_urls: string[];
}

interface RawStudentRow {
  full_name: string;
  university: string;
  course: string;
  year_of_study: string;
  bio: string | null;
  skills: unknown;
  languages: unknown;
  phone: string | null;
  portfolio_url: string | null;
  expected_graduation_year: number | null;
  photo_url: string | null;
  featured_photo_urls: unknown;
}

type EditableFields = Pick<
  StudentProfileData,
  | "bio"
  | "phone"
  | "portfolio_url"
  | "expected_graduation_year"
  | "skills"
  | "languages"
>;

interface ApplicationItem {
  companyId: string;
  appliedAt: string;
}

interface RawApplicationRow {
  company_id: string;
  applied_at: string;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function mapStudentRow(row: RawStudentRow): StudentProfileData {
  return {
    full_name: row.full_name,
    university: row.university,
    course: row.course,
    year_of_study: row.year_of_study,
    bio: row.bio,
    skills: asStringArray(row.skills),
    languages: asStringArray(row.languages),
    phone: row.phone,
    portfolio_url: row.portfolio_url,
    expected_graduation_year: row.expected_graduation_year,
    photo_url: row.photo_url,
    featured_photo_urls: asStringArray(row.featured_photo_urls),
  };
}

function toSafeHttpUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  const withProtocol = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    return url.protocol === "http:" || url.protocol === "https:"
      ? withProtocol
      : null;
  } catch {
    return null;
  }
}

export function StudentProfile() {
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user, loading: authLoading, signOut } = useAuth();
  const { companies } = useData();

  const userId = user?.id ?? null;

  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [editingAbout, setEditingAbout] = useState(false);
  const [aboutDraft, setAboutDraft] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [languageInput, setLanguageInput] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [portfolioDraft, setPortfolioDraft] = useState("");

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setLoadingProfile(false);
      return;
    }

    let cancelled = false;
    setLoadingProfile(true);
    setProfileError(false);

    async function loadProfile(id: string) {
      const { data, error } = await supabase
        .from("students")
        .select(STUDENT_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("StudentProfile: failed to load profile —", error.message);
        setProfileError(true);
        setProfile(null);
      } else if (data) {
        const mapped = mapStudentRow(data as RawStudentRow);
        setProfile(mapped);
        setPhoneDraft(mapped.phone ?? "");
        setPortfolioDraft(mapped.portfolio_url ?? "");
      } else {
        setProfile(null);
      }
      setLoadingProfile(false);
    }

    loadProfile(userId);

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setApplications([]);
      return;
    }

    let cancelled = false;

    async function loadApplications(id: string) {
      const { data, error } = await supabase
        .from("applications")
        .select("company_id, applied_at")
        .eq("student_id", id)
        .order("applied_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        console.error(
          "StudentProfile: failed to load applications —",
          error.message,
        );
        return;
      }

      setApplications(
        (data as RawApplicationRow[]).map((row) => ({
          companyId: row.company_id,
          appliedAt: new Date(row.applied_at).toLocaleDateString(),
        })),
      );
    }

    loadApplications(userId);

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (authLoading || loadingProfile) {
    return (
      <StudentLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500">Loading profile…</p>
        </div>
      </StudentLayout>
    );
  }

  if (!user) {
    return (
      <StudentLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500 mb-4">No user session found.</p>
          <button
            onClick={() => navigate("/student/login")}
            className="text-teal-600 font-medium hover:underline"
          >
            Go to login
          </button>
        </div>
      </StudentLayout>
    );
  }

  if (profileError) {
    return (
      <StudentLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500 mb-4">
            Couldn't load your profile. Please refresh and try again.
          </p>
        </div>
      </StudentLayout>
    );
  }

  if (!profile) {
    return (
      <StudentLayout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500 mb-4">No profile found.</p>
          <button
            onClick={() => navigate("/student/onboarding")}
            className="text-teal-600 font-medium hover:underline"
          >
            Complete onboarding
          </button>
        </div>
      </StudentLayout>
    );
  }

  const initials = (profile.full_name || "Student")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const skills = profile.skills;
  const languages = profile.languages;
  const photos = profile.featured_photo_urls;
  const safePortfolioUrl = profile.portfolio_url
    ? toSafeHttpUrl(profile.portfolio_url)
    : null;

  async function updateProfile(updates: Partial<EditableFields>): Promise<boolean> {
    if (!userId) return false;

    const { data, error } = await supabase
      .from("students")
      .update(updates)
      .eq("id", userId)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(
        "StudentProfile: update failed —",
        error?.message ?? "no row matched (blocked by RLS or missing profile)",
      );
      showToast("Failed to update profile", "error");
      return false;
    }

    setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    showToast("Profile updated", "success");
    return true;
  }

  function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setProfile((prev) => (prev ? { ...prev, photo_url: url } : prev));
      showToast("Photo preview updated (not saved yet)", "info");
    }
    e.target.value = "";
  }

  function handleGalleryAdd(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length) {
      const urls = files.map((f) => URL.createObjectURL(f));
      const next = [...photos, ...urls].slice(0, 4);
      setProfile((prev) =>
        prev ? { ...prev, featured_photo_urls: next } : prev,
      );
      showToast("Photo added (not saved yet)", "info");
    }
    e.target.value = "";
  }

  async function addSkill() {
    const v = skillInput.trim();
    if (!v) return;
    if (v.length > MAX_TAG_LENGTH) {
      showToast(`Skills must be ${MAX_TAG_LENGTH} characters or fewer`, "error");
      return;
    }
    if (skills.some((s) => s.toLowerCase() === v.toLowerCase())) {
      showToast("Skill already added", "info");
      return;
    }
    if (skills.length >= MAX_SKILLS) {
      showToast(`You can add up to ${MAX_SKILLS} skills`, "error");
      return;
    }
    const ok = await updateProfile({ skills: [...skills, v] });
    if (ok) setSkillInput("");
  }

  function removeSkill(skill: string) {
    updateProfile({ skills: skills.filter((x) => x !== skill) });
  }

  async function addLanguage() {
    const v = languageInput.trim();
    if (!v) return;
    if (v.length > MAX_TAG_LENGTH) {
      showToast(
        `Languages must be ${MAX_TAG_LENGTH} characters or fewer`,
        "error",
      );
      return;
    }
    if (languages.some((l) => l.toLowerCase() === v.toLowerCase())) {
      showToast("Language already added", "info");
      return;
    }
    if (languages.length >= MAX_LANGUAGES) {
      showToast(`You can add up to ${MAX_LANGUAGES} languages`, "error");
      return;
    }
    const ok = await updateProfile({ languages: [...languages, v] });
    if (ok) setLanguageInput("");
  }

  function removeLanguage(lang: string) {
    updateProfile({ languages: languages.filter((x) => x !== lang) });
  }

  function removePhoto(idx: number) {
    const next = photos.filter((_, i) => i !== idx);
    setProfile((prev) =>
      prev ? { ...prev, featured_photo_urls: next } : prev,
    );
  }

  async function saveAbout() {
    const value = aboutDraft.trim();
    if (value.length > MAX_BIO) {
      showToast(`About text must be ${MAX_BIO} characters or fewer`, "error");
      return;
    }
    const ok = await updateProfile({ bio: value || null });
    if (ok) setEditingAbout(false);
  }

  async function savePhone() {
    const current = profile?.phone ?? "";
    const value = phoneDraft.trim();
    if (value === current) return;
    if (!PHONE_PATTERN.test(value)) {
      showToast("Enter a valid phone number", "error");
      setPhoneDraft(current);
      return;
    }
    const ok = await updateProfile({ phone: value || null });
    if (!ok) setPhoneDraft(current);
  }

  async function savePortfolio() {
    const current = profile?.portfolio_url ?? "";
    const raw = portfolioDraft.trim();
    if (raw === current) return;

    if (!raw) {
      const ok = await updateProfile({ portfolio_url: null });
      if (!ok) setPortfolioDraft(current);
      return;
    }

    const safe = toSafeHttpUrl(raw);
    if (!safe) {
      showToast(
        "Enter a valid link starting with http:// or https://",
        "error",
      );
      setPortfolioDraft(current);
      return;
    }

    const ok = await updateProfile({ portfolio_url: safe });
    setPortfolioDraft(ok ? safe : current);
  }

  async function handleLogout() {
    try {
      await signOut();
      navigate("/");
    } catch {
      showToast("Logout failed", "error");
    }
  }

  return (
    <StudentLayout>
      <div className="max-w-3xl mx-auto px-4 py-6 pb-28 sm:pb-12 space-y-5">
        <div className="flex justify-end">
          <button
            onClick={() => navigate("/explore")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-teal-600 text-teal-700 bg-white hover:bg-teal-50 transition-colors"
          >
            <Briefcase className="w-4 h-4" />
            Browse Companies
          </button>
        </div>

        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-6 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex flex-col items-center sm:items-start gap-2">
            <button
              onClick={() => photoInputRef.current?.click()}
              className="relative group shrink-0"
              aria-label="Change profile photo"
            >
              {profile.photo_url ? (
                <img
                  src={profile.photo_url}
                  alt={profile.full_name || "Profile"}
                  className="w-24 h-24 rounded-full object-cover ring-4 ring-white shadow-sm"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-teal-600 flex items-center justify-center text-white text-2xl font-bold ring-4 ring-white shadow-sm">
                  {initials}
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-teal-600 flex items-center justify-center ring-2 ring-white shadow-sm group-hover:scale-110 transition-transform">
                <Camera className="w-4 h-4 text-white" />
              </span>
            </button>
            <button
              onClick={() => photoInputRef.current?.click()}
              className="text-xs text-teal-600 font-medium hover:underline"
            >
              Change photo
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoChange}
            />
          </div>

          <div className="flex-1 text-center sm:text-left">
            <h1 className="text-xl font-bold text-gray-900">
              {profile.full_name || "Student"}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {profile.university || "—"}
            </p>
            <p className="text-sm text-gray-400 mt-0.5">
              {profile.course || "—"} · {profile.year_of_study || "—"}
            </p>
            {safePortfolioUrl && (
              <a
                href={safePortfolioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 mt-2 text-sm text-teal-600 font-medium hover:underline"
              >
                <Link2 className="w-3.5 h-3.5" />
                {safePortfolioUrl.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
        </div>

        {/* Education + Skills */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl shadow-sm p-5">
            <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-teal-600" />
              Education
            </h2>
            <div className="space-y-3">
              <EducationRow
                Icon={GraduationCap}
                label="University"
                value={profile.university || "—"}
              />
              <EducationRow
                Icon={BookOpen}
                label="Course"
                value={profile.course || "—"}
              />
              <EducationRow
                Icon={Calendar}
                label="Year of study"
                value={profile.year_of_study || "—"}
              />
              <div className="flex items-center justify-between gap-3 pt-1">
                <EducationRow
                  Icon={Calendar}
                  label="Expected graduation"
                  value={
                    profile.expected_graduation_year
                      ? String(profile.expected_graduation_year)
                      : "—"
                  }
                />
                <select
                  value={
                    profile.expected_graduation_year
                      ? String(profile.expected_graduation_year)
                      : ""
                  }
                  onChange={(e) =>
                    updateProfile({
                      expected_graduation_year: e.target.value
                        ? Number(e.target.value)
                        : null,
                    })
                  }
                  className="text-sm border border-gray-200 rounded-lg px-2 py-1 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                >
                  <option value="">Set year</option>
                  {GRAD_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-5">
            <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Plus className="w-4 h-4 text-teal-600" />
              Skills
            </h2>
            <div className="flex flex-wrap gap-2 mb-3">
              {skills.length === 0 && (
                <p className="text-sm text-gray-400">No skills added yet.</p>
              )}
              {skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700"
                >
                  {skill}
                  <button
                    onClick={() => removeSkill(skill)}
                    className="hover:text-teal-900"
                    aria-label={`Remove ${skill}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={skillInput}
                maxLength={MAX_TAG_LENGTH}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                placeholder="Add a skill"
                className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
              <button
                onClick={addSkill}
                className="px-3 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </div>

        {/* About */}
        <div className="bg-white rounded-xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-900">About</h2>
            {!editingAbout ? (
              <button
                onClick={() => {
                  setAboutDraft(profile.bio ?? "");
                  setEditingAbout(true);
                }}
                className="text-xs text-teal-600 font-medium hover:underline flex items-center gap-1"
              >
                <Pencil className="w-3 h-3" /> Edit
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEditingAbout(false)}
                  className="text-xs text-gray-400 hover:text-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={saveAbout}
                  className="text-xs text-teal-600 font-medium hover:underline flex items-center gap-1"
                >
                  <Check className="w-3 h-3" /> Save
                </button>
              </div>
            )}
          </div>

          {editingAbout ? (
            <textarea
              value={aboutDraft}
              maxLength={MAX_BIO}
              onChange={(e) => setAboutDraft(e.target.value)}
              rows={4}
              autoFocus
              className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent resize-none"
              placeholder="Write a short bio about yourself..."
            />
          ) : (
            <p className="text-sm text-gray-600 leading-relaxed">
              {profile.bio || "No about text yet. Click edit to add one."}
            </p>
          )}

          <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-gray-400 shrink-0" />
              <input
                type="tel"
                value={phoneDraft}
                maxLength={20}
                onChange={(e) => setPhoneDraft(e.target.value)}
                onBlur={savePhone}
                placeholder="Phone number"
                className="flex-1 text-sm border-b border-transparent focus:border-teal-500 px-1 py-1 text-gray-700 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-gray-400 shrink-0" />
              <input
                type="text"
                value={portfolioDraft}
                maxLength={MAX_URL_LENGTH}
                onChange={(e) => setPortfolioDraft(e.target.value)}
                onBlur={savePortfolio}
                placeholder="Portfolio or LinkedIn URL"
                className="flex-1 text-sm border-b border-transparent focus:border-teal-500 px-1 py-1 text-gray-700 focus:outline-none"
              />
            </div>

            {/* Languages */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Languages
                </span>
              </div>
              <div className="flex flex-wrap gap-2 mb-2">
                {languages.length === 0 && (
                  <p className="text-sm text-gray-400">No languages added.</p>
                )}
                {languages.map((lang) => (
                  <span
                    key={lang}
                    className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600"
                  >
                    {lang}
                    <button
                      onClick={() => removeLanguage(lang)}
                      className="hover:text-gray-900"
                      aria-label={`Remove ${lang}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={languageInput}
                  maxLength={MAX_TAG_LENGTH}
                  onChange={(e) => setLanguageInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addLanguage();
                    }
                  }}
                  placeholder="Add a language"
                  className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                />
                <button
                  onClick={addLanguage}
                  className="px-3 py-2 rounded-lg bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition-colors"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Photos */}
        <div className="bg-white rounded-xl shadow-sm p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-teal-600" />
            Featured photos
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {photos.map((url, idx) => (
              <div
                key={idx}
                className="relative shrink-0 w-24 h-24 rounded-lg overflow-hidden border border-gray-200 group"
              >
                <img
                  src={url}
                  alt={`Featured ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <button
                  onClick={() => removePhoto(idx)}
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/50 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Remove photo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {photos.length < 4 && (
              <button
                onClick={() => galleryInputRef.current?.click()}
                className="shrink-0 w-24 h-24 rounded-lg border-2 border-dashed border-gray-200 flex flex-col items-center justify-center gap-1 text-gray-400 hover:border-teal-400 hover:text-teal-500 transition-colors"
              >
                <Plus className="w-5 h-5" />
                <span className="text-[10px] font-medium">Add a photo</span>
              </button>
            )}
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleGalleryAdd}
            />
          </div>
        </div>

        {/* Companies applied to */}
        <div className="bg-white rounded-xl shadow-sm p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-teal-600" />
            Companies I Applied To
          </h2>
          {applications.length === 0 ? (
            <p className="text-sm text-gray-400">
              You haven't applied to any companies yet.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {applications.map((app) => {
                const company = companies.find((c) => c.id === app.companyId);
                if (!company) return null;

                const companyName = company.company_name;
                const initial = companyName
                  ? companyName.charAt(0).toUpperCase()
                  : "C";

                return (
                  <li
                    key={app.companyId}
                    className="flex items-center justify-between py-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-sm shrink-0 bg-teal-600">
                        {company.logo_url ? (
                          <img
                            src={company.logo_url}
                            alt=""
                            className="w-full h-full rounded-lg object-cover"
                          />
                        ) : (
                          initial
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          {companyName}
                        </p>
                        <p className="text-xs text-gray-400">
                          Applied {app.appliedAt}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Logout */}
        <div className="pt-2">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-red-600 border border-red-200 bg-white hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Log Out
          </button>
        </div>
      </div>
    </StudentLayout>
  );
}

function EducationRow({
  Icon,
  label,
  value,
}: {
  Icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
      <div>
        <p className="text-xs text-gray-400">{label}</p>
        <p className="text-sm font-medium text-gray-800">{value}</p>
      </div>
    </div>
  );
}