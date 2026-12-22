"use client";

import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { isThemeMode, type Appearance, type ThemeMode } from "@/lib/shared/appearance";

const themeChanged = "wog:theme-changed";
const systemDark = "(prefers-color-scheme: dark)";
const AppearanceContext = createContext<{
  mode: ThemeMode;
  resolvedMode: "light" | "dark";
  toggle: () => void;
  applySavedAppearance: (value: Appearance) => void;
} | null>(null);

function subscribeToSystemTheme(listener: () => void) {
  const media = window.matchMedia(systemDark);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function subscribeToTheme(listener: () => void) {
  window.addEventListener(themeChanged, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(themeChanged, listener);
    window.removeEventListener("storage", listener);
  };
}

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error("Görünüm sağlayıcısı bulunamadı.");
  return context;
}

export default function Theme({ children, userId, demo, initialAppearance }: {
  children: ReactNode;
  userId: string;
  demo: boolean;
  initialAppearance: Appearance;
}) {
  const storageKey = `wog:theme:${userId}`;
  const [savedAppearance, setSavedAppearance] = useState(initialAppearance);
  const [temporaryMode, setTemporaryMode] = useState<{ theme: ThemeMode | null } | null>(null);
  const localMode = useSyncExternalStore(subscribeToTheme, () => {
    try {
      const stored = localStorage.getItem(storageKey);
      return isThemeMode(stored) ? stored : null;
    } catch {
      return null;
    }
  }, () => null);
  const mode = (temporaryMode ? temporaryMode.theme : localMode) ?? savedAppearance.theme;
  const systemIsDark = useSyncExternalStore(subscribeToSystemTheme, () => window.matchMedia(systemDark).matches, () => false);
  const resolvedMode = mode === "system" ? (systemIsDark ? "dark" : "light") : mode;
  const { solid } = savedAppearance;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedMode;
    root.classList.toggle("dark", resolvedMode === "dark");
    root.classList.toggle("light", resolvedMode === "light");
    root.dataset.glass = solid ? "reduced" : demo ? "full" : "system";
    root.toggleAttribute("data-glass-reduce-transparency", solid);
    root.toggleAttribute("data-wog-full-preview", demo && !solid);
  }, [resolvedMode, solid, demo]);

  function setLocalTheme(theme: ThemeMode | null) {
    try {
      if (theme) localStorage.setItem(storageKey, theme);
      else localStorage.removeItem(storageKey);
      setTemporaryMode(null);
      window.dispatchEvent(new Event(themeChanged));
    } catch {
      setTemporaryMode({ theme });
    }
  }

  function toggle() {
    setLocalTheme(resolvedMode === "light" ? "dark" : "light");
  }

  function applySavedAppearance(appearance: Appearance) {
    setSavedAppearance(appearance);
    setLocalTheme(null);
  }

  return <AppearanceContext.Provider value={{ mode, resolvedMode, toggle, applySavedAppearance }}>
    {children}
  </AppearanceContext.Provider>;
}
