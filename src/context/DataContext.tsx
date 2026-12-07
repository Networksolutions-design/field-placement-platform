import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import {
  companyMatchesStudent,
  isStudentProfileComplete,
  readAcademicProfile,
} from '../utils/studentProfile';
import {
  OPPORTUNITY_TYPES,
  COURSE_LEVELS,
  COST_TYPES,
  type InternationalOpportunity,
  type CapacityCourse,
  type OpportunityType,
  type CourseLevel,
  type CostType,
} from '../types';
import { todayISO } from '../utils/dates';

export interface CompanySocials {
  linkedin: string | null;
  instagram: string | null;
  x: string | null;
  facebook: string | null;
}

export interface CompanyCoordinates {
  lat: number;
  lng: number;
}

export interface Company {
  id: string;
  company_name: string;
  tagline: string | null;
  description: string | null;
  categories: string[];
  address: string;
  city: string | null;
  region: string | null;
  phone: string | null;
  whatsapp: string | null;
  contact_email: string;
  website: string | null;
  socials: CompanySocials;
  eligible_years: string[];
  preferred_programmes: string[];
  extra_requirements: string | null;
  application_method: 'office_visit' | 'email_whatsapp';
  available_slots: number;
  logo_url: string | null;
  cover_url: string | null;
  coordinates: CompanyCoordinates | null;
  status: 'approved';
}

export interface University {
  id: string;
  university_name: string;
  acronym: string | null;
  tcu_registration_number: string;
  university_type: 'Public' | 'Private';
  year_established: number | null;
  address: string;
  po_box: string;
  phone: string;
  website: string;
  coordinator_whatsapp: string | null;
  logo_url: string | null;
}

export interface Category {
  id: number;
  name: string;
  active: boolean;
  order_index: number;
}

interface DataContextValue {
  companies: Company[];
  recommendedCompanies: Company[];
  isPersonalised: boolean;
  universities: University[];
  categories: Category[];
  savedCompanyIds: string[];
  appliedCompanyIds: string[];
  letterTemplate: string;
  loading: boolean;
  refreshStudentData: () => Promise<void>;
  // Student Hub Additions
  internationalOpportunities: InternationalOpportunity[];
  capacityCourses: CapacityCourse[];
  savedOpportunityIds: string[];
  hubLoading: boolean;
  hubError: boolean;
  toggleSavedOpportunity: (opportunityId: string) => Promise<'saved' | 'removed' | 'error'>;
}

const DataContext = createContext<DataContextValue>({
  companies: [],
  recommendedCompanies: [],
  isPersonalised: false,
  universities: [],
  categories: [],
  savedCompanyIds: [],
  appliedCompanyIds: [],
  letterTemplate: '',
  loading: true,
  refreshStudentData: async () => {},
  // Student Hub Defaults
  internationalOpportunities: [],
  capacityCourses: [],
  savedOpportunityIds: [],
  hubLoading: true,
  hubError: false,
  toggleSavedOpportunity: async () => 'error',
});

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}

function asSocials(value: unknown): CompanySocials {
  const empty: CompanySocials = {
    linkedin: null,
    instagram: null,
    x: null,
    facebook: null,
  };
  if (typeof value !== 'object' || value === null) return empty;
  const v = value as Record<string, unknown>;
  return {
    linkedin: typeof v.linkedin === 'string' ? v.linkedin : null,
    instagram: typeof v.instagram === 'string' ? v.instagram : null,
    x: typeof v.x === 'string' ? v.x : null,
    facebook: typeof v.facebook === 'string' ? v.facebook : null,
  };
}

function asCoordinates(value: unknown): CompanyCoordinates | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.lat === 'number' && typeof v.lng === 'number') {
    return { lat: v.lat, lng: v.lng };
  }
  return null;
}

interface RawCompanyRow {
  id: string;
  company_name: string;
  tagline: string | null;
  description: string | null;
  categories: unknown;
  address: string;
  city: string | null;
  region: string | null;
  phone: string | null;
  whatsapp: string | null;
  contact_email: string;
  website: string | null;
  socials: unknown;
  eligible_years: unknown;
  preferred_programmes: unknown;
  extra_requirements: string | null;
  application_method: 'office_visit' | 'email_whatsapp';
  available_slots: number;
  logo_url: string | null;
  cover_url: string | null;
  coordinates: unknown;
  status: string;
}

function mapCompanyRow(row: RawCompanyRow): Company {
  return {
    id: row.id,
    company_name: row.company_name,
    tagline: row.tagline,
    description: row.description,
    categories: asStringArray(row.categories),
    address: row.address,
    city: row.city,
    region: row.region,
    phone: row.phone,
    whatsapp: row.whatsapp,
    contact_email: row.contact_email,
    website: row.website,
    socials: asSocials(row.socials),
    eligible_years: asStringArray(row.eligible_years),
    preferred_programmes: asStringArray(row.preferred_programmes),
    extra_requirements: row.extra_requirements,
    application_method: row.application_method,
    available_slots: row.available_slots,
    logo_url: row.logo_url,
    cover_url: row.cover_url,
    coordinates: asCoordinates(row.coordinates),
    status: 'approved',
  };
}

const COMPANY_COLUMNS =
  'id, company_name, tagline, description, categories, address, city, region, phone, whatsapp, contact_email, website, socials, eligible_years, preferred_programmes, extra_requirements, application_method, available_slots, logo_url, cover_url, coordinates, status';

const UNIVERSITY_COLUMNS =
  'id, university_name, acronym, tcu_registration_number, university_type, year_established, address, po_box, phone, website, coordinator_whatsapp, logo_url';

const INTERNATIONAL_COLUMNS =
  'id, title, organization, opportunity_type, description, country, deadline, funding, eligibility, link_url';

const CAPACITY_COLUMNS =
  'id, title, provider, category, description, level, duration, cost_type, offers_certificate, link_url, expiration_date';

interface RawInternationalRow {
  id: string;
  title: string;
  organization: string;
  opportunity_type: string;
  description: string | null;
  country: string | null;
  deadline: string | null;
  funding: string | null;
  eligibility: string | null;
  link_url: string;
}

interface RawCapacityRow {
  id: string;
  title: string;
  provider: string;
  category: string | null;
  description: string | null;
  level: string;
  duration: string | null;
  cost_type: string;
  offers_certificate: boolean;
  link_url: string;
  expiration_date: string | null;
}

function isOpportunityType(value: string): value is OpportunityType {
  return (OPPORTUNITY_TYPES as readonly string[]).includes(value);
}
function isCourseLevel(value: string): value is CourseLevel {
  return (COURSE_LEVELS as readonly string[]).includes(value);
}
function isCostType(value: string): value is CostType {
  return (COST_TYPES as readonly string[]).includes(value);
}

function mapInternationalRow(row: RawInternationalRow): InternationalOpportunity {
  return {
    id: row.id,
    title: row.title,
    organization: row.organization,
    opportunity_type: isOpportunityType(row.opportunity_type) ? row.opportunity_type : 'other',
    description: row.description,
    country: row.country,
    deadline: row.deadline,
    funding: row.funding,
    eligibility: row.eligibility,
    link_url: row.link_url,
  };
}

function mapCapacityRow(row: RawCapacityRow): CapacityCourse {
  return {
    id: row.id,
    title: row.title,
    provider: row.provider,
    category: row.category,
    description: row.description,
    level: isCourseLevel(row.level) ? row.level : 'all',
    duration: row.duration,
    cost_type: isCostType(row.cost_type) ? row.cost_type : 'free',
    offers_certificate: row.offers_certificate,
    link_url: row.link_url,
    expiration_date: row.expiration_date,
  };
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, role, profile } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [savedCompanyIds, setSavedCompanyIds] = useState<string[]>([]);
  const [appliedCompanyIds, setAppliedCompanyIds] = useState<string[]>([]);
  const [letterTemplate, setLetterTemplate] = useState('');
  const [loading, setLoading] = useState(true);

  // Student Hub State
  const [internationalOpportunities, setInternationalOpportunities] = useState<InternationalOpportunity[]>([]);
  const [capacityCourses, setCapacityCourses] = useState<CapacityCourse[]>([]);
  const [savedOpportunityIds, setSavedOpportunityIds] = useState<string[]>([]);
  const [hubLoading, setHubLoading] = useState(true);
  const [hubError, setHubError] = useState(false);

  // Public data: fetched once on mount.
  useEffect(() => {
    const isMountedRef = { current: true };

    async function loadPublicData() {
      const [companiesRes, universitiesRes, categoriesRes, settingsRes] =
        await Promise.all([
          supabase.from('companies').select(COMPANY_COLUMNS).eq('status', 'approved'),
          supabase.from('universities').select(UNIVERSITY_COLUMNS).eq('status', 'approved'),
          supabase
            .from('categories')
            .select('id, name, active, order_index')
            .eq('active', true)
            .order('order_index'),
          supabase
            .from('settings')
            .select('value')
            .eq('key', 'letter_template')
            .maybeSingle(),
        ]);

      if (!isMountedRef.current) return;

      if (companiesRes.error) {
        console.error('DataContext: failed to load companies —', companiesRes.error.message);
      } else {
        setCompanies((companiesRes.data as RawCompanyRow[]).map(mapCompanyRow));
      }

      if (universitiesRes.error) {
        console.error('DataContext: failed to load universities —', universitiesRes.error.message);
      } else {
        setUniversities(universitiesRes.data as University[]);
      }

      if (categoriesRes.error) {
        console.error('DataContext: failed to load categories —', categoriesRes.error.message);
      } else {
        setCategories(categoriesRes.data as Category[]);
      }

      if (settingsRes.error) {
        console.error('DataContext: failed to load letter template —', settingsRes.error.message);
      } else if (settingsRes.data) {
        const value = settingsRes.data.value as Record<string, unknown>;
        setLetterTemplate(typeof value.template === 'string' ? value.template : '');
      }

      setLoading(false);
    }

    loadPublicData();

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Student Hub: Fetch international opportunities and capacity building
  useEffect(() => {
    if (role !== 'student') return;
    let cancelled = false;
    setHubLoading(true);
    setHubError(false);

    async function loadHubData() {
      const today = todayISO();
      const [intlRes, capRes] = await Promise.all([
        supabase
          .from('international_opportunities')
          .select(INTERNATIONAL_COLUMNS)
          .eq('is_active', true)
          .order('deadline', { ascending: true, nullsFirst: false }),
        supabase
          .from('capacity_building')
          .select(CAPACITY_COLUMNS)
          .eq('is_active', true)
          .or(`expiration_date.is.null,expiration_date.gte.${today}`)
          .order('title'),
      ]);

      if (cancelled) return;

      let failed = false;

      if (intlRes.error) {
        console.error('DataContext: failed to load international opportunities —', intlRes.error.message);
        failed = true;
      } else {
        setInternationalOpportunities((intlRes.data as RawInternationalRow[]).map(mapInternationalRow));
      }

      if (capRes.error) {
        console.error('DataContext: failed to load capacity courses —', capRes.error.message);
        failed = true;
      } else {
        setCapacityCourses((capRes.data as RawCapacityRow[]).map(mapCapacityRow));
      }

      setHubError(failed);
      setHubLoading(false);
    }

    void loadHubData();
    return () => {
      cancelled = true;
    };
  }, [role]);

  // Student-specific lists (saved / applied).
  const isProviderMountedRef = useRef(true);
  useEffect(() => {
    isProviderMountedRef.current = true;
    return () => {
      isProviderMountedRef.current = false;
    };
  }, []);

  const userId = user?.id ?? null;

  const refreshStudentData = useCallback(async (): Promise<void> => {
    if (!userId || role !== 'student') {
      setSavedCompanyIds([]);
      setAppliedCompanyIds([]);
      setSavedOpportunityIds([]);
      return;
    }

    const [savedRes, appliedRes, savedOppRes] = await Promise.all([
      supabase.from('saved_companies').select('company_id').eq('student_id', userId),
      supabase.from('applications').select('company_id').eq('student_id', userId),
      supabase.from('saved_opportunities').select('opportunity_id').eq('student_id', userId),
    ]);

    if (!isProviderMountedRef.current) return;

    if (savedRes.error) {
      console.error('DataContext: failed to load saved companies —', savedRes.error.message);
    } else {
      setSavedCompanyIds(savedRes.data.map((row) => row.company_id as string));
    }

    if (appliedRes.error) {
      console.error('DataContext: failed to load applications —', appliedRes.error.message);
    } else {
      setAppliedCompanyIds(appliedRes.data.map((row) => row.company_id as string));
    }

    if (savedOppRes.error) {
      console.error('DataContext: failed to load saved opportunities —', savedOppRes.error.message);
    } else {
      setSavedOpportunityIds(savedOppRes.data.map((row) => row.opportunity_id as string));
    }
  }, [userId, role]);

  useEffect(() => {
    void refreshStudentData();
  }, [refreshStudentData]);

  const toggleSavedOpportunity = useCallback(
    async (opportunityId: string): Promise<'saved' | 'removed' | 'error'> => {
      if (!userId || role !== 'student') return 'error';

      const wasSaved = savedOpportunityIds.includes(opportunityId);

      // Optimistic update
      setSavedOpportunityIds((prev) =>
        wasSaved
          ? prev.filter((id) => id !== opportunityId)
          : prev.includes(opportunityId)
            ? prev
            : [...prev, opportunityId],
      );

      const { error } = wasSaved
        ? await supabase
            .from('saved_opportunities')
            .delete()
            .eq('student_id', userId)
            .eq('opportunity_id', opportunityId)
        : await supabase
            .from('saved_opportunities')
            .insert({ student_id: userId, opportunity_id: opportunityId });

      // 23505 = already saved (stale local state). The end state is what we wanted.
      if (error && !(error.code === '23505' && !wasSaved)) {
        console.error('DataContext: toggle saved opportunity failed —', error.message);
        // Roll back
        setSavedOpportunityIds((prev) =>
          wasSaved
            ? prev.includes(opportunityId)
              ? prev
              : [...prev, opportunityId]
            : prev.filter((id) => id !== opportunityId),
        );
        return 'error';
      }

      return wasSaved ? 'removed' : 'saved';
    },
    [userId, role, savedOpportunityIds],
  );

  // Progressive profiling: once a student has given their course and year,
  // Explore defaults to companies that accept them. This is derived from the
  // full list, never a replacement for it, so Saved, Applied and detail
  // lookups keep working for companies that don't match. Everyone else
  // (incomplete profiles, universities) gets the full list.
  const academic = useMemo(() => readAcademicProfile(profile), [profile]);
  const isPersonalised = role === 'student' && isStudentProfileComplete(profile);
  const recommendedCompanies = useMemo(
    () =>
      isPersonalised
        ? companies.filter((company) => companyMatchesStudent(company, academic))
        : companies,
    [companies, isPersonalised, academic],
  );

  return (
    <DataContext.Provider
      value={{
        companies,
        recommendedCompanies,
        isPersonalised,
        universities,
        categories,
        savedCompanyIds,
        appliedCompanyIds,
        letterTemplate,
        loading,
        refreshStudentData,
        // Student Hub
        internationalOpportunities,
        capacityCourses,
        savedOpportunityIds,
        hubLoading,
        hubError,
        toggleSavedOpportunity,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);