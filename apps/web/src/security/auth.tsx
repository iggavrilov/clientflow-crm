import { createClient, type Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { demoAuthEnabled, supabasePublishableKey, supabaseUrl } from "./config";

type MfaStart = { factorId: string; challengeId: string; qrCode?: string };
type AuthState = { session: Session | null; loading: boolean; configured: boolean; authorized: boolean; signIn: (email: string, password: string) => Promise<string | null>; resetPassword: (email: string) => Promise<string | null>; startMfa: () => Promise<MfaStart | null>; verifyMfa: (factorId: string, challengeId: string, code: string) => Promise<string | null>; signOut: () => Promise<void> };
const AuthContext = createContext<AuthState | null>(null);
export const supabaseClient = supabaseUrl && supabasePublishableKey ? createClient(supabaseUrl, supabasePublishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
const client = supabaseClient;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(client));
  const [configured, setConfigured] = useState(false);
  const [authorization, setAuthorization] = useState<{ key: string; allowed: boolean } | null>(null);
  useEffect(() => {
    if (!client) return;
    void Promise.all([client.auth.getSession(), fetch(`${supabaseUrl}/auth/v1/health`, { headers: { apikey: supabasePublishableKey } })])
      .then(([{ data }, health]) => { setSession(data.session); setConfigured(health.ok); setLoading(false); })
      .catch(() => { setConfigured(false); setLoading(false); });
    const { data } = client.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!client || !session) return;
    let active = true;
    const key = `${session.user.id}:${session.access_token}`;
    void (async () => {
      try {
        const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assuranceError || assurance.currentLevel !== "aal2") { if (active) setAuthorization({ key, allowed: false }); return; }
        const { data: profile, error } = await client.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
        if (active) setAuthorization({ key, allowed: !error && profile?.is_admin === true });
      } catch {
        if (active) setAuthorization({ key, allowed: false });
      }
    })();
    return () => { active = false; };
  }, [session]);
  const value = useMemo<AuthState>(() => {
    const key = session ? `${session.user.id}:${session.access_token}` : "";
    const authorized = authorization?.key === key && authorization.allowed;
    return {
      session, loading, configured, authorized,
      signIn: async (email, password) => {
        if (!client || !configured) return "Вход временно недоступен.";
        const { error } = await client.auth.signInWithPassword({ email, password });
        return error ? "Не удалось войти. Проверьте данные или обратитесь к администратору." : null;
      },
      resetPassword: async email => {
        if (!client || !configured) return "Восстановление пароля временно недоступно.";
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        return error ? "Не удалось отправить инструкцию. Проверьте адрес или обратитесь к администратору." : null;
      },
      startMfa: async () => {
        if (!client || !configured) return null;
        const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
        if (factorsError) return null;
        const verified = factors.totp.find(factor => factor.status === "verified");
        let factorId = verified?.id;
        let qrCode: string | undefined;
        if (!factorId) {
          const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "ArchiveFlow owner" });
          if (error) return null;
          factorId = data.id;
          qrCode = data.totp.qr_code;
        }
        const { data: challenge, error } = await client.auth.mfa.challenge({ factorId });
        return error ? null : { factorId, challengeId: challenge.id, qrCode };
      },
      verifyMfa: async (factorId, challengeId, code) => {
        if (!client || !configured) return "Проверка недоступна.";
        const { error } = await client.auth.mfa.verify({ factorId, challengeId, code });
        if (error) return "Не удалось подтвердить код. Проверьте приложение-аутентификатор и повторите попытку.";
        const { data } = await client.auth.getSession();
        setSession(data.session);
        return null;
      },
      signOut: async () => { if (client) await client.auth.signOut(); setSession(null); },
    };
  }, [session, loading, configured, authorization]);
  // Demo identity is purposefully not implemented: public demo must not have an auth bypass.
  void demoAuthEnabled;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error("AuthProvider is missing"); return value; }
