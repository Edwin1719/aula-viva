const TITLE_PREFIX = /^(dra?\.|profa?\.)\s+/i;

export function getPersonaInitials(name: string): string {
  const parts = name
    .replace(TITLE_PREFIX, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const initials = parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return initials || "?";
}
