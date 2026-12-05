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
  // Every approved company. Saved, Applied and detail lookups rely on this
  // being unfiltered, so it must never be narrowed by the student's profile.
  companies: Company[];
  // The Explore feed: approved companies matching the student's course and
  // year when their profile is complete, otherwise the same as `companies`.
  recommendedCompanies: Company[];
  // True when `recommendedCompanies` is actually being filtered.
  isPersonalised: boolean;
  universities: University[];
  categories: Category[];
  savedCompanyIds: string[];
  appliedCompanyIds: string[];
  letterTemplate: string;
  loading: boolean;
  refreshStudentData: () => Promise<void>;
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

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, role, profile } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [savedCompanyIds, setSavedCompanyIds] = useState<string[]>([]);
  const [appliedCompanyIds, setAppliedCompanyIds] = useState<string[]>([]);
  const [letterTemplate, setLetterTemplate] = useState('');
  const [loading, setLoading] = useState(true);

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
      return;
    }

    const [savedRes, appliedRes] = await Promise.all([
      supabase.from('saved_companies').select('company_id').eq('student_id', userId),
      supabase.from('applications').select('company_id').eq('student_id', userId),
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
  }, [userId, role]);

  useEffect(() => {
    void refreshStudentData();
  }, [refreshStudentData]);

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
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);