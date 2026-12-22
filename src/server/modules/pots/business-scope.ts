// Legacy installations stored the single restaurant's ledger under demo-business.
// Explicitly bind that ledger to its verified restaurant; never share it across tenants.
export const DEMO_BUSINESS_ID = "demo-business";
export function potsBusinessId(restaurantId: string): string {
  if (!restaurantId) throw new Error("Restaurant is required.");
  const legacyOwner = process.env.POTS_LEGACY_RESTAURANT_ID?.trim() || "demo-restaurant";
  return restaurantId === legacyOwner ? DEMO_BUSINESS_ID : restaurantId;
}
