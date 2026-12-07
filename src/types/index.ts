// ---------- Student Hub ----------

export const OPPORTUNITY_TYPES = [
  "scholarship",
  "summit",
  "fellowship",
  "internship",
  "conference",
  "exchange",
  "other",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const COURSE_LEVELS = ["beginner", "intermediate", "advanced", "all"] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];

export const COST_TYPES = ["free", "paid", "freemium"] as const;
export type CostType = (typeof COST_TYPES)[number];

export interface InternationalOpportunity {
  id: string;
  title: string;
  organization: string;
  opportunity_type: OpportunityType;
  description: string | null;
  country: string | null;
  deadline: string | null; // 'YYYY-MM-DD', null = no fixed deadline
  funding: string | null;
  eligibility: string | null;
  link_url: string;
}

export interface CapacityCourse {
  id: string;
  title: string;
  provider: string;
  category: string | null;
  description: string | null;
  level: CourseLevel;
  duration: string | null;
  cost_type: CostType;
  offers_certificate: boolean;
  link_url: string;
  expiration_date: string | null; // 'YYYY-MM-DD', null = never expires
}