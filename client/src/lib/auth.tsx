import { createContext, useContext, useCallback, useEffect, useState, type ReactNode } from "react";
import { queryClient, apiRequest } from "./queryClient";

interface UserProfile {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: string | null;
  company: string | null;
  bio: string | null;
  preferences: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface AuthState {
  isLoading: boolean;
  isAuthenticated: boolean;
  profile: UserProfile | null;
  email: string | null;
}

interface AuthContextType extends AuthState {
  login: (email: string) => Promise<{ message: string }>;
  authenticateToken: (token: string, type?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    isLoading: true,
    isAuthenticated: false,
    profile: null,
    email: null,
  });

  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setState({
          isLoading: false,
          isAuthenticated: true,
          profile: data.profile,
          email: data.email,
        });
      } else {
        setState({ isLoading: false, isAuthenticated: false, profile: null, email: null });
      }
    } catch {
      setState({ isLoading: false, isAuthenticated: false, profile: null, email: null });
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = useCallback(async (email: string) => {
    const res = await apiRequest("POST", "/api/auth/login-magic-link", { email });
    return res.json();
  }, []);

  const authenticateToken = useCallback(async (token: string, type?: string) => {
    const res = await apiRequest("POST", "/api/auth/authenticate", { token, type });
    const data = await res.json();
    setState({
      isLoading: false,
      isAuthenticated: true,
      profile: data.profile,
      email: data.profile.email,
    });
    queryClient.invalidateQueries();
  }, []);

  const logout = useCallback(async () => {
    await apiRequest("POST", "/api/auth/logout");
    setState({ isLoading: false, isAuthenticated: false, profile: null, email: null });
    queryClient.invalidateQueries();
  }, []);

  const refreshProfile = useCallback(async () => {
    await checkAuth();
  }, [checkAuth]);

  return (
    <AuthContext.Provider value={{ ...state, login, authenticateToken, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
