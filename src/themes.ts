export const themes = [
  // Aydınlık temalar
  {
    id: "porcelain",
    label: "Porselen",
    dark: false,
    bg: "#fcfcfa",
    accent: "#44403c",
  },
  {
    id: "rose",
    label: "Gül Kurusu",
    dark: false,
    bg: "#fff8f9",
    accent: "#d93664",
  },
  {
    id: "zeytin",
    label: "Zeytin",
    dark: false,
    bg: "#f8f9f1",
    accent: "#5c6626",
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
    id: "toprak",
    label: "Toprak",
    dark: false,
    bg: "#fbf4ee",
    accent: "#a34a24",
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
    id: "antrasit",
    label: "Antrasit",
    dark: true,
    bg: "#141311",
    accent: "#d8d3c8",
  },
  {
    id: "emerald",
    label: "Zümrüt",
    dark: true,
    bg: "#0c1412",
    accent: "#34d399",
  },
  {
    id: "orman",
    label: "Orman",
    dark: true,
    bg: "#151810",
    accent: "#a3b18a",
  },
  {
    id: "sunset",
    label: "Günbatımı",
    dark: true,
    bg: "#181112",
    accent: "#fb923c",
  },
  {
    id: "kakao",
    label: "Kakao",
    dark: true,
    bg: "#181210",
    accent: "#d99a5c",
  },
  {
    id: "crimson",
    label: "Yakut",
    dark: true,
    bg: "#160d11",
    accent: "#f43f5e",
  },
  {
    id: "hardal",
    label: "Hardal",
    dark: true,
    bg: "#17150c",
    accent: "#e3b505",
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
  if (setting === "system") return systemDark ? "antrasit" : "porcelain";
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
