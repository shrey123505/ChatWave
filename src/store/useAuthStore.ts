import { create } from 'zustand';
import type { User } from 'firebase/auth';
import { getThemeDocumentTitle } from '../utils/chatHelpers';

export const ALL_THEME_CLASSES = [
  'theme-default',
  'theme-aurora',
  'theme-blue',
  'theme-rose',
  'theme-emerald',
  'theme-amoled'
];

interface AuthState {
  user: User | null;
  userProfile: any | null;
  loading: boolean;
  isRegistering: boolean;
  theme: string;
  setUser: (user: User | null) => void;
  setUserProfile: (profile: any) => void;
  setIsRegistering: (isRegistering: boolean) => void;
  setTheme: (theme: string) => void;
}

export const useAuthStore = create<AuthState>((set) => {
  const savedTheme = localStorage.getItem('chatwave-theme') || 'theme-default';
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove(...ALL_THEME_CLASSES);
    document.documentElement.classList.add(savedTheme);
    document.title = getThemeDocumentTitle(savedTheme);
  }

  return {
    user: null,
    userProfile: null,
    loading: true,
    isRegistering: false,
    theme: savedTheme,
    setUser: (user) => set((state) => ({ user, loading: false, userProfile: user ? state.userProfile : null })),
    setUserProfile: (userProfile) => set({ userProfile }),
    setIsRegistering: (isRegistering) => set({ isRegistering }),
    setTheme: (theme) => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove(...ALL_THEME_CLASSES);
        document.documentElement.classList.add(theme);
        document.title = getThemeDocumentTitle(theme);
      }
      localStorage.setItem('chatwave-theme', theme);
      set({ theme });
    }
  };
});

