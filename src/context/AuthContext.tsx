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
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type Role = 'student' | 'company' | 'university' | 'admin' | null;
type Profile = Record<string, unknown>;

// ---------- Admin-session marker ----------
export const ADMIN_SESSION_FLAG = 'admin_session_active';

export function markAdminSession(): void {
  try {
    sessionStorage.setItem(ADMIN_SESSION_FLAG, 'true');
  } catch {}
}

export function clearAdminSession(): void {
  try {
    sessionStorage.removeItem(ADMIN_SESSION_FLAG);
  } catch {}
}

function hasAdminSession(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_FLAG) === 'true';
  } catch {
    return true;
  }
}

// ---------- Identity lookup ----------

interface Identity {
  userId: string | null;
  role: Role;
  profile: Profile | null;
  failed: boolean;
}

const EMPTY_IDENTITY: Identity = { userId: null, role: null, profile: null, failed: false };
const RETRY_DELAY_MS = 400;

// Every column on `students`, listed explicitly so a column added later
// doesn't silently start flowing into `profile`.
const STUDENT_COLUMNS =
  'id, email, full_name, university, course, year_of_study, bio, skills, languages, phone, portfolio_url, expected_graduation_year, photo_url, featured_photo_urls, email_verified, created_at, updated_at';

interface Lookup {
  role: Exclude<Role, null>;
  table: string;
  error: { message: string } | null;
  data: Profile | null;
}

async function detectIdentity(userId: string): Promise<Identity> {
  const [admin, student, company, university] = await Promise.all([
    supabase.from('admins').select('id, email, role').eq('id', userId).maybeSingle(),
    supabase.from('students').select(STUDENT_COLUMNS).eq('id', userId).maybeSingle(),
    supabase.from('companies').select('*').eq('id', userId).maybeSingle(),
    supabase.from('universities').select('*').eq('id', userId).maybeSingle(),
  ]);

  const lookups: Lookup[] = [
    { role: 'admin', table: 'admins', error: admin.error, data: admin.data as Profile | null },
    { role: 'student', table: 'students', error: student.error, data: student.data as Profile | null },
    { role: 'company', table: 'companies', error: company.error, data: company.data as Profile | null },
    { role: 'university', table: 'universities', error: university.error, data: university.data as Profile | null },
  ];

  for (const lookup of lookups) {
    if (lookup.error) {
      console.error(`AuthContext: ${lookup.table} lookup failed —`, lookup.error.message);
      return { userId, role: null, profile: null, failed: true };
    }
    if (lookup.data) {
      return { userId, role: lookup.role, profile: lookup.data, failed: false };
    }
  }

  return { userId, role: null, profile: null, failed: false };
}

async function detectIdentityWithRetry(userId: string): Promise<Identity> {
  const first = await detectIdentity(userId);
  if (!first.failed) return first;
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return detectIdentity(userId);
}

function sameUser(a: User | null, b: User | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email_confirmed_at === b.email_confirmed_at &&
    a.updated_at === b.updated_at
  );
}

// ---------- Context ----------

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  role: Role;
  profile: Profile | null;
  emailVerified: boolean;
  loading: boolean;
  identityError: boolean;
  refreshEmailVerified: () => Promise<boolean>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  role: null,
  profile: null,
  emailVerified: false,
  loading: true,
  identityError: false,
  refreshEmailVerified: async () => false,
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [identity, setIdentity] = useState<Identity>(EMPTY_IDENTITY);
  const loadSeqRef = useRef(0);
  const staleAdminSignOutRef = useRef(false);

  const userId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error('AuthContext: getSession failed —', error.message);
        setSession(data.session);
        setUser((prev) => (sameUser(prev, data.session?.user ?? null) ? prev : data.session?.user ?? null));
        setAuthReady(true);
      })
      .catch((err: unknown) => {
        console.error('AuthContext: getSession threw —', err);
        if (!cancelled) setAuthReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser((prev) => (sameUser(prev, newSession?.user ?? null) ? prev : newSession?.user ?? null));
      setAuthReady(true);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;

    if (!userId) {
      setIdentity(EMPTY_IDENTITY);
      return;
    }

    const seq = ++loadSeqRef.current;
    let cancelled = false;

    detectIdentityWithRetry(userId).then((next) => {
      if (cancelled || seq !== loadSeqRef.current) return;
      setIdentity(next);
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, userId]);

  const identityResolved = userId !== null && identity.userId === userId;
  const loading = !authReady || (userId !== null && !identityResolved);
  const role: Role = identityResolved ? identity.role : null;
  const profile = identityResolved ? identity.profile : null;
  const identityError = identityResolved && identity.failed;
  const emailVerified = !!user?.email_confirmed_at;

  useEffect(() => {
    if (loading || role !== 'admin') return;
    if (hasAdminSession()) {
      staleAdminSignOutRef.current = false;
      return;
    }
    if (staleAdminSignOutRef.current) return;
    staleAdminSignOutRef.current = true;
    void supabase.auth.signOut().then(({ error }) => {
      if (error) console.error('AuthContext: stale admin sign-out failed —', error.message);
    });
  }, [loading, role]);

  const refreshEmailVerified = useCallback(async (): Promise<boolean> => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return false;
    setUser((prev) => (sameUser(prev, data.user) ? prev : data.user));
    return !!data.user.email_confirmed_at;
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!userId) return;
    const seq = ++loadSeqRef.current;
    const next = await detectIdentityWithRetry(userId);
    if (seq !== loadSeqRef.current) return;
    setIdentity(next);
  }, [userId]);

  const signOut = useCallback(async (): Promise<void> => {
    clearAdminSession();
    const { error } = await supabase.auth.signOut();
    if (error) console.error('AuthContext: signOut failed —', error.message);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      role,
      profile,
      emailVerified,
      loading,
      identityError,
      refreshEmailVerified,
      refreshProfile,
      signOut,
    }),
    [
      session,
      user,
      role,
      profile,
      emailVerified,
      loading,
      identityError,
      refreshEmailVerified,
      refreshProfile,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);