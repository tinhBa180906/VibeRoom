import { create } from 'zustand';
import { AUTH_TOKEN_STORAGE_KEY } from '@/services/api';
import { AuthUser, authService, LoginRequest, RegisterRequest } from '@/services/auth.service';

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initialized: boolean;
  fetchMe: () => Promise<void>;
  login: (payload: LoginRequest) => Promise<void>;
  register: (payload: RegisterRequest) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  updateStatusNote: (statusNote: string | null) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem(AUTH_TOKEN_STORAGE_KEY),
  isAuthenticated: false,
  isLoading: false,
  initialized: false,

  fetchMe: async () => {
    set({ isLoading: true });
    try {
      const user = await authService.getMe();
      set({
        user,
        token: localStorage.getItem(AUTH_TOKEN_STORAGE_KEY),
        isAuthenticated: true,
        isLoading: false,
        initialized: true,
      });
    } catch {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        initialized: true,
      });
    }
  },

  login: async (payload) => {
    set({ isLoading: true });
    try {
      const { user, token } = await authService.login(payload);
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      set({
        user,
        token,
        isAuthenticated: true,
        isLoading: false,
        initialized: true,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  register: async (payload) => {
    set({ isLoading: true });
    try {
      const { user, token } = await authService.register(payload);
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      set({
        user,
        token,
        isAuthenticated: true,
        isLoading: false,
        initialized: true,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  loginWithGoogle: async (idToken) => {
    set({ isLoading: true });
    try {
      const { user, token } = await authService.googleLogin(idToken);
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      set({
        user,
        token,
        isAuthenticated: true,
        isLoading: false,
        initialized: true,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    try {
      await authService.logout();
    } finally {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        initialized: true,
      });
    }
  },

  updateStatusNote: async (statusNote) => {
    const updatedUser = await authService.updateStatusNote(statusNote);
    set({ user: updatedUser });
  },
}));
