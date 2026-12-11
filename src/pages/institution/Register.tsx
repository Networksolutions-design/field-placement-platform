import { useState, useEffect, type ChangeEvent } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import type { AuthError } from "@supabase/supabase-js";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import {
  ArrowLeft,
  Check,
  Building2,
  GraduationCap,
  Upload,
  Image as ImageIcon,
} from "lucide-react";
type YearOfStudy = "Year 1" | "Year 2" | "Year 3" | "Year 4" | "Year 5" | "Postgraduate";
type Category = "Valuation" | "Land Surveying" | "GIS & Mapping" | "Real Estate" | "Construction" | "Accounting" | "IT" | "Engineering";
const ALL_CATEGORIES: Category[] = [
  "Valuation",
  "Land Surveying",
  "GIS & Mapping",
  "Real Estate",
  "Construction",
  "Accounting",
  "IT",
  "Engineering",
];

const ALL_YEARS: YearOfStudy[] = [
  "Year 1",
  "Year 2",
  "Year 3",
  "Year 4",
  "Year 5",
  "Postgraduate",
];
const PROGRAMME_OPTIONS = [
  "Land Management",
  "Land Surveying",
  "Valuation",
  "Architecture",
  "Civil Engineering",
  "Computer Science",
  "Information Technology",
  "Accounting",
  "Finance",
  "Business Administration",
  "Environmental Science",
  "Geography",
];

// ---------- Limits & patterns (client-side only; the DB has no CHECKs yet) ----------

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+()\-\s]{7,20}$/;
const TCU_PATTERN = /^[A-Za-z0-9/.\-\s]{3,50}$/;
const MAX_EMAIL = 254;
const MAX_PASSWORD = 72; // bcrypt ignores anything beyond 72 bytes
const MAX_NAME = 150;
const MAX_ACRONYM = 20;
const MAX_TAGLINE = 80;
const MAX_DESCRIPTION = 2000;
const MAX_REQUIREMENTS = 1000;
const MAX_ADDRESS = 200;
const MAX_SHORT = 50;
const MAX_MEDIUM = 100;
const MAX_URL = 300;
const MAX_SLOTS = 1000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

// Flip to true in the Storage batch, when images are actually uploaded.
const IMAGES_PERSIST = false;

// Only these two roles can ever be sent in signUp metadata. 'admin' is not
// representable, so it can't be added by accident.
type SignupRole = "company" | "university";

type Tab = "company" | "university";

// ---------- Small pure helpers ----------

function isCategory(value: string): value is Category {
  return (ALL_CATEGORIES as string[]).includes(value);
}

function isYear(value: string): value is YearOfStudy {
  return (ALL_YEARS as string[]).includes(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

interface Socials {
  linkedin: string | null;
  instagram: string | null;
  x: string | null;
  facebook: string | null;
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

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function toggleArrayItem<T>(arr: T[], item: T): T[] {
  return arr.includes(item) ? arr.filter((i) => i !== item) : [...arr, item];
}

// Returns a normalised http(s) URL, or null if not a safe web link
// (rejects javascript:, data:, etc.).
function toSafeHttpUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_URL) return null;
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

function parseOptionalUrl(
  value: string,
): { ok: true; value: string | null } | { ok: false } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  const safe = toSafeHttpUrl(trimmed);
  return safe ? { ok: true, value: safe } : { ok: false };
}

// Display formatting only. Empty stays empty (the old version returned "+").
function formatWhatsApp(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "255" + digits.slice(1);
  digits = digits.slice(0, 12);
  if (digits.length <= 3) return "+" + digits;
  if (digits.length <= 6) return `+${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length <= 9)
    return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
}

// Storage format: digits only (e.g. 255712345678). It's safe to drop straight
// into https://wa.me/<digits>.
function parseWhatsApp(
  value: string,
): { ok: true; value: string | null } | { ok: false } {
  const digits = value.replace(/\D/g, "");
  if (!digits) return { ok: true, value: null };
  return /^255\d{9}$/.test(digits) ? { ok: true, value: digits } : { ok: false };
}

function parseSlots(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return 1; // "defaults to 1"
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 0 && n <= MAX_SLOTS ? n : null;
}

function isHttpsUrl(value: string): boolean {
  return /^https:\/\//i.test(value) && value.length <= 2048;
}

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

// Deliberately generic for anything that could reveal whether an email exists.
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
  return "Could not create account. Please check your details or try logging in.";
}

// ---------- Form types ----------

interface CompanyForm {
  email: string;
  password: string;
  fullName: string;
  authorized: boolean;
  categories: Category[];
  address: string;
  contactEmail: string;
  acceptedYears: YearOfStudy[];
  applicationMethod: "office_visit" | "email_whatsapp";

  tagline: string;
  description: string;
  phone: string;
  whatsapp: string;
  poBox: string;
  city: string;
  region: string;
  website: string;
  linkedin: string;
  instagram: string;
  twitter: string;
  facebook: string;
  preferredProgrammes: string[];
  additionalRequirements: string;
  availableSlots: string; // string so "" (use default 1) and "0" stay distinguishable
  logoUrl: string;
  coverUrl: string;
}

interface UniversityForm {
  email: string;
  password: string;
  fullName: string;
  acronym: string;
  tcuRegistrationNumber: string;
  universityType: "Public" | "Private";
  establishedYear: string;
  address: string;
  poBox: string;
  phone: string;
  website: string;
  logoUrl: string;
  coordinatorWhatsApp: string;
  accredited: boolean;
  agreedTerms: boolean;
}

interface InstitutionRegisterProps {
  mode?: "signup" | "edit" | "complete";
}

const initialCompanyForm: CompanyForm = {
  email: "",
  password: "",
  fullName: "",
  authorized: false,
  categories: [],
  address: "",
  contactEmail: "",
  acceptedYears: [],
  applicationMethod: "office_visit",

  tagline: "",
  description: "",
  phone: "",
  whatsapp: "",
  poBox: "",
  city: "",
  region: "",
  website: "",
  linkedin: "",
  instagram: "",
  twitter: "",
  facebook: "",
  preferredProgrammes: [],
  additionalRequirements: "",
  availableSlots: "1",
  logoUrl: "",
  coverUrl: "",
};

const initialUniversityForm: UniversityForm = {
  email: "",
  password: "",
  fullName: "",
  acronym: "",
  tcuRegistrationNumber: "",
  universityType: "Public",
  establishedYear: "",
  address: "",
  poBox: "",
  phone: "",
  website: "",
  logoUrl: "",
  coordinatorWhatsApp: "",
  accredited: false,
  agreedTerms: false,
};

// ---------- Row shapes (explicit columns, no select('*')) ----------

const COMPANY_COLUMNS =
  "company_email, contact_email, company_name, address, categories, eligible_years, application_method, tagline, description, phone, whatsapp, po_box, city, region, website, socials, preferred_programmes, extra_requirements, available_slots, logo_url, cover_url";

const UNIVERSITY_COLUMNS =
  "university_email, university_name, acronym, tcu_registration_number, university_type, year_established, address, po_box, phone, website, coordinator_whatsapp, logo_url";

interface RawCompanyRow {
  company_email: string;
  contact_email: string;
  company_name: string;
  address: string;
  categories: unknown;
  eligible_years: unknown;
  application_method: string;
  tagline: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  po_box: string | null;
  city: string | null;
  region: string | null;
  website: string | null;
  socials: unknown;
  preferred_programmes: unknown;
  extra_requirements: string | null;
  available_slots: number;
  logo_url: string | null;
  cover_url: string | null;
}

interface RawUniversityRow {
  university_email: string;
  university_name: string;
  acronym: string | null;
  tcu_registration_number: string;
  university_type: string;
  year_established: number | null;
  address: string;
  po_box: string;
  phone: string;
  website: string;
  coordinator_whatsapp: string | null;
  logo_url: string | null;
}

function mapCompanyRowToForm(row: RawCompanyRow): CompanyForm {
  const socials = asSocials(row.socials);
  return {
    email: row.company_email,
    password: "",
    fullName: row.company_name,
    authorized: true,
    categories: asStringArray(row.categories).filter(isCategory),
    address: row.address,
    contactEmail: row.contact_email,
    acceptedYears: asStringArray(row.eligible_years).filter(isYear),
    applicationMethod:
      row.application_method === "email_whatsapp" ? "email_whatsapp" : "office_visit",

    tagline: row.tagline ?? "",
    description: row.description ?? "",
    phone: row.phone ?? "",
    whatsapp: row.whatsapp ? formatWhatsApp(row.whatsapp) : "",
    poBox: row.po_box ?? "",
    city: row.city ?? "",
    region: row.region ?? "",
    website: row.website ?? "",
    linkedin: socials.linkedin ?? "",
    instagram: socials.instagram ?? "",
    twitter: socials.x ?? "",
    facebook: socials.facebook ?? "",
    preferredProgrammes: asStringArray(row.preferred_programmes),
    additionalRequirements: row.extra_requirements ?? "",
    availableSlots: String(row.available_slots),
    logoUrl: row.logo_url ?? "",
    coverUrl: row.cover_url ?? "",
  };
}

function mapUniversityRowToForm(row: RawUniversityRow): UniversityForm {
  return {
    email: row.university_email,
    password: "",
    fullName: row.university_name,
    acronym: row.acronym ?? "",
    tcuRegistrationNumber: row.tcu_registration_number,
    universityType: row.university_type === "Private" ? "Private" : "Public",
    establishedYear: row.year_established ? String(row.year_established) : "",
    address: row.address,
    poBox: row.po_box,
    phone: row.phone,
    website: row.website,
    logoUrl: row.logo_url ?? "",
    coordinatorWhatsApp: row.coordinator_whatsapp
      ? formatWhatsApp(row.coordinator_whatsapp)
      : "",
    accredited: true,
    agreedTerms: true,
  };
}

// ---------- Validation ----------

function validateCompanyCore(form: CompanyForm): string[] {
  const problems: string[] = [];

  const name = form.fullName.trim();
  if (!name) problems.push("Company Full Name");
  else if (name.length > MAX_NAME) problems.push(`Company name (max ${MAX_NAME} characters)`);

  if (form.categories.length === 0) problems.push("Category");

  const address = form.address.trim();
  if (!address) problems.push("Physical Address");
  else if (address.length > MAX_ADDRESS) problems.push(`Physical Address (max ${MAX_ADDRESS} characters)`);

  const contact = form.contactEmail.trim();
  if (!contact) problems.push("Contact Email");
  else if (!EMAIL_PATTERN.test(contact) || contact.length > MAX_EMAIL)
    problems.push("Contact Email (invalid format)");

  if (form.acceptedYears.length === 0) problems.push("Accepted Years");

  return problems;
}

function validateCompanySignup(form: CompanyForm): string[] {
  const problems: string[] = [];
  const email = form.email.trim();
  if (!email) problems.push("Company Email");
  else if (!EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL)
    problems.push("Company Email (invalid format)");

  if (!form.password) problems.push("Password");
  else if (!isPasswordValid(form.password)) problems.push("Password does not meet requirements");

  if (!form.authorized) problems.push("Authorization confirmation");

  return [...problems, ...validateCompanyCore(form)];
}

function validateUniversityCore(form: UniversityForm, editing: boolean): string[] {
  const problems: string[] = [];

  const name = form.fullName.trim();
  if (!name) problems.push("University Full Name");
  else if (name.length > MAX_NAME) problems.push(`University name (max ${MAX_NAME} characters)`);

  const acronym = form.acronym.trim();
  if (!acronym) problems.push("Acronym");
  else if (acronym.length > MAX_ACRONYM) problems.push(`Acronym (max ${MAX_ACRONYM} characters)`);

  // The TCU number is not editable after registration, so it isn't re-validated then.
  if (!editing) {
    const tcu = form.tcuRegistrationNumber.trim();
    if (!tcu) problems.push("TCU Registration Number");
    else if (!TCU_PATTERN.test(tcu)) problems.push("TCU Registration Number (invalid format)");
  }

  if (!form.establishedYear) {
    problems.push("Year of Establishment");
  } else {
    const year = Number(form.establishedYear);
    if (!Number.isInteger(year) || year < 1800 || year > new Date().getFullYear())
      problems.push("Year of Establishment (invalid)");
  }

  const address = form.address.trim();
  if (!address) problems.push("Physical Address");
  else if (address.length > MAX_ADDRESS) problems.push(`Physical Address (max ${MAX_ADDRESS} characters)`);

  const poBox = form.poBox.trim();
  if (!poBox) problems.push("P.O. Box");
  else if (poBox.length > MAX_SHORT) problems.push(`P.O. Box (max ${MAX_SHORT} characters)`);

  const phone = form.phone.trim();
  if (!phone) problems.push("Official University Phone");
  else if (!PHONE_PATTERN.test(phone)) problems.push("Official University Phone (invalid format)");

  if (!form.website.trim()) problems.push("Official University Website");
  else if (!parseOptionalUrl(form.website).ok)
    problems.push("Official University Website (must be a valid http(s) link)");

  if (!parseWhatsApp(form.coordinatorWhatsApp).ok)
    problems.push("Coordinator WhatsApp (use format +255 7XX XXX XXX)");

  return problems;
}

function validateUniversitySignup(form: UniversityForm): string[] {
  const problems: string[] = [];
  const email = form.email.trim();
  if (!email) problems.push("University Email");
  else if (!EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL)
    problems.push("University Email (invalid format)");

  if (!form.password) problems.push("Password");
  else if (!isPasswordValid(form.password)) problems.push("Password does not meet requirements");

  if (!form.accredited) problems.push("TCU Accreditation confirmation");
  if (!form.agreedTerms) problems.push("Terms & Privacy Policy");

  return [...problems, ...validateUniversityCore(form, false)];
}

interface EnrichmentUpdate {
  tagline: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  po_box: string | null;
  city: string | null;
  region: string | null;
  website: string | null;
  socials: Socials;
  preferred_programmes: string[];
  extra_requirements: string | null;
  available_slots: number;
  logo_url?: string;
  cover_url?: string;
}

function buildEnrichmentUpdate(form: CompanyForm): {
  problems: string[];
  update: EnrichmentUpdate;
} {
  const problems: string[] = [];

  const tagline = emptyToNull(form.tagline);
  if (tagline && tagline.length > MAX_TAGLINE) problems.push(`Tagline (max ${MAX_TAGLINE} characters)`);

  const description = emptyToNull(form.description);
  if (description && description.length > MAX_DESCRIPTION)
    problems.push(`Description (max ${MAX_DESCRIPTION} characters)`);

  const phone = emptyToNull(form.phone);
  if (phone && !PHONE_PATTERN.test(phone)) problems.push("Office Phone (invalid format)");

  const whatsapp = parseWhatsApp(form.whatsapp);
  if (!whatsapp.ok) problems.push("WhatsApp Number (use format +255 7XX XXX XXX)");

  const poBox = emptyToNull(form.poBox);
  if (poBox && poBox.length > MAX_SHORT) problems.push(`P.O. Box (max ${MAX_SHORT} characters)`);

  const city = emptyToNull(form.city);
  if (city && city.length > MAX_MEDIUM) problems.push(`City (max ${MAX_MEDIUM} characters)`);

  const region = emptyToNull(form.region);
  if (region && region.length > MAX_MEDIUM) problems.push(`Region (max ${MAX_MEDIUM} characters)`);

  const website = parseOptionalUrl(form.website);
  if (!website.ok) problems.push("Website URL (must be a valid http(s) link)");

  const linkedin = parseOptionalUrl(form.linkedin);
  const instagram = parseOptionalUrl(form.instagram);
  const twitter = parseOptionalUrl(form.twitter);
  const facebook = parseOptionalUrl(form.facebook);
  if (!linkedin.ok) problems.push("LinkedIn link");
  if (!instagram.ok) problems.push("Instagram link");
  if (!twitter.ok) problems.push("Twitter/X link");
  if (!facebook.ok) problems.push("Facebook link");

  const requirements = emptyToNull(form.additionalRequirements);
  if (requirements && requirements.length > MAX_REQUIREMENTS)
    problems.push(`Additional requirements (max ${MAX_REQUIREMENTS} characters)`);

  const slots = parseSlots(form.availableSlots);
  if (slots === null) problems.push(`Positions available (whole number, 0-${MAX_SLOTS})`);

  const update: EnrichmentUpdate = {
    tagline,
    description,
    phone,
    whatsapp: whatsapp.ok ? whatsapp.value : null,
    po_box: poBox,
    city,
    region,
    website: website.ok ? website.value : null,
    socials: {
      linkedin: linkedin.ok ? linkedin.value : null,
      instagram: instagram.ok ? instagram.value : null,
      x: twitter.ok ? twitter.value : null,
      facebook: facebook.ok ? facebook.value : null,
    },
    preferred_programmes: form.preferredProgrammes.filter((p) =>
      PROGRAMME_OPTIONS.includes(p),
    ),
    extra_requirements: requirements,
    available_slots: slots ?? 1,
  };

  // Data URLs (base64 previews) are never written to the database.
  if (isHttpsUrl(form.logoUrl)) update.logo_url = form.logoUrl;
  if (isHttpsUrl(form.coverUrl)) update.cover_url = form.coverUrl;

  return { problems, update };
}

// ---------- Component ----------

export function InstitutionRegister({ mode = "signup" }: InstitutionRegisterProps) {
  const navigate = useNavigate();
  const {
    showToast,
    currentUniversity,
    updateUniversityProfile,
    currentCompany,
    updateCompanyProfile,
  } = useApp();
  const { user, role, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(
    searchParams.get("tab") === "university" ? "university" : "company",
  );
  const [companyForm, setCompanyForm] = useState<CompanyForm>(initialCompanyForm);
  const [universityForm, setUniversityForm] =
    useState<UniversityForm>(initialUniversityForm);
  const [stage, setStage] = useState<"form" | "loading">("form");
  const [saving, setSaving] = useState(false);
  const [showCompanyPasswordChecks, setShowCompanyPasswordChecks] = useState(false);
  const [showUniPasswordChecks, setShowUniPasswordChecks] = useState(false);
  const [loadingCompany, setLoadingCompany] = useState(mode === "complete");
  const [loadingUniversity, setLoadingUniversity] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Edit mode is derived from the authenticated session, never from AppContext.
  const isCompanyEditing =
    role === "company" &&
    mode !== "complete" &&
    (mode === "edit" || searchParams.get("edit") === "company");
  const isUniversityEditing = role === "university" && mode !== "complete";
  const needsCompanyRow = mode === "complete" || isCompanyEditing;

  // Load the signed-in company's own row (complete + edit modes).
  useEffect(() => {
    if (!userId || !needsCompanyRow) return;
    let cancelled = false;
    setLoadingCompany(true);
    setLoadError(false);

    async function loadCompany(id: string) {
      const { data, error } = await supabase
        .from("companies")
        .select(COMPANY_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("InstitutionRegister: failed to load company —", error.message);
        setLoadError(true);
      } else if (data) {
        setCompanyForm(mapCompanyRowToForm(data as RawCompanyRow));
      }
      setLoadingCompany(false);
    }

    loadCompany(userId);
    return () => {
      cancelled = true;
    };
  }, [userId, needsCompanyRow]);

  // Load the signed-in university's own row (edit mode).
  useEffect(() => {
    if (!userId || !isUniversityEditing) return;
    let cancelled = false;
    setLoadingUniversity(true);
    setLoadError(false);

    async function loadUniversity(id: string) {
      const { data, error } = await supabase
        .from("universities")
        .select(UNIVERSITY_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("InstitutionRegister: failed to load university —", error.message);
        setLoadError(true);
      } else if (data) {
        setUniversityForm(mapUniversityRowToForm(data as RawUniversityRow));
      }
      setLoadingUniversity(false);
    }

    loadUniversity(userId);
    return () => {
      cancelled = true;
    };
  }, [userId, isUniversityEditing]);

  const companyPasswordChecks = getPasswordChecks(companyForm.password);
  const universityPasswordChecks = getPasswordChecks(universityForm.password);

  function handleImageFile(
    e: ChangeEvent<HTMLInputElement>,
    apply: (dataUrl: string) => void,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please choose an image file.", "error");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      showToast("Image must be 2 MB or smaller.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") apply(reader.result);
    };
    reader.readAsDataURL(file);
    if (!IMAGES_PERSIST) {
      showToast("Preview only — image saving isn't enabled yet.", "info");
    }
  }

  // ---------- Company: signup ----------

  async function handleCompanySignup() {
    const problems = validateCompanySignup(companyForm);
    if (problems.length > 0) {
      showToast(`Please check: ${problems.join(", ")}`, "error");
      return;
    }

    setStage("loading");
    const signupRole: SignupRole = "company";
    const email = companyForm.email.trim().toLowerCase();

    const { error } = await supabase.auth.signUp({
      email,
      password: companyForm.password,
      options: {
        emailRedirectTo: `${window.location.origin}/verify-email`,
        // Read by the handle_new_user() trigger. Never put passwords or images here.
        data: {
          role: signupRole,
          company_name: companyForm.fullName.trim(),
          contact_email: companyForm.contactEmail.trim().toLowerCase(),
          address: companyForm.address.trim(),
          categories: companyForm.categories,
          eligible_years: companyForm.acceptedYears,
          application_method: companyForm.applicationMethod,
          authorised_rep_confirmed: companyForm.authorized,
        },
      },
    });

    if (error) {
      console.error("InstitutionRegister: company signUp failed —", error.message);
      showToast(getSignUpErrorMessage(error), "error");
      setStage("form");
      return;
    }

    // An already-registered email also lands here (no error, by design).
    showToast("Check your email to confirm your account.", "success");
    navigate("/verify-email", { replace: true, state: { email } });
  }

  // ---------- Company: edit ----------

  async function handleCompanyEditSave() {
    if (!userId || loadError) return;
    const problems = validateCompanyCore(companyForm);
    if (problems.length > 0) {
      showToast(`Please check: ${problems.join(", ")}`, "error");
      return;
    }

    setSaving(true);
    const { data, error } = await supabase
      .from("companies")
      .update({
        company_name: companyForm.fullName.trim(),
        categories: companyForm.categories,
        address: companyForm.address.trim(),
        contact_email: companyForm.contactEmail.trim().toLowerCase(),
        eligible_years: companyForm.acceptedYears,
        application_method: companyForm.applicationMethod,
      })
      .eq("id", userId)
      .select("id");
    setSaving(false);

    if (error || !data || data.length === 0) {
      console.error(
        "InstitutionRegister: company update failed —",
        error?.message ?? "no row matched (blocked by RLS or missing profile)",
      );
      showToast("Failed to save changes. Please try again.", "error");
      return;
    }

    // Keep legacy AppContext state in sync until it's retired.
    if (currentCompany) {
      updateCompanyProfile({
        name: companyForm.fullName,
        tagline: companyForm.tagline,
        category: companyForm.categories[0],
        description: companyForm.description,
        location: {
          address: companyForm.address,
          city: companyForm.city,
          region: companyForm.region,
        },
        acceptedYears: companyForm.acceptedYears,
        preferredProgrammes: companyForm.preferredProgrammes,
        contactInfo: {
          email: companyForm.contactEmail,
          phone: companyForm.phone,
          whatsapp: companyForm.whatsapp,
          website: companyForm.website || undefined,
          poBox: companyForm.poBox,
          contactPerson: companyForm.fullName,
        },
        socialLinks: {
          linkedin: companyForm.linkedin || undefined,
          instagram: companyForm.instagram || undefined,
          twitter: companyForm.twitter || undefined,
          facebook: companyForm.facebook || undefined,
        },
        logoUrl: companyForm.logoUrl,
        coverUrl: companyForm.coverUrl,
        additionalRequirements: companyForm.additionalRequirements,
      });
    }

    showToast("Profile updated", "success");
    navigate("/company/dashboard");
  }

  // ---------- Company: complete profile ----------

  async function handleCompleteSubmit() {
    if (!userId || loadError) return;
    const { problems, update } = buildEnrichmentUpdate(companyForm);
    if (problems.length > 0) {
      showToast(`Please check: ${problems.join(", ")}`, "error");
      return;
    }

    setSaving(true);
    const { data, error } = await supabase
      .from("companies")
      .update(update)
      .eq("id", userId)
      .select("id");
    setSaving(false);

    if (error || !data || data.length === 0) {
      console.error(
        "InstitutionRegister: profile completion failed —",
        error?.message ?? "no row matched (blocked by RLS or missing profile)",
      );
      showToast("Failed to save details. Please try again.", "error");
      return;
    }

    showToast("Profile details saved.", "success");
    navigate("/company/dashboard");
  }

  // ---------- University: signup ----------

  async function handleUniversitySignup() {
    const problems = validateUniversitySignup(universityForm);
    if (problems.length > 0) {
      showToast(`Please check: ${problems.join(", ")}`, "error");
      return;
    }

    setStage("loading");
    const signupRole: SignupRole = "university";
    const email = universityForm.email.trim().toLowerCase();
    const website = parseOptionalUrl(universityForm.website);
    const whatsapp = parseWhatsApp(universityForm.coordinatorWhatsApp);

    const { error } = await supabase.auth.signUp({
      email,
      password: universityForm.password,
      options: {
        emailRedirectTo: `${window.location.origin}/verify-email`,
        data: {
          role: signupRole,
          university_name: universityForm.fullName.trim(),
          acronym: universityForm.acronym.trim(),
          tcu_registration_number: universityForm.tcuRegistrationNumber.trim(),
          university_type: universityForm.universityType,
          year_established: Number(universityForm.establishedYear),
          address: universityForm.address.trim(),
          po_box: universityForm.poBox.trim(),
          phone: universityForm.phone.trim(),
          website: website.ok ? website.value : null,
          coordinator_whatsapp: whatsapp.ok ? whatsapp.value : null,
          accreditation_confirmed: universityForm.accredited,
        },
      },
    });

    if (error) {
      console.error("InstitutionRegister: university signUp failed —", error.message);
      showToast(getSignUpErrorMessage(error), "error");
      setStage("form");
      return;
    }

    showToast("Check your email to confirm your account.", "success");
    navigate("/verify-email", { replace: true, state: { email } });
  }

  // ---------- University: edit ----------

  async function handleUniversityEditSave() {
    if (!userId || loadError) return;
    const problems = validateUniversityCore(universityForm, true);
    if (problems.length > 0) {
      showToast(`Please check: ${problems.join(", ")}`, "error");
      return;
    }

    const website = parseOptionalUrl(universityForm.website);
    const whatsapp = parseWhatsApp(universityForm.coordinatorWhatsApp);

    // tcu_registration_number is intentionally never sent: it's the legitimacy
    // anchor the admin approved, so it can't be edited from the client.
    const update: Record<string, string | number | null> = {
      university_name: universityForm.fullName.trim(),
      acronym: universityForm.acronym.trim(),
      university_type: universityForm.universityType,
      year_established: Number(universityForm.establishedYear),
      address: universityForm.address.trim(),
      po_box: universityForm.poBox.trim(),
      phone: universityForm.phone.trim(),
      website: website.ok ? website.value : null,
      coordinator_whatsapp: whatsapp.ok ? whatsapp.value : null,
    };
    if (isHttpsUrl(universityForm.logoUrl)) update.logo_url = universityForm.logoUrl;

    setSaving(true);
    const { data, error } = await supabase
      .from("universities")
      .update(update)
      .eq("id", userId)
      .select("id");
    setSaving(false);

    if (error || !data || data.length === 0) {
      console.error(
        "InstitutionRegister: university update failed —",
        error?.message ?? "no row matched (blocked by RLS or missing profile)",
      );
      showToast("Failed to save changes. Please try again.", "error");
      return;
    }

    if (currentUniversity) {
      updateUniversityProfile({
        name: universityForm.fullName,
        acronym: universityForm.acronym,
        tcuRegistrationNumber: universityForm.tcuRegistrationNumber,
        universityType: universityForm.universityType,
        establishedYear: parseInt(universityForm.establishedYear) || 2000,
        address: universityForm.address,
        poBox: universityForm.poBox,
        phone: universityForm.phone,
        website: universityForm.website,
        logoUrl: universityForm.logoUrl,
        coordinatorWhatsApp: universityForm.coordinatorWhatsApp || undefined,
      });
    }

    showToast("Profile updated", "success");
    navigate("/university/dashboard");
  }

  // ---------- Early returns (all hooks are above this line) ----------

  const wantsCompanyEdit =
    mode === "complete" || mode === "edit" || searchParams.get("edit") === "company";

  if (authLoading && wantsCompanyEdit) {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center">
          <Spinner className="w-8 h-8 text-teal-600 mx-auto" />
          <p className="text-sm text-gray-500 mt-4">Loading your profile...</p>
        </div>
      </PublicLayout>
    );
  }

  if (mode === "complete" && (!user || role !== "company")) {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center">
          <p className="text-sm text-gray-600 mb-4">
            Please log in to your company account to complete your profile.
          </p>
          <Link to="/company/login" className="text-teal-600 font-medium hover:underline">
            Go to login
          </Link>
        </div>
      </PublicLayout>
    );
  }

  if (mode === "complete" && loadingCompany) {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center">
          <Spinner className="w-8 h-8 text-teal-600 mx-auto" />
          <p className="text-sm text-gray-500 mt-4">Loading your profile...</p>
        </div>
      </PublicLayout>
    );
  }

  if (stage === "loading") {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center">
          <Spinner className="w-8 h-8 text-teal-600 mx-auto" />
          <p className="text-sm text-gray-500 mt-4">Creating account...</p>
        </div>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <h1 className="text-2xl font-bold text-gray-900 mb-1">
          {mode === "complete" ? "Complete your company profile" : "Register your institution"}
        </h1>
        <p className="text-sm text-gray-500 mb-6">
          {mode === "complete"
            ? "Add a few more details to help students understand your company."
            : "Create an account for your company or university."}
        </p>

        {loadError && (
          <div className="mb-6 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
            <p className="text-sm text-red-600">
              We couldn't load your saved details, so saving is disabled to avoid
              overwriting them. Please refresh the page and try again.
            </p>
          </div>
        )}

        {/* Tab switch (hidden in complete mode) */}
        {mode !== "complete" && (
          <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mb-6">
            <button
              onClick={() => setTab("company")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all ${
                tab === "company"
                  ? "bg-white text-teal-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <Building2 className="w-4 h-4" /> Company
            </button>
            <button
              onClick={() => setTab("university")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all ${
                tab === "university"
                  ? "bg-white text-teal-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <GraduationCap className="w-4 h-4" /> University
            </button>
          </div>
        )}

        {mode === "complete" ? (
          // ============ COMPLETE MODE: ONLY ENRICHMENT FIELDS ============
          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">
              Just a few more details
            </h2>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Tagline (optional)
              </label>
              <Input
                name="tagline"
                placeholder="A short, catchy one-liner about your company"
                value={companyForm.tagline}
                maxLength={MAX_TAGLINE}
                onChange={(e) =>
                  setCompanyForm({ ...companyForm, tagline: e.target.value })
                }
              />
            </div>
            <Textarea
              label="Description (optional)"
              name="description"
              placeholder="Describe what your company does and what students can expect"
              rows={4}
              maxLength={MAX_DESCRIPTION}
              value={companyForm.description}
              onChange={(e) =>
                setCompanyForm({ ...companyForm, description: e.target.value })
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Office Phone (optional)"
                name="phone"
                placeholder="+255 22 123 4567"
                maxLength={20}
                value={companyForm.phone}
                onChange={(e) =>
                  setCompanyForm({ ...companyForm, phone: e.target.value })
                }
              />
              <Input
                label="WhatsApp Number (optional)"
                name="whatsapp"
                placeholder="+255 712 345 678"
                value={companyForm.whatsapp}
                onChange={(e) =>
                  setCompanyForm({
                    ...companyForm,
                    whatsapp: formatWhatsApp(e.target.value),
                  })
                }
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="P.O. Box (optional)"
                name="poBox"
                placeholder="e.g. 12345 DSM"
                maxLength={MAX_SHORT}
                value={companyForm.poBox}
                onChange={(e) =>
                  setCompanyForm({ ...companyForm, poBox: e.target.value })
                }
              />
              <Input
                label="City (optional)"
                name="city"
                placeholder="e.g. Dar es Salaam"
                maxLength={MAX_MEDIUM}
                value={companyForm.city}
                onChange={(e) =>
                  setCompanyForm({ ...companyForm, city: e.target.value })
                }
              />
            </div>
            <Input
              label="Region (optional)"
              name="region"
              placeholder="e.g. Dar es Salaam"
              maxLength={MAX_MEDIUM}
              value={companyForm.region}
              onChange={(e) =>
                setCompanyForm({ ...companyForm, region: e.target.value })
              }
            />
            <Input
              label="Website URL (optional)"
              name="website"
              placeholder="https://company.co.tz"
              maxLength={MAX_URL}
              value={companyForm.website}
              onChange={(e) =>
                setCompanyForm({ ...companyForm, website: e.target.value })
              }
            />
            <div id="social-links">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Social media links (optional)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  name="linkedin"
                  placeholder="https://linkedin.com/company/..."
                  maxLength={MAX_URL}
                  value={companyForm.linkedin}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, linkedin: e.target.value })
                  }
                />
                <Input
                  name="instagram"
                  placeholder="https://instagram.com/..."
                  maxLength={MAX_URL}
                  value={companyForm.instagram}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, instagram: e.target.value })
                  }
                />
                <Input
                  name="twitter"
                  placeholder="https://twitter.com/... or https://x.com/..."
                  maxLength={MAX_URL}
                  value={companyForm.twitter}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, twitter: e.target.value })
                  }
                />
                <Input
                  name="facebook"
                  placeholder="https://facebook.com/..."
                  maxLength={MAX_URL}
                  value={companyForm.facebook}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, facebook: e.target.value })
                  }
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Preferred programmes (optional)
              </label>
              <div className="flex flex-wrap gap-2">
                {PROGRAMME_OPTIONS.map((prog) => {
                  const selected = companyForm.preferredProgrammes.includes(prog);
                  return (
                    <button
                      key={prog}
                      type="button"
                      onClick={() =>
                        setCompanyForm({
                          ...companyForm,
                          preferredProgrammes: toggleArrayItem(
                            companyForm.preferredProgrammes,
                            prog,
                          ),
                        })
                      }
                      className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                        selected
                          ? "bg-teal-600 text-white shadow-sm"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      {prog}
                    </button>
                  );
                })}
              </div>
            </div>
            <Textarea
              label="Additional requirements (optional)"
              name="additionalRequirements"
              placeholder="e.g. Must have own laptop, must complete safety induction"
              rows={3}
              maxLength={MAX_REQUIREMENTS}
              value={companyForm.additionalRequirements}
              onChange={(e) =>
                setCompanyForm({
                  ...companyForm,
                  additionalRequirements: e.target.value,
                })
              }
            />
            <Input
              label="Positions available (optional, defaults to 1)"
              name="availableSlots"
              type="number"
              min={0}
              max={MAX_SLOTS}
              placeholder="e.g. 5"
              value={companyForm.availableSlots}
              onChange={(e) =>
                setCompanyForm({
                  ...companyForm,
                  availableSlots: e.target.value,
                })
              }
            />
            {/* Logo upload */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Company logo (optional)
              </label>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl border-2 border-dashed border-gray-200 flex items-center justify-center bg-gray-50 overflow-hidden">
                  {companyForm.logoUrl ? (
                    <img
                      src={companyForm.logoUrl}
                      alt="Logo preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-8 h-8 text-gray-300" />
                  )}
                </div>
                <label className="cursor-pointer">
                  <span className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-400 transition-all">
                    <Upload className="w-4 h-4" /> Upload logo
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleImageFile(e, (url) =>
                        setCompanyForm((prev) => ({ ...prev, logoUrl: url })),
                      )
                    }
                  />
                </label>
              </div>
            </div>
            {/* Cover upload */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Cover image (optional)
              </label>
              <div className="relative h-40 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 overflow-hidden">
                {companyForm.coverUrl ? (
                  <img
                    src={companyForm.coverUrl}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                ) : companyForm.logoUrl ? (
                  <img
                    src={companyForm.logoUrl}
                    alt="Logo as cover"
                    className="w-full h-full object-cover opacity-80"
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                    <ImageIcon className="w-10 h-10 text-gray-300" />
                    <span className="text-sm text-gray-400">
                      Upload a cover image
                    </span>
                  </div>
                )}
              </div>
              <label className="cursor-pointer mt-2 inline-block">
                <span className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-400 transition-all">
                  <Upload className="w-4 h-4" /> Upload cover
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleImageFile(e, (url) =>
                      setCompanyForm((prev) => ({ ...prev, coverUrl: url })),
                    )
                  }
                />
              </label>
            </div>

            <Button
              className="w-full"
              onClick={handleCompleteSubmit}
              disabled={saving || loadError}
            >
              <Check className="w-4 h-4" /> {saving ? "Saving..." : "Save Details"}
            </Button>
          </Card>
        ) : (
          // ============ SIGNUP / EDIT MODE ============
          <div>
            {tab === "company" ? (
              <div key="company" className="animate-[fadeIn_0.2s_ease-out]">
                <Card className="p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-gray-900">
                    Company account
                  </h2>
                  <Input
                    label="Company Email"
                    name="companyEmail"
                    type="email"
                    placeholder="info@yourcompany.co.tz"
                    maxLength={MAX_EMAIL}
                    disabled={isCompanyEditing}
                    value={companyForm.email}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, email: e.target.value })
                    }
                  />
                  {!isCompanyEditing && (
                    <div>
                      <Input
                        label="Password"
                        name="companyPassword"
                        type="password"
                        placeholder="At least 6 characters"
                        maxLength={MAX_PASSWORD}
                        value={companyForm.password}
                        onChange={(e) => {
                          setCompanyForm({ ...companyForm, password: e.target.value });
                          setShowCompanyPasswordChecks(true);
                        }}
                      />
                      {showCompanyPasswordChecks && (
                        <PasswordChecklist checks={companyPasswordChecks} />
                      )}
                    </div>
                  )}
                  <Input
                    label="Company Full Name"
                    name="companyFullName"
                    placeholder="e.g. Ardhi Surveyors Ltd"
                    maxLength={MAX_NAME}
                    value={companyForm.fullName}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, fullName: e.target.value })
                    }
                  />
                  {!isCompanyEditing && (
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={companyForm.authorized}
                        onChange={(e) =>
                          setCompanyForm({
                            ...companyForm,
                            authorized: e.target.checked,
                          })
                        }
                        className="mt-0.5 w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="text-sm text-gray-600">
                        I confirm that I am an authorized representative and agree to
                        the{" "}
                        <a href="/terms" className="text-teal-600 hover:underline">
                          Terms
                        </a>{" "}
                        &{" "}
                        <a href="/privacy" className="text-teal-600 hover:underline">
                          Privacy Policy
                        </a>
                        .
                      </span>
                    </label>
                  )}

                  <hr className="border-gray-100" />

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Categories (select all that apply)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ALL_CATEGORIES.map((cat) => {
                        const selected = companyForm.categories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              setCompanyForm({
                                ...companyForm,
                                categories: toggleArrayItem(
                                  companyForm.categories,
                                  cat,
                                ),
                              })
                            }
                            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all ${
                              selected
                                ? "bg-teal-600 text-white shadow-sm"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Input
                    label="Physical Address"
                    name="address"
                    placeholder="e.g. 123 Mlimani Tower, Sam Nujoma Road"
                    maxLength={MAX_ADDRESS}
                    value={companyForm.address}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, address: e.target.value })
                    }
                  />

                  <Input
                    label="Contact Email"
                    name="contactEmail"
                    type="email"
                    placeholder="info@company.co.tz"
                    maxLength={MAX_EMAIL}
                    value={companyForm.contactEmail}
                    onChange={(e) =>
                      setCompanyForm({
                        ...companyForm,
                        contactEmail: e.target.value,
                      })
                    }
                  />

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Placement Preferences — Accepted years
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ALL_YEARS.map((year) => {
                        const selected = companyForm.acceptedYears.includes(year);
                        return (
                          <label
                            key={year}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition-all ${
                              selected
                                ? "border-teal-500 bg-teal-50"
                                : "border-gray-200 hover:border-gray-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() =>
                                setCompanyForm({
                                  ...companyForm,
                                  acceptedYears: toggleArrayItem(
                                    companyForm.acceptedYears,
                                    year,
                                  ),
                                })
                              }
                              className="w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm text-gray-700">{year}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      How should students apply?
                    </label>
                    <select
                      value={companyForm.applicationMethod}
                      onChange={(e) =>
                        setCompanyForm({
                          ...companyForm,
                          applicationMethod:
                            e.target.value === "email_whatsapp"
                              ? "email_whatsapp"
                              : "office_visit",
                        })
                      }
                      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                    >
                      <option value="office_visit">
                        Drop off a hard-copy letter at our office
                      </option>
                      <option value="email_whatsapp">
                        Email / WhatsApp a scanned copy
                      </option>
                    </select>
                  </div>

                  <Button
                    className="w-full"
                    onClick={isCompanyEditing ? handleCompanyEditSave : handleCompanySignup}
                    disabled={saving || (isCompanyEditing && (loadError || loadingCompany))}
                  >
                    <Check className="w-4 h-4" />{" "}
                    {isCompanyEditing ? (saving ? "Saving..." : "Save Changes") : "Submit for Review"}
                  </Button>

                  <p className="text-sm text-gray-500 text-center">
                    You can add your logo, WhatsApp, and more after signing up — this takes less than a minute.
                  </p>

                  <p className="text-center text-sm text-gray-500">
                    Already have an account?{" "}
                    <Link to="/company/login" className="text-teal-600 font-medium hover:underline">
                      Log in
                    </Link>
                  </p>
                </Card>
              </div>
            ) : (
              <div key="university" className="animate-[fadeIn_0.2s_ease-out]">
                <Card className="p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-gray-900">
                    University account
                  </h2>
                  <Input
                    label="University Email"
                    name="uniEmail"
                    type="email"
                    placeholder="name@udsm.ac.tz"
                    maxLength={MAX_EMAIL}
                    disabled={isUniversityEditing}
                    value={universityForm.email}
                    onChange={(e) =>
                      setUniversityForm({ ...universityForm, email: e.target.value })
                    }
                  />
                  {!isUniversityEditing && (
                    <div>
                      <Input
                        label="Password"
                        name="uniPassword"
                        type="password"
                        placeholder="At least 6 characters"
                        maxLength={MAX_PASSWORD}
                        value={universityForm.password}
                        onChange={(e) => {
                          setUniversityForm({
                            ...universityForm,
                            password: e.target.value,
                          });
                          setShowUniPasswordChecks(true);
                        }}
                      />
                      {showUniPasswordChecks && (
                        <PasswordChecklist checks={universityPasswordChecks} />
                      )}
                    </div>
                  )}
                  <Input
                    label="University Full Name"
                    name="uniFullName"
                    placeholder="e.g. University of Dar es Salaam"
                    maxLength={MAX_NAME}
                    value={universityForm.fullName}
                    onChange={(e) =>
                      setUniversityForm({
                        ...universityForm,
                        fullName: e.target.value,
                      })
                    }
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Acronym"
                      name="acronym"
                      placeholder="e.g. UDSM, ARU, SUA"
                      maxLength={MAX_ACRONYM}
                      value={universityForm.acronym}
                      onChange={(e) =>
                        setUniversityForm({
                          ...universityForm,
                          acronym: e.target.value,
                        })
                      }
                    />
                    <Input
                      label="TCU Registration Number"
                      name="tcuReg"
                      placeholder="e.g. TCU/UDSM/001"
                      maxLength={MAX_SHORT}
                      disabled={isUniversityEditing}
                      value={universityForm.tcuRegistrationNumber}
                      onChange={(e) =>
                        setUniversityForm({
                          ...universityForm,
                          tcuRegistrationNumber: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">
                        University Type
                      </label>
                      <select
                        value={universityForm.universityType}
                        onChange={(e) =>
                          setUniversityForm({
                            ...universityForm,
                            universityType:
                              e.target.value === "Private" ? "Private" : "Public",
                          })
                        }
                        className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                      >
                        <option value="Public">Public</option>
                        <option value="Private">Private</option>
                      </select>
                    </div>
                    <Input
                      label="Year of Establishment"
                      name="establishedYear"
                      type="number"
                      placeholder="e.g. 1961"
                      value={universityForm.establishedYear}
                      onChange={(e) =>
                        setUniversityForm({
                          ...universityForm,
                          establishedYear: e.target.value,
                        })
                      }
                    />
                  </div>
                  <Input
                    label="Physical Address"
                    name="uniAddress"
                    placeholder="e.g. Mlimani Campus, University Road"
                    maxLength={MAX_ADDRESS}
                    value={universityForm.address}
                    onChange={(e) =>
                      setUniversityForm({
                        ...universityForm,
                        address: e.target.value,
                      })
                    }
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="P.O. Box"
                      name="uniPoBox"
                      placeholder="e.g. P.O. Box 35091"
                      maxLength={MAX_SHORT}
                      value={universityForm.poBox}
                      onChange={(e) =>
                        setUniversityForm({
                          ...universityForm,
                          poBox: e.target.value,
                        })
                      }
                    />
                    <Input
                      label="Official University Phone"
                      name="uniPhone"
                      placeholder="+255 22 241 0078"
                      maxLength={20}
                      value={universityForm.phone}
                      onChange={(e) =>
                        setUniversityForm({
                          ...universityForm,
                          phone: e.target.value,
                        })
                      }
                    />
                  </div>
                  <Input
                    label="Official University Website"
                    name="uniWebsite"
                    placeholder="https://www.udsm.ac.tz"
                    maxLength={MAX_URL}
                    value={universityForm.website}
                    onChange={(e) =>
                      setUniversityForm({
                        ...universityForm,
                        website: e.target.value,
                      })
                    }
                  />
                  <Input
                    label="Industrial Training Coordinator WhatsApp Number"
                    name="uniCoordinatorWhatsApp"
                    placeholder="e.g. 2557XXXXXXXX"
                    value={universityForm.coordinatorWhatsApp}
                    onChange={(e) =>
                      setUniversityForm({
                        ...universityForm,
                        coordinatorWhatsApp: formatWhatsApp(e.target.value),
                      })
                    }
                  />

                  {/* Logo upload */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      University logo
                    </label>
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-20 rounded-xl border-2 border-dashed border-gray-200 flex items-center justify-center bg-gray-50 overflow-hidden">
                        {universityForm.logoUrl ? (
                          <img
                            src={universityForm.logoUrl}
                            alt="Logo preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-8 h-8 text-gray-300" />
                        )}
                      </div>
                      <label className="cursor-pointer">
                        <span className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-400 transition-all">
                          <Upload className="w-4 h-4" /> Upload logo
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleImageFile(e, (url) =>
                              setUniversityForm((prev) => ({ ...prev, logoUrl: url })),
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>

                  {!isUniversityEditing && (
                    <>
                      <hr className="border-gray-100" />

                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={universityForm.accredited}
                          onChange={(e) =>
                            setUniversityForm({
                              ...universityForm,
                              accredited: e.target.checked,
                            })
                          }
                          className="mt-0.5 w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="text-sm text-gray-600">
                          I confirm that this institution is fully accredited by TCU and
                          I am an authorized representative.
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={universityForm.agreedTerms}
                          onChange={(e) =>
                            setUniversityForm({
                              ...universityForm,
                              agreedTerms: e.target.checked,
                            })
                          }
                          className="mt-0.5 w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="text-sm text-gray-600">
                          I agree to the{" "}
                          <a href="/terms" className="text-teal-600 hover:underline">
                            Terms
                          </a>{" "}
                          &{" "}
                          <a href="/privacy" className="text-teal-600 hover:underline">
                            Privacy Policy
                          </a>
                          .
                        </span>
                      </label>
                    </>
                  )}

                  <Button
                    className="w-full"
                    onClick={isUniversityEditing ? handleUniversityEditSave : handleUniversitySignup}
                    disabled={saving || (isUniversityEditing && (loadError || loadingUniversity))}
                  >
                    <Check className="w-4 h-4" />{" "}
                    {isUniversityEditing ? (saving ? "Saving..." : "Save Changes") : "Submit for Review"}
                  </Button>

                  <p className="text-center text-sm text-gray-500">
                    Already have an account?{" "}
                    <Link to="/company/login" className="text-teal-600 font-medium hover:underline">
                      Log in
                    </Link>
                  </p>
                </Card>
              </div>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

function PasswordChecklist({ checks }: { checks: PasswordChecks }) {
  return (
    <div className="mt-2 space-y-1.5">
      <PasswordRequirement label="At least 6 characters" met={checks.length} />
      <PasswordRequirement label="One lowercase letter" met={checks.lower} />
      <PasswordRequirement label="One uppercase letter" met={checks.upper} />
      <PasswordRequirement label="One number" met={checks.number} />
      <PasswordRequirement label="One symbol (!@#$...)" met={checks.symbol} />
    </div>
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