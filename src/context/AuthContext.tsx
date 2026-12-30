import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { markStaffActiveOnLogin } from "@/services/api";
import { demoStore } from "@/services/demoStore";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import type { AppRole, Profile } from "@/types/domain";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: AppRole[];
  loading: boolean;
  passwordRecovery: boolean;
  clearPasswordRecovery: () => void;
  hasRole: (role: AppRole) => boolean;
  hasAnyRole: (allowed: AppRole[]) => boolean;
  isStaff: boolean;
  demoLoginAs: (role: AppRole) => void;
  demoRegisterCustomer: (params: {
    full_name: string;
    mobile: string;
    email: string;
    password: string;
  }) => void;
  demoLoginWithEmail: (email: string, password: string) => AppRole[];
  refreshAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  profile: null,
  roles: [],
  loading: true,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  hasRole: () => false,
  hasAnyRole: () => false,
  isStaff: false,
  demoLoginAs: () => {},
  demoRegisterCustomer: () => {},
  demoLoginWithEmail: () => ["customer"],
  refreshAuth: async () => {},
  signOut: async () => {},
});

const DEMO_ROLE_STORAGE_KEY = "rms_preview_role";
const DEMO_SESSION_STORAGE_KEY = "rms_preview_active_session_v1";

function loadInitialPreviewSession(): { profile: Profile; roles: AppRole[] } | null {
  if (isSupabaseConfigured) return null;
  try {
    const savedSession = localStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (savedSession) {
      return JSON.parse(savedSession) as { profile: Profile; roles: AppRole[] };
    }
    const savedRole = localStorage.getItem(DEMO_ROLE_STORAGE_KEY) as AppRole | null;
    if (savedRole) {
      return demoStore.getDemoUser(savedRole);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const initialPreview = loadInitialPreviewSession();
  const [demoUser, setDemoUser] = useState<User | null>(() =>
    initialPreview
      ? ({ id: initialPreview.profile.id, email: initialPreview.profile.email } as User)
      : null,
  );
  const [profile, setProfile] = useState<Profile | null>(() => initialPreview?.profile ?? null);
  const [roles, setRoles] = useState<AppRole[]>(() => initialPreview?.roles ?? []);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(
    () =>
      isSupabaseConfigured &&
      typeof window !== "undefined" &&
      window.location.hash.includes("type=recovery"),
  );
  const loadReqRef = useRef(0);
  const activeUidRef = useRef<string | null>(null);

  const loadUserDetails = useCallback(
    async (authUser: User | undefined, options?: { activateOnLogin?: boolean }) => {
      const reqId = ++loadReqRef.current;
      const uid = authUser?.id;
      if (!uid || !isSupabaseConfigured) {
        activeUidRef.current = null;
        setProfile(null);
        setRoles([]);
        setLoading(false);
        return;
      }

      if (activeUidRef.current !== uid) {
        setLoading(true);
      }

      try {
        if (options?.activateOnLogin) {
          await markStaffActiveOnLogin(authUser?.email ?? undefined);
          if (reqId !== loadReqRef.current) return;
        }

        const [profRes, roleRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", uid),
      ]);

      if (reqId !== loadReqRef.current) return;

      if (profRes.data) {
        setProfile(profRes.data as Profile);
      } else if (authUser) {
        const meta = (authUser.user_metadata ?? {}) as { full_name?: string; mobile?: string };
        const { data: createdProf } = await supabase
          .from("profiles")
          .upsert(
            {
              id: uid,
              email: authUser.email ?? "",
              full_name: meta.full_name ?? authUser.email?.split("@")[0] ?? "Customer",
              mobile: meta.mobile ?? null,
            },
            { onConflict: "id" },
          )
          .select("*")
          .maybeSingle();
        if (reqId !== loadReqRef.current) return;
        if (createdProf) setProfile(createdProf as Profile);
      }

      let extracted = (!roleRes.error ? (roleRes.data ?? []) : []).map(
        (r) => r.role as AppRole,
      );

      if (extracted.length === 0) {
        const { data: rpcRoles, error: rpcErr } = await supabase.rpc("current_user_roles");
        if (reqId !== loadReqRef.current) return;
        if (!rpcErr && Array.isArray(rpcRoles) && rpcRoles.length > 0) {
          extracted = rpcRoles as AppRole[];
        }
      }

      activeUidRef.current = uid;
      setRoles(extracted.length > 0 ? extracted : ["customer"]);
    } catch {
      if (reqId !== loadReqRef.current) return;
      setRoles((prev) => (prev.length > 0 ? prev : ["customer"]));
    } finally {
      if (reqId === loadReqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const applyDemoSession = useCallback((nextProfile: Profile, nextRoles: AppRole[]) => {
    try {
      localStorage.setItem(
        DEMO_SESSION_STORAGE_KEY,
        JSON.stringify({ profile: nextProfile, roles: nextRoles }),
      );
    } catch {
      // Ignore storage errors
    }
    setDemoUser({ id: nextProfile.id, email: nextProfile.email } as User);
    setProfile(nextProfile);
    setRoles(nextRoles);
    setLoading(false);
  }, []);

  const demoLoginAs = useCallback(
    (role: AppRole) => {
      if (isSupabaseConfigured) return;
      localStorage.setItem(DEMO_ROLE_STORAGE_KEY, role);
      const demo = demoStore.getDemoUser(role);
      applyDemoSession(demo.profile, demo.roles);
    },
    [applyDemoSession],
  );

  const demoRegisterCustomer = useCallback(
    (params: { full_name: string; mobile: string; email: string; password: string }) => {
      if (isSupabaseConfigured) return;
      const created = demoStore.registerCustomer(params);
      localStorage.setItem(DEMO_ROLE_STORAGE_KEY, "customer");
      applyDemoSession(created.profile, created.roles);
    },
    [applyDemoSession],
  );

  const demoLoginWithEmail = useCallback(
    (email: string, password: string): AppRole[] => {
      if (isSupabaseConfigured) return [];
      const found = demoStore.loginWithEmail(email, password);
      localStorage.setItem(DEMO_ROLE_STORAGE_KEY, found.roles[0] ?? "customer");
      applyDemoSession(found.profile, found.roles);
      return found.roles;
    },
    [applyDemoSession],
  );

  const refreshAuth = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await loadUserDetails(data.session?.user);
  }, [loadUserDetails]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    refreshAuth();

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecovery(true);
      } else if (event === "SIGNED_OUT") {
        setPasswordRecovery(false);
      }
      if (nextSession?.user?.id && nextSession.user.id !== activeUidRef.current) {
        setLoading(true);
      }
      setSession(nextSession);
      void loadUserDetails(nextSession?.user, {
        activateOnLogin: event === "SIGNED_IN",
      });
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refreshAuth, loadUserDetails]);

  const hasRole = useCallback((role: AppRole) => roles.includes(role), [roles]);
  const hasAnyRole = useCallback(
    (allowed: AppRole[]) => allowed.some((r) => roles.includes(r)),
    [roles],
  );
  const isStaff = hasAnyRole(["super_admin", "admin", "cashier", "kitchen_staff", "delivery_agent"]);

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
  }, []);

  const signOut = async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    } else {
      localStorage.removeItem(DEMO_ROLE_STORAGE_KEY);
      localStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
      setDemoUser(null);
    }
    setPasswordRecovery(false);
    setSession(null);
    setProfile(null);
    setRoles([]);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: isSupabaseConfigured ? (session?.user ?? null) : demoUser,
        profile,
        roles,
        loading,
        passwordRecovery,
        clearPasswordRecovery,
        hasRole,
        hasAnyRole,
        isStaff,
        demoLoginAs,
        demoRegisterCustomer,
        demoLoginWithEmail,
        refreshAuth,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
