import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  BadgeCheck,
  Flag,
  MessageCircle,
  Mail,
  Globe,
  Copy,
  CheckCircle2,
  FileText,
  X,
  MapPin,
  Linkedin,
  Twitter,
  Instagram,
  Facebook,
  GraduationCap,
} from "lucide-react"; // CHANGED: AlertTriangle removed (its notice now lives in the apply card)
import { StudentLayout } from "@/components/layout/StudentLayout";
import { UniversityBrowseLayout } from "@/components/layout/UniversityBrowseLayout";
import { ApplicationAction } from "@/components/company/ApplicationAction"; // NEW
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { useData } from "@/context/DataContext";
import { supabase } from "@/lib/supabase";
import {
  normalizeEmail,
  normalizeWhatsApp,
  resolveApplyPlan,
  type ApplyPlan,
} from "@/utils/applyLinks"; // NEW

type Tab = "details" | "location";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REPORT_REASON = 500;
const MAX_URL = 2048;

// CHANGED: added phone and coordinates
const COMPANY_COLUMNS =
  "id, company_name, logo_url, cover_url, status, tagline, description, categories, preferred_programmes, eligible_years, extra_requirements, po_box, address, city, region, phone, coordinates, whatsapp, contact_email, company_email, website, socials, application_method, available_slots";

// ---------- Explicit shapes (no `any`) ----------

interface Socials {
  linkedin: string | null;
  instagram: string | null;
  x: string | null;
  facebook: string | null;
}

interface CompanyView {
  id: string;
  name: string;
  logoUrl: string | null;
  verified: boolean;
  tagline: string | null;
  description: string | null;
  category: string | null;
  preferredProgrammes: string[];
  acceptedYears: string[];
  additionalRequirements: string | null;
  poBox: string | null;
  address: string;
  city: string | null;
  region: string | null;
  phone: string | null; // NEW
  coordinates: { lat: number; lng: number } | null; // NEW
  whatsapp: string | null; // CHANGED: raw as stored; validated by normalizeWhatsApp before use
  email: string;
  website: string | null;
  socials: Socials;
  applicationMethod: string;
  availableSlots: number;
}

interface RawCompanyRow {
  id: string;
  company_name: string;
  logo_url: string | null;
  cover_url: string | null;
  status: string;
  tagline: string | null;
  description: string | null;
  categories: unknown;
  preferred_programmes: unknown;
  eligible_years: unknown;
  extra_requirements: string | null;
  po_box: string | null;
  address: string;
  city: string | null;
  region: string | null;
  phone: string | null; // NEW
  coordinates: unknown; // NEW
  whatsapp: string | null;
  contact_email: string;
  company_email: string;
  website: string | null;
  socials: unknown;
  application_method: string;
  available_slots: number;
}

interface StatsView {
  totalViews: number;
  totalSaves: number;
  totalApplied: number;
}

interface RawStatsRow {
  total_views: number;
  total_saves: number;
  total_applied: number;
}

interface StudentProfileView {
  fullName: string;
  university: string;
  course: string;
  yearOfStudy: string;
  phone: string;
}

type StatField = "views" | "saves" | "applied";

// ---------- Pure helpers ----------

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function asSocials(value: unknown): Socials {
  const empty: Socials = { linkedin: null, instagram: null, x: null, facebook: null };
  if (typeof value !== "object" || value === null) return empty;
  const v = value as Record<string, unknown>;
  return {
    linkedin: typeof v.linkedin === "string" ? v.linkedin : null,
    instagram: typeof v.instagram === "string" ? v.instagram : null,
    x: typeof v.x === "string" ? v.x : null,
    facebook: typeof v.facebook === "string" ? v.facebook : null,
  };
}

// NEW
function asCoordinates(value: unknown): { lat: number; lng: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  return typeof v.lat === "number" && typeof v.lng === "number"
    ? { lat: v.lat, lng: v.lng }
    : null;
}

function mapCompanyRow(row: RawCompanyRow): CompanyView {
  return {
    id: row.id,
    name: row.company_name,
    logoUrl: row.logo_url,
    verified: row.status === "approved",
    tagline: row.tagline,
    description: row.description,
    category: asStringArray(row.categories)[0] ?? null,
    preferredProgrammes: asStringArray(row.preferred_programmes),
    acceptedYears: asStringArray(row.eligible_years),
    additionalRequirements: row.extra_requirements,
    poBox: row.po_box,
    address: row.address,
    city: row.city,
    region: row.region,
    phone: row.phone, // NEW
    coordinates: asCoordinates(row.coordinates), // NEW
    whatsapp: row.whatsapp, // CHANGED: no longer stripped here
    email: row.contact_email || row.company_email,
    website: row.website,
    socials: asSocials(row.socials),
    applicationMethod: row.application_method,
    availableSlots: row.available_slots,
  };
}

// useAuth().profile is the raw `students` row. Narrow it field by field
// instead of trusting its shape.
function asStudentProfile(value: unknown): StudentProfileView | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const str = (x: unknown): string => (typeof x === "string" ? x : "");
  return {
    fullName: str(v.full_name),
    university: str(v.university),
    course: str(v.course),
    yearOfStudy: str(v.year_of_study),
    phone: str(v.phone),
  };
}

// Returns a normalised http(s) URL, or null if the value isn't a safe web
// link (rejects javascript:, data:, etc.).
function toSafeHttpUrl(input: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_URL) return null;
  const withProtocol = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    return url.protocol === "http:" || url.protocol === "https:" ? withProtocol : null;
  } catch {
    return null;
  }
}

function hasSessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false; // storage blocked: fall back to counting
  }
}

function setSessionFlag(key: string): void {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // ignore
  }
}

export function CompanyDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useApp();
  const { user, role, profile } = useAuth();
  const { savedCompanyIds, appliedCompanyIds, universities, refreshStudentData } = useData();

  const userId = user?.id ?? null;
  const isStudent = role === "student";
  const isUniversity = role === "university";
  const studentProfile = useMemo(
    () => (isStudent ? asStudentProfile(profile) : null),
    [isStudent, profile],
  );

  const [company, setCompany] = useState<CompanyView | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [stats, setStats] = useState<StatsView | null>(null);

  const [tab, setTab] = useState<Tab>("details");
  const [copied, setCopied] = useState(false);
  const [showLetter, setShowLetter] = useState(false);

  // Local mirrors of saved/applied so the buttons respond immediately. They
  // re-sync from DataContext whenever its lists change.
  const [saved, setSaved] = useState(false);
  const [hasApplied, setHasApplied] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [busyApply, setBusyApply] = useState(false);

  // Load the company directly. RLS lets anyone read approved rows, owners
  // read their own, and admins read everything.
  useEffect(() => {
    if (!id || !UUID_PATTERN.test(id)) {
      setCompany(null);
      setLoadingCompany(false);
      return;
    }

    let cancelled = false;
    setLoadingCompany(true);
    setLoadError(false);

    async function load(companyId: string) {
      const [companyRes, statsRes] = await Promise.all([
        supabase.from("companies").select(COMPANY_COLUMNS).eq("id", companyId).maybeSingle(),
        supabase
          .from("company_stats")
          .select("total_views, total_saves, total_applied")
          .eq("company_id", companyId)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      if (companyRes.error) {
        console.error("CompanyDetail: failed to load company —", companyRes.error.message);
        setLoadError(true);
        setCompany(null);
      } else {
        setCompany(companyRes.data ? mapCompanyRow(companyRes.data as RawCompanyRow) : null);
      }

      if (statsRes.error) {
        console.error("CompanyDetail: failed to load stats —", statsRes.error.message);
      } else if (statsRes.data) {
        const row = statsRes.data as RawStatsRow;
        setStats({
          totalViews: row.total_views,
          totalSaves: row.total_saves,
          totalApplied: row.total_applied,
        });
      } else {
        setStats({ totalViews: 0, totalSaves: 0, totalApplied: 0 });
      }

      setLoadingCompany(false);
    }

    load(id);
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    setSaved(Boolean(id && savedCompanyIds.includes(id)));
  }, [id, savedCompanyIds]);

  useEffect(() => {
    setHasApplied(Boolean(id && appliedCompanyIds.includes(id)));
  }, [id, appliedCompanyIds]);

  // Count a view once per browser session per company, and only for the
  // roles browsing as visitors (not admins reviewing, not the owner).
  useEffect(() => {
    if (!id || !company || !userId) return;
    if (role !== "student" && role !== "university") return;
    const flag = `viewed:${id}`;
    if (hasSessionFlag(flag)) return;
    setSessionFlag(flag);
    void incrementStat(id, "views");
  }, [id, company, userId, role]);

  const yearMatches = useMemo(() => {
    if (!company || !studentProfile?.yearOfStudy) return true; // nothing to compare
    return company.acceptedYears.includes(studentProfile.yearOfStudy);
  }, [company, studentProfile]);

  // Match the student's university by full name or acronym (case-insensitive).
  const coordinatorWhatsApp = useMemo(() => {
    const target = studentProfile?.university.trim().toLowerCase();
    if (!target) return "";
    const match = universities.find(
      (u) =>
        u.university_name.toLowerCase() === target ||
        (u.acronym ?? "").toLowerCase() === target,
    );
    return match?.coordinator_whatsapp ? match.coordinator_whatsapp.replace(/\D/g, "") : "";
  }, [universities, studentProfile]);

  // NEW: which apply state to show. Pure, so it lives above the early
  // returns with the other hooks.
  const applyPlan = useMemo<ApplyPlan | null>(() => {
    if (!company || !studentProfile) return null;
    return resolveApplyPlan(
      {
        name: company.name,
        applicationMethod: company.applicationMethod,
        email: company.email,
        whatsapp: company.whatsapp,
        phone: company.phone,
        websiteUrl: toSafeHttpUrl(company.website),
        address: company.address,
        city: company.city,
        region: company.region,
        coordinates: company.coordinates,
      },
      studentProfile,
    );
  }, [company, studentProfile]);

  const Layout = isUniversity ? UniversityBrowseLayout : StudentLayout;

  async function incrementStat(companyId: string, field: StatField) {
    const { error } = await supabase.rpc("increment_company_stat", {
      p_company_id: companyId,
      p_field: field,
    });
    // Non-critical: never block the user's action on a stats failure.
    if (error) console.error(`CompanyDetail: stat '${field}' failed —`, error.message);
  }

  if (loadingCompany) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-gray-500">Loading…</p>
        </div>
      </Layout>
    );
  }

  if (loadError) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <p className="text-sm text-gray-500 mb-4">
            Couldn't load this company. Please refresh and try again.
          </p>
          <button
            onClick={() => navigate(-1)}
            className="text-teal-600 font-medium hover:underline"
          >
            Go back
          </button>
        </div>
      </Layout>
    );
  }

  if (!company) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <h1 className="text-xl font-semibold text-gray-900 mb-2">Company not found</h1>
          <button
            onClick={() => navigate("/explore")}
            className="text-teal-600 font-medium hover:underline"
          >
            Back to Explore
          </button>
        </div>
      </Layout>
    );
  }

  const companyId = company.id;
  const websiteUrl = toSafeHttpUrl(company.website);
  // CHANGED: both links now go through the strict validators
  const whatsappDigits = normalizeWhatsApp(company.whatsapp);
  const whatsappUrl = whatsappDigits ? `https://wa.me/${whatsappDigits}` : null;
  const safeEmail = normalizeEmail(company.email);
  const emailUrl = safeEmail ? `mailto:${safeEmail}` : null;
  const linkedinUrl = toSafeHttpUrl(company.socials.linkedin);
  const xUrl = toSafeHttpUrl(company.socials.x);
  const instagramUrl = toSafeHttpUrl(company.socials.instagram);
  const facebookUrl = toSafeHttpUrl(company.socials.facebook);
  const hasSocials = Boolean(linkedinUrl || xUrl || instagramUrl || facebookUrl);
  const cityRegion = [company.city, company.region].filter(Boolean).join(", ");

  // NEW: the mismatch notice now renders inside the apply card
  const yearNotice =
    !yearMatches && studentProfile && company.acceptedYears.length > 0
      ? `This company accepts ${company.acceptedYears.join(", ")}. You are in ${studentProfile.yearOfStudy}. You can still reach out, but check their requirements first.`
      : null;

  const contactMessage = encodeURIComponent(
    `Hello, I am a student of ${studentProfile?.university || "my university"} and I need guidance regarding a field placement.`,
  );

  async function copyPoBox() {
    if (!company?.poBox) return;
    try {
      await navigator.clipboard.writeText(company.poBox);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("CompanyDetail: clipboard write failed —", err);
      showToast("Couldn't copy. Please copy it manually.", "error");
    }
  }

  async function toggleSave() {
    if (!userId || !isStudent || busySave) return;
    setBusySave(true);

    if (saved) {
      const { error } = await supabase
        .from("saved_companies")
        .delete()
        .eq("student_id", userId)
        .eq("company_id", companyId);
      if (error) {
        console.error("CompanyDetail: unsave failed —", error.message);
        showToast("Couldn't update. Please try again.", "error");
      } else {
        setSaved(false);
        await refreshStudentData();
      }
    } else {
      const { error } = await supabase
        .from("saved_companies")
        .insert({ student_id: userId, company_id: companyId });
      // 23505 = already saved (stale local state). The end state is what we wanted.
      if (error && error.code !== "23505") {
        console.error("CompanyDetail: save failed —", error.message);
        showToast("Couldn't save. Please try again.", "error");
      } else {
        setSaved(true);
        if (!error) void incrementStat(companyId, "saves");
        await refreshStudentData();
      }
    }

    setBusySave(false);
  }

  async function handleApply() {
    if (!userId || !isStudent || hasApplied || busyApply) return;
    setBusyApply(true);

    const { error } = await supabase
      .from("applications")
      .insert({ student_id: userId, company_id: companyId });

    if (error && error.code !== "23505") {
      console.error("CompanyDetail: apply failed —", error.message);
      showToast("Couldn't record your application. Please try again.", "error");
    } else {
      setHasApplied(true);
      if (!error) void incrementStat(companyId, "applied");
      await refreshStudentData();
    }

    setBusyApply(false);
  }

  async function reportCompany() {
    if (!userId || !isStudent) return;

    const input = window.prompt("Why are you reporting this company?");
    const reason = input?.trim();
    if (!reason) return;
    if (reason.length > MAX_REPORT_REASON) {
      showToast(`Please keep it under ${MAX_REPORT_REASON} characters.`, "error");
      return;
    }

    const { error } = await supabase
      .from("reports")
      .insert({ reporter_id: userId, company_id: companyId, reason, details: null });

    if (error) {
      console.error("CompanyDetail: report failed —", error.message);
      showToast("Failed to submit report. Please try again.", "error");
      return;
    }
    showToast("Report submitted. Our admin team will review it.", "success");
  }

  const totalViews = stats?.totalViews ?? 0;
  const totalSaves = stats?.totalSaves ?? 0;
  const totalApplied = stats?.totalApplied ?? 0;

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 py-6 pb-28 sm:pb-12 relative">
        {/* Report flag — top right (students only) */}
        {isStudent && (
          <button
            onClick={reportCompany}
            className="absolute top-6 right-4 p-2 text-gray-400 hover:text-red-500 transition-colors"
            aria-label="Report company"
          >
            <Flag className="w-5 h-5" />
          </button>
        )}

        {/* ===== Profile header ===== */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <div className="flex justify-center sm:justify-start shrink-0">
            {company.logoUrl ? (
              <img
                src={company.logoUrl}
                alt={company.name}
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover ring-4 ring-white shadow-sm"
              />
            ) : (
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center text-white text-3xl font-bold shadow-sm bg-teal-600">
                {company.name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>

          <div className="flex justify-around sm:justify-start sm:gap-10 flex-1">
            <StatItem value={totalViews} label="Views" />
            <StatItem value={totalSaves} label="Saved by" />
            <StatItem value={totalApplied} label="Applied" />
          </div>
        </div>

        {/* Name + verified */}
        <div className="mt-4 flex items-center gap-1.5">
          <h1 className="text-xl font-bold text-gray-900">{company.name}</h1>
          {company.verified && (
            <BadgeCheck className="w-5 h-5 text-teal-600 fill-teal-50 shrink-0" />
          )}
        </div>

        {company.tagline && <p className="mt-1 text-sm text-gray-500">{company.tagline}</p>}

        {company.description && (
          <p className="mt-3 text-sm text-gray-700 leading-relaxed">{company.description}</p>
        )}

        {/* Category tags */}
        <div className="mt-3 flex flex-wrap gap-2">
          {company.category && (
            <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">
              {company.category}
            </span>
          )}
          {company.preferredProgrammes.slice(0, 2).map((p) => (
            <span
              key={p}
              className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600"
            >
              {p}
            </span>
          ))}
        </div>

        {/* ===== Action buttons row ===== */}
        <div className={`mt-5 grid ${isStudent ? "grid-cols-4" : "grid-cols-3"} gap-2`}>
          {isStudent && (
            <button
              onClick={toggleSave}
              disabled={busySave}
              className={`flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 ${
                saved
                  ? "bg-teal-600 text-white hover:bg-teal-700"
                  : "border border-teal-600 text-teal-600 hover:bg-teal-50"
              }`}
            >
              {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
              <span className="hidden xs:inline sm:inline">Save</span>
            </button>
          )}

          <ActionLink href={whatsappUrl} Icon={MessageCircle} label="WhatsApp" external />
          <ActionLink href={emailUrl} Icon={Mail} label="Email" />
          <ActionLink href={websiteUrl} Icon={Globe} label="Website" external />
        </div>

        {/* ===== NEW: How to apply (students only) ===== */}
        {isStudent && applyPlan && (
          <ApplicationAction
            key={company.id}
            plan={applyPlan}
            availableSlots={company.availableSlots}
            yearNotice={yearNotice}
            hasApplied={hasApplied}
            busy={busyApply}
            onMarkApplied={handleApply}
            onToast={showToast}
          />
        )}

        {/* ===== Tabs ===== */}
        <div className="mt-6 border-b border-gray-200 flex">
          <TabButton active={tab === "details"} onClick={() => setTab("details")} label="Details" />
          <TabButton active={tab === "location"} onClick={() => setTab("location")} label="Location" />
        </div>

        {/* ===== Tab content ===== */}
        {tab === "details" && (
          <div className="mt-5 space-y-5">
            <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4">
              <h2 className="text-sm font-semibold text-gray-900">Field placement requirements</h2>

              <div>
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                  Years accepted
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {company.acceptedYears.length > 0 ? (
                    company.acceptedYears.map((y) => (
                      <span
                        key={y}
                        className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700"
                      >
                        {y}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-gray-400">Not specified</span>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                  Preferred programmes
                </p>
                {company.preferredProgrammes.length > 0 ? (
                  <ul className="space-y-1">
                    {company.preferredProgrammes.map((p) => (
                      <li key={p} className="flex items-center gap-2 text-sm text-gray-700">
                        <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />
                        {p}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-gray-400">Not specified</p>
                )}
              </div>

              {company.additionalRequirements && (
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Additional notes
                  </p>
                  <p className="text-sm text-gray-700">{company.additionalRequirements}</p>
                </div>
              )}

              {/* CHANGED: the "Application method" row was removed; the
                  "How to apply" card above now says it. */}

              <div>
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                  Positions available
                </p>
                <p className="text-sm font-medium text-gray-900">
                  {company.availableSlots > 0
                    ? `${company.availableSlots} position${company.availableSlots === 1 ? "" : "s"} left`
                    : "No positions currently available"}
                </p>
              </div>
            </div>

            {/* PO Box */}
            <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Postal address
                </p>
                <p className="text-sm text-gray-800 mt-0.5">{company.poBox ?? "Not provided"}</p>
              </div>
              {company.poBox && (
                <button
                  onClick={copyPoBox}
                  className="flex items-center gap-1.5 text-sm text-teal-600 font-medium hover:text-teal-700 transition-colors"
                >
                  {copied ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Copy
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Social icons */}
            {hasSocials && (
              <div className="flex items-center gap-3">
                {linkedinUrl && <SocialIcon href={linkedinUrl} Icon={Linkedin} />}
                {xUrl && <SocialIcon href={xUrl} Icon={Twitter} />}
                {instagramUrl && <SocialIcon href={instagramUrl} Icon={Instagram} />}
                {facebookUrl && <SocialIcon href={facebookUrl} Icon={Facebook} />}
              </div>
            )}

            {/* Sample application letter (students only) */}
            {isStudent && (
              <button
                onClick={() => setShowLetter(true)}
                className="flex items-center gap-2 text-sm font-medium text-teal-600 hover:text-teal-700 transition-colors"
              >
                <FileText className="w-4 h-4" />
                View sample application letter
              </button>
            )}
          </div>
        )}

        {tab === "location" && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="flex items-start gap-2">
                <MapPin className="w-5 h-5 text-teal-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-gray-900">{company.address}</p>
                  {cityRegion && <p className="text-sm text-gray-500 mt-0.5">{cityRegion}</p>}
                </div>
              </div>
            </div>

            {/* Mini map placeholder */}
            <div className="rounded-xl overflow-hidden border border-gray-200 h-48 bg-gray-100 relative">
              <div
                className="w-full h-full"
                style={{
                  backgroundImage:
                    "linear-gradient(135deg, #e0f2fe 0%, #f0fdfa 50%, #ecfdf5 100%)",
                }}
              >
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-10 h-10 rounded-full bg-teal-600 flex items-center justify-center shadow-lg">
                      <MapPin className="w-5 h-5 text-white" />
                    </div>
                    {company.city && (
                      <span className="text-xs font-medium text-gray-600 bg-white/80 px-2 py-0.5 rounded">
                        {company.city}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===== Sticky "I Applied Here" bar (mobile, students only) =====
          Kept for now. It becomes redundant now that the apply card can mark
          an application at every screen width; remove it in a follow-up. */}
      {isStudent && (
        <div className="fixed bottom-16 left-0 right-0 z-30 sm:hidden">
          <div className="mx-3 mb-1">
            <button
              onClick={handleApply}
              disabled={hasApplied || busyApply}
              className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold shadow-lg transition-colors ${
                hasApplied
                  ? "bg-green-50 text-green-700 border border-green-200"
                  : "bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-60"
              }`}
            >
              {hasApplied ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Application submitted
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  I Applied Here
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ===== "Contact my university" button (students only) ===== */}
      {isStudent && (
        <div className="fixed bottom-0 left-0 right-0 z-30 sm:hidden">
          <div className="mx-3 mb-3">
            {coordinatorWhatsApp ? (
              <a
                href={`https://wa.me/${coordinatorWhatsApp}?text=${contactMessage}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-white border border-teal-600 text-teal-700 hover:bg-teal-50 transition-colors shadow-lg"
              >
                <GraduationCap className="w-4 h-4" />
                Contact my university for more
              </a>
            ) : (
              <div>
                <button
                  disabled
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-gray-100 text-gray-400 cursor-not-allowed shadow-sm"
                >
                  <GraduationCap className="w-4 h-4" />
                  Contact my university for more
                </button>
                <p className="text-center text-xs text-gray-400 mt-1">
                  Your university hasn't provided a coordinator contact yet.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== Sample letter modal ===== */}
      {showLetter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowLetter(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full max-h-[80vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">Sample application letter</h3>
              <button
                onClick={() => setShowLetter(false)}
                className="text-gray-400 hover:text-gray-600"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              <div className="font-serif text-sm text-gray-700 leading-relaxed space-y-3">
                <p>
                  The Human Resources Manager
                  <br />
                  {company.name}
                  {company.poBox && (
                    <>
                      <br />
                      {company.poBox}
                    </>
                  )}
                </p>
                <p>Dear Sir/Madam,</p>
                <p>
                  I am writing to express my interest in the field placement opportunity at{" "}
                  {company.name}. I am a {studentProfile?.yearOfStudy || "[your year]"} student
                  pursuing {studentProfile?.course || "[your programme]"} at{" "}
                  {studentProfile?.university || "[your university]"}.
                </p>
                <p>
                  {company.tagline
                    ? `I am particularly drawn to ${company.name} because of ${company.tagline.toLowerCase()}. `
                    : ""}
                  I believe the practical exposure would strengthen my understanding and
                  contribute to my academic growth.
                </p>
                <p>
                  I have attached my application letter, curriculum vitae and student ID as
                  required. I am available for the placement period and am eager to contribute
                  while learning.
                </p>
                <p>Thank you for your consideration.</p>
                <p>
                  Sincerely,
                  <br />
                  {studentProfile?.fullName || "[your full name]"}
                  <br />
                  {studentProfile?.phone || "[your phone number]"}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

function StatItem({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-lg font-bold text-gray-900">{value}</span>
      <span className="text-xs text-gray-500 mt-0.5">{label}</span>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 py-3 text-sm font-medium transition-colors ${
        active
          ? "text-gray-900 font-semibold border-b-2 border-teal-600"
          : "text-gray-400 hover:text-gray-600 border-b-2 border-transparent"
      }`}
    >
      {label}
    </button>
  );
}

// Renders an enabled link when href is a real value, a greyed-out span otherwise.
function ActionLink({
  href,
  Icon,
  label,
  external = false,
}: {
  href: string | null;
  Icon: ComponentType<{ className?: string }>;
  label: string;
  external?: boolean;
}) {
  if (!href) {
    return (
      <span className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg text-sm font-medium border border-gray-200 text-gray-300 cursor-not-allowed">
        <Icon className="w-4 h-4" />
        <span className="hidden xs:inline sm:inline">{label}</span>
      </span>
    );
  }
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg text-sm font-medium border border-teal-600 text-teal-600 hover:bg-teal-50 transition-colors"
    >
      <Icon className="w-4 h-4" />
      <span className="hidden xs:inline sm:inline">{label}</span>
    </a>
  );
}

function SocialIcon({
  href,
  Icon,
}: {
  href: string;
  Icon: ComponentType<{ className?: string }>;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-teal-50 hover:text-teal-600 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </a>
  );
}