export const TAB_KEYS = [
  "overview",
  "orders",
  "catalog",
  "devices",
  "loyalty",
  "accounts",
] as const;

export type TabKey = (typeof TAB_KEYS)[number];