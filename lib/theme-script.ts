// Shared by the root layout (server) and the theme provider (client). Kept out of the
// "use client" module so the layout gets the real string, not a client reference.

export type Theme = "light" | "dark" | "system";
export const THEME_KEY = "nergy-theme";
export const QUERY = "(prefers-color-scheme: dark)";

/** Runs before first paint: sets the .dark class from the stored choice or the OS. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("${QUERY}").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light"}catch(e){}})()`;
