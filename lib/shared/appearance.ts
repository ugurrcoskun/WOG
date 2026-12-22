export type ThemeMode = "light" | "dark" | "system";
export type Appearance = { theme: ThemeMode; solid: boolean };

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export function readAppearance(preferences: { theme?: unknown; solid?: unknown } | null | undefined): Appearance {
  return {
    theme: isThemeMode(preferences?.theme) ? preferences.theme : "system",
    solid: preferences?.solid === true,
  };
}
