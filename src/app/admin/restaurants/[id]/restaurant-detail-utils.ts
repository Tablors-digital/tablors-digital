export type TabKey = "overview" | "orders" | "catalog" | "devices" | "loyalty" | "accounts";

export const TAB_KEYS: readonly TabKey[] = [
  "overview",
  "orders",
  "catalog",
  "devices",
  "loyalty",
  "accounts",
];

export function isTabKey(value: unknown): value is TabKey {
  return typeof value === "string" && (TAB_KEYS as readonly string[]).includes(value);
}