import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

type Role = 'student' | 'company' | 'university' | 'admin' | null;

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  role: Role;
  profile: Record<string, unknown> | null;
  emailVerified: boolean;
  loading: boolean;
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
  refreshEmailVerified: async () => false,
  refreshProfile: async () => {},
  signOut: async () => {},
});

async function detectRoleAndProfile(
  userId: string
): Promise<{ role: Role; profile: Record<string, unknown> | null }> {
  const { data: admin, error: adminErr } = await supabase
    .from('admins')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (adminErr) console.error('Admin query failed:', adminErr.message);
  if (admin) return { role: 'admin', profile: admin };

  const { data: student, error: studentErr } = await supabase
    .from('students')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (studentErr) console.error('Student query failed:', studentErr.message);
  if (student) return { role: 'student', profile: student };

  const { data: company, error: companyErr } = await supabase
    .from('companies')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (companyErr) console.error('Company query failed:', companyErr.message);
  if (company) return { role: 'company', profile: company };

  const { data: university, error: universityErr } = await supabase
    .from('universities')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (universityErr) console.error('University query failed:', universityErr.message);
  if (university) return { role: 'university', profile: university };

  return { role: null, profile: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const userIdRef = useRef<string | null>(null);

  async function loadRoleAndProfile(currentUser: User) {
    setEmailVerified(!!currentUser.email_confirmed_at);
    const { role: detectedRole, profile: detectedProfile } =
      await detectRoleAndProfile(currentUser.id);
    setRole(detectedRole);
    setProfile(detectedProfile);
  }

    useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      userIdRef.current = session?.user?.id ?? null;
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) await loadRoleAndProfile(session.user);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);

      const newId = newSession?.user?.id ?? null;

      if (event === 'TOKEN_REFRESHED' || newId === userIdRef.current) {
        if (event === 'USER_UPDATED' && newSession?.user) {
          setEmailVerified(!!newSession.user.email_confirmed_at);
        }
        return;
      }

      userIdRef.current = newId;

      if (!newSession?.user) {
        setRole(null);
        setProfile(null);
        setEmailVerified(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      const signedInUser = newSession.user;
      setTimeout(async () => {
        await loadRoleAndProfile(signedInUser);
        setLoading(false);
      }, 0);
    });

    return () => subscription.unsubscribe();
  }, []);
    // Admin sessions must not survive a browser restart.
  // The login page sets `admin_session_active` in sessionStorage on a fresh login.
  // If the app loads an admin role but that marker is missing, the session is stale —
  // sign the admin out and clear all state.
  useEffect(() => {
    if (role === "admin" && !sessionStorage.getItem("admin_session_active")) {
      supabase.auth.signOut().finally(() => {
        setSession(null);
        setUser(null);
        setRole(null);
        setProfile(null);
        setEmailVerified(false);
      });
    }
  }, [role]);

  const refreshEmailVerified = async (): Promise<boolean> => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return false;
    const verified = !!data.user.email_confirmed_at;
    setEmailVerified(verified);
    setUser(data.user);
    return verified;
  };
  const refreshProfile = async (): Promise<void> => {
    if (!user) return;
    await loadRoleAndProfile(user);
  };
  
  

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
     <AuthContext.Provider
      value={{
        session,
        user,
        role,
        profile,
        emailVerified,
        loading,
        refreshEmailVerified,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);