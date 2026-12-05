export interface AcademicProfile {
  university: string;
  course: string;
  yearOfStudy: string;
}

// The only company fields the matcher needs. Declared structurally so this
// file doesn't import from DataContext (which imports it).
export interface MatchableCompany {
  eligible_years: string[];
  preferred_programmes: string[];
}

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Reads the three academic fields from useAuth().profile (the raw students row).
export function readAcademicProfile(
  profile: Record<string, unknown> | null,
): AcademicProfile {
  return {
    university: asTrimmedString(profile?.university),
    course: asTrimmedString(profile?.course),
    yearOfStudy: asTrimmedString(profile?.year_of_study),
  };
}

export function isStudentProfileComplete(
  profile: Record<string, unknown> | null,
): boolean {
  const p = readAcademicProfile(profile);
  return p.university !== "" && p.course !== "" && p.yearOfStudy !== "";
}

// Lowercase, drop punctuation, pad with spaces so matches respect word
// boundaries ("it" never matches inside "information").
function normalise(value: string): string {
  const words = value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return words ? ` ${words} ` : "";
}

// A company with no preferred programmes has no preference, so it matches
// everyone. Otherwise the course and a programme match when one contains the
// other as whole words. Abbreviations like "LMV" won't match; that's what the
// "Show all companies" toggle is for.
export function courseMatchesProgrammes(
  course: string,
  programmes: string[],
): boolean {
  const usable = programmes.map(normalise).filter((p) => p !== "");
  if (usable.length === 0) return true;

  const c = normalise(course);
  if (!c) return true;
  const courseIsSpecificEnough = c.trim().length >= 4;

  return usable.some((p) => c.includes(p) || (courseIsSpecificEnough && p.includes(c)));
}

export function companyMatchesStudent(
  company: MatchableCompany,
  student: AcademicProfile,
): boolean {
  const yearOk =
    company.eligible_years.length === 0 ||
    company.eligible_years.includes(student.yearOfStudy);
  return yearOk && courseMatchesProgrammes(student.course, company.preferred_programmes);
}