export const themes = [
  // Aydınlık temalar
  {
    id: "light",
    label: "Aydınlık",
    dark: false,
    bg: "#ffffff",
    accent: "#6d44e8",
  },
  {
    id: "rose",
    label: "Gül Kurusu",
    dark: false,
    bg: "#fff8f9",
    accent: "#d93664",
  },
  {
    id: "sky",
    label: "Gökyüzü",
    dark: false,
    bg: "#f5faff",
    accent: "#0284c7",
  },
  {
    id: "mint",
    label: "Nane",
    dark: false,
    bg: "#f3fbf7",
    accent: "#0d9468",
  },
  {
    id: "amber",
    label: "Kehribar",
    dark: false,
    bg: "#fffaf2",
    accent: "#d97706",
  },
  {
    id: "lavender",
    label: "Lavanta",
    dark: false,
    bg: "#faf7ff",
    accent: "#7c3aed",
  },
  {
    id: "sand",
    label: "Sıcak Kum",
    dark: false,
    bg: "#fbf8f3",
    accent: "#b45309",
  },
  // Karanlık temalar
  {
    id: "dark",
    label: "Gece Moru",
    dark: true,
    bg: "#111118",
    accent: "#a78bfa",
  },
  {
    id: "emerald",
    label: "Zümrüt",
    dark: true,
    bg: "#0c1412",
    accent: "#34d399",
  },
  {
    id: "ocean",
    label: "Okyanus",
    dark: true,
    bg: "#0b1220",
    accent: "#38bdf8",
  },
  {
    id: "sunset",
    label: "Günbatımı",
    dark: true,
    bg: "#181112",
    accent: "#fb923c",
  },
  {
    id: "crimson",
    label: "Yakut",
    dark: true,
    bg: "#160d11",
    accent: "#f43f5e",
  },
  {
    id: "nord",
    label: "Kuzey",
    dark: true,
    bg: "#161b24",
    accent: "#88c0d0",
  },
  {
    id: "obsidian",
    label: "Obsidyen",
    dark: true,
    bg: "#09090b",
    accent: "#c084fc",
  },
] as const;

export type ThemeId = (typeof themes)[number]["id"];
export type ThemeSetting = ThemeId | "system";

export const lightThemes = themes.filter((t) => !t.dark);
export const darkThemes = themes.filter((t) => t.dark);

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return themes.some((t) => t.id === value);
}

export function isThemeSetting(
  value: string | null | undefined,
): value is ThemeSetting {
  return value === "system" || isThemeId(value);
}

export function isDarkTheme(id: ThemeId): boolean {
  return themes.find((t) => t.id === id)?.dark ?? false;
}

export function getSystemDark(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches)
  );
}

export function resolveTheme(
  setting: ThemeSetting,
  systemDark = getSystemDark(),
): ThemeId {
  if (setting === "system") return systemDark ? "dark" : "light";
  return setting;
}

export function resolveInitialThemeSetting(): ThemeSetting {
  if (typeof document === "undefined") return "system";
  const pref = document.documentElement.dataset.themePref;
  if (isThemeSetting(pref)) return pref;
  const theme = document.documentElement.dataset.theme;
  if (isThemeId(theme)) return theme;
  return "system";
}

export function resolveInitialTheme(): ThemeId {
  return resolveTheme(resolveInitialThemeSetting());
}
