import { createClient, type Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { allowlist, demoAuthEnabled, supabaseAnonKey, supabaseUrl } from "./config";

type AuthState = { session: Session | null; loading: boolean; configured: boolean; authorized: boolean; signIn: (email: string, password: string) => Promise<string | null>; signOut: () => Promise<void> };
const AuthContext = createContext<AuthState | null>(null);
const client = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!client) { setLoading(false); return; }
    void client.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data } = client.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => data.subscription.unsubscribe();
  }, []);
  const value = useMemo<AuthState>(() => {
    const email = session?.user.email?.toLowerCase() ?? "";
    const authorized = Boolean(session && allowlist.includes(email));
    return {
      session, loading, configured: Boolean(client), authorized,
      signIn: async (email, password) => {
        if (!client) return "Вход временно недоступен.";
        const { error } = await client.auth.signInWithPassword({ email, password });
        return error ? "Не удалось войти. Проверьте данные или обратитесь к администратору." : null;
      },
      signOut: async () => { if (client) await client.auth.signOut(); setSession(null); },
    };
  }, [session, loading]);
  // Demo identity is purposefully not implemented: public demo must not have an auth bypass.
  void demoAuthEnabled;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error("AuthProvider is missing"); return value; }
