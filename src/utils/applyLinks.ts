import { safeExternalUrl } from "@/utils/safeUrl";

// ---------- Types ----------

export interface ApplyCoordinates {
  lat: number;
  lng: number;
}

export interface ApplyCompanyInput {
  name: string;
  applicationMethod: string;
  email: string | null;
  whatsapp: string | null; // raw as stored; validated here
  phone: string | null;
  websiteUrl: string | null;
  address: string;
  city: string | null;
  region: string | null;
  coordinates: ApplyCoordinates | null;
}

export interface ApplicantInput {
  fullName: string;
  course: string;
  university: string;
  yearOfStudy: string;
}

export interface ContactFallback {
  websiteUrl: string | null;
  telHref: string | null;
}

export type ApplyPlan =
  | {
      kind: "remote";
      // True when application_method was not a value we recognise, so the
      // card says "Contact the company" instead of claiming email/WhatsApp.
      generic: boolean;
      email: string | null;
      mailtoUrl: string | null;
      whatsappUrl: string | null;
    }
  | {
      kind: "office";
      addressText: string;
      directionsUrl: string;
      telHref: string | null;
    }
  | {
      kind: "unavailable";
      method: "remote" | "office";
      fallback: ContactFallback;
    };

// ---------- Validation ----------

const MAX_FIELD = 120;
const MAX_MAILTO_BODY = 900;

// Deliberately stricter than a general email regex. The address is
// concatenated straight into a mailto: URL, so characters that could start a
// new header (? & , ; %) or break out of the URL are rejected outright.
const EMAIL_PATTERN =
  /^[A-Za-z0-9._+-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;
const RAW_PHONE_CHARS = /^\+?[\d\s\-().]+$/;
const E164_DIGITS = /^[1-9]\d{8,14}$/; // no leading zero: wa.me needs the country code

// Rough bounding box around Tanzania. It only guards against obviously bad
// coordinates (0,0, swapped lat/lng, another continent).
const TZ_LAT_MIN = -12.5;
const TZ_LAT_MAX = -0.5;
const TZ_LNG_MIN = 29;
const TZ_LNG_MAX = 41;

export function normalizeEmail(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (value.length === 0 || value.length > 254 || value.includes("..")) return null;
  return EMAIL_PATTERN.test(value) ? value : null;
}

// Returns digits only (e.g. "255712345678"), or null if the value is missing
// or isn't a plausible international number. Letters or symbols in the raw
// value make it invalid, so "2557123abc" isn't quietly "repaired".
export function normalizeWhatsApp(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || !RAW_PHONE_CHARS.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  return E164_DIGITS.test(digits) ? digits : null;
}

export function normalizeTelHref(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || !RAW_PHONE_CHARS.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${raw.startsWith("+") ? "+" : ""}${digits}`;
}

function isUsableCoordinates(c: ApplyCoordinates | null): c is ApplyCoordinates {
  return (
    c !== null &&
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng) &&
    c.lat >= TZ_LAT_MIN &&
    c.lat <= TZ_LAT_MAX &&
    c.lng >= TZ_LNG_MIN &&
    c.lng <= TZ_LNG_MAX
  );
}

// Strips control characters, collapses whitespace and caps the length.
// Applied to every piece of text that ends up inside a message or a URL.
function clean(value: string | null | undefined, max = MAX_FIELD): string {
  if (typeof value !== "string") return "";
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
  );
}

// ---------- Messages ----------

function describeApplicant(applicant: ApplicantInput | null): string {
  if (!applicant) return "";
  const year = clean(applicant.yearOfStudy, 30);
  const course = clean(applicant.course);
  const university = clean(applicant.university);
  const status = [year, course].filter(Boolean).join(" ");
  if (!status && !university) return "";

  const article = /^[aeiou]/i.test(status) ? "an" : "a";
  const base = status ? `I am ${article} ${status} student` : "I am a student";
  return university ? `${base} at ${university}.` : `${base}.`;
}

export function buildWhatsAppMessage(
  companyName: string,
  applicant: ApplicantInput | null,
): string {
  const name = clean(applicant?.fullName);
  const company = clean(companyName);
  return [
    name ? `Hello, my name is ${name}.` : "Hello,",
    describeApplicant(applicant),
    `I would like to apply for a field placement ${company ? `at ${company}` : "with your company"}.`,
    "I am sending my application letter, CV and student ID. Thank you.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildEmailSubject(applicant: ApplicantInput | null): string {
  const name = clean(applicant?.fullName, 80);
  const course = clean(applicant?.course, 80);
  const tail = [name, course].filter(Boolean).join(", ");
  return tail ? `Field placement application - ${tail}` : "Field placement application";
}

export function buildEmailBody(companyName: string, applicant: ApplicantInput | null): string {
  const name = clean(applicant?.fullName);
  const company = clean(companyName);
  const intro = [name ? `My name is ${name}.` : "", describeApplicant(applicant)]
    .filter(Boolean)
    .join(" ");

  const paragraphs = [
    "Dear Hiring Manager,",
    intro,
    `I would like to apply for a field placement ${company ? `at ${company}` : "with your company"}.`,
    "I have attached my application letter, CV and a copy of my student ID.",
    "Thank you for your consideration.",
    name ? `Kind regards,\r\n${name}` : "Kind regards",
  ].filter(Boolean);

  return paragraphs.join("\r\n\r\n").slice(0, MAX_MAILTO_BODY);
}

// ---------- Link builders ----------
// Each builder re-validates its input and returns null on anything unsafe,
// so a caller that forgets to validate still can't produce a bad link.

export function buildWhatsAppUrl(rawNumber: string, message: string): string | null {
  const digits = normalizeWhatsApp(rawNumber);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// encodeURIComponent, not URLSearchParams: the latter writes spaces as "+",
// which mail clients show literally.
export function buildMailtoUrl(rawEmail: string, subject: string, body: string): string | null {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const JUNK_ADDRESS = /^(n\/?a|none|nil|null|unknown|tbd|not provided|-+|\.+)$/i;

function isUsableAddress(value: string): boolean {
  return value.length >= 3 && /[A-Za-z0-9]/.test(value) && !JUNK_ADDRESS.test(value);
}

// Address, then city and region only when they add something. Skips parts
// the address already contains, so "Dar es Salaam, Dar es Salaam" never
// appears twice.
function addressParts(
  address: string,
  city: string | null,
  region: string | null,
): string[] | null {
  const base = clean(address, 200);
  if (!isUsableAddress(base)) return null;

  const parts = [base];
  let haystack = base.toLowerCase();
  for (const raw of [city, region]) {
    const part = clean(raw, 100);
    if (!part) continue;
    const lower = part.toLowerCase();
    if (haystack.includes(lower)) continue;
    parts.push(part);
    haystack += `, ${lower}`;
  }
  return parts;
}

export function buildDirections(
  input: Pick<ApplyCompanyInput, "address" | "city" | "region" | "coordinates">,
): { directionsUrl: string; addressText: string } | null {
  const parts = addressParts(input.address, input.city, input.region);
  const coords = isUsableCoordinates(input.coordinates) ? input.coordinates : null;

  let destination: string;
  if (coords) {
    destination = `${coords.lat},${coords.lng}`; // precise when the company pinned its office
  } else if (parts) {
    const text = parts.join(", ");
    // Bias the search to Tanzania so informal addresses don't resolve abroad.
    destination = /tanzania/i.test(text) ? text : `${text}, Tanzania`;
  } else {
    return null; // never offer directions to nothing, or to just a city
  }

  return {
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`,
    addressText: parts ? parts.join(", ") : "Location pinned by the company",
  };
}

// ---------- Plan ----------

function buildFallback(company: ApplyCompanyInput): ContactFallback {
  return {
    websiteUrl: safeExternalUrl(company.websiteUrl),
    telHref: normalizeTelHref(company.phone),
  };
}

export function resolveApplyPlan(
  company: ApplyCompanyInput,
  applicant: ApplicantInput | null,
): ApplyPlan {
  if (company.applicationMethod === "office_visit") {
    const directions = buildDirections(company);
    if (!directions) {
      return { kind: "unavailable", method: "office", fallback: buildFallback(company) };
    }
    return {
      kind: "office",
      addressText: directions.addressText,
      directionsUrl: directions.directionsUrl,
      telHref: normalizeTelHref(company.phone),
    };
  }

  // 'email_whatsapp', or anything unrecognised (the database CHECK should
  // prevent that, but handle it defensively).
  const email = normalizeEmail(company.email);
  const whatsappDigits = normalizeWhatsApp(company.whatsapp);

  const mailtoUrl = email
    ? buildMailtoUrl(email, buildEmailSubject(applicant), buildEmailBody(company.name, applicant))
    : null;
  const whatsappUrl = whatsappDigits
    ? buildWhatsAppUrl(whatsappDigits, buildWhatsAppMessage(company.name, applicant))
    : null;

  if (!mailtoUrl && !whatsappUrl) {
    return { kind: "unavailable", method: "remote", fallback: buildFallback(company) };
  }

  return {
    kind: "remote",
    generic: company.applicationMethod !== "email_whatsapp",
    email: mailtoUrl ? email : null,
    mailtoUrl,
    whatsappUrl,
  };
}