"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { QUERY, THEME_KEY as KEY, type Theme } from "@/lib/theme-script";

// Light / dark / system theme with the `.dark` class on <html>. The anti-flash script
// lives in the root layout's <head> (THEME_SCRIPT) so the right class is set before
// first paint; React 19 doesn't run <script> tags rendered from client components.

type Ctx = { theme: Theme; resolvedTheme: "light" | "dark"; setTheme: (t: string) => void };
const ThemeContext = createContext<Ctx>({ theme: "system", resolvedTheme: "light", setTheme: () => {} });

function readStored(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

const subscribeSystem = (cb: () => void) => {
  const m = matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // The head script has already applied the stored choice; read it once on the client.
  const [theme, setThemeState] = useState<Theme>(() => (typeof window === "undefined" ? "system" : readStored()));
  const systemDark = useSyncExternalStore(subscribeSystem, () => matchMedia(QUERY).matches, () => false);
  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const setTheme = useCallback((t: string) => {
    const next: Theme = t === "light" || t === "dark" ? t : "system";
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    setThemeState(next);
  }, []);

  return <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
