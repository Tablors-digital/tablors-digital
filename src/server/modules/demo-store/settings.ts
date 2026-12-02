import "server-only";

import { eq } from "drizzle-orm";
import { withAuthDb } from "@/server/db/client";
import { restaurants } from "@/server/db/schema";
import { getDoc, putDoc } from "@/server/modules/data/documents";

/** Restaurant settings stored per restaurantId in app_documents. */

export interface RestaurantSettings {
  name: string;
  logoDataUrl: string | null;
  address: string;
  gstNumber: string;
  phone: string;
  email: string;
  openingTime: string; // HH:mm
  closingTime: string;
  gstRatePercent: number;
  serviceChargePercent: number;
  /** Any other applicable levy (e.g. state cess), % of subtotal. 0 = off. */
  additionalTaxPercent: number;
  additionalTaxLabel: string;
  pricesIncludeTax: boolean;
  currency: "INR" | "USD" | "EUR" | "GBP" | "AED";
  language: "en" | "hi" | "te";
  printer: {
    enabled: boolean;
    paperWidthMm: 58 | 80;
    autoPrintOnPayment: boolean;
  };
  kitchen: {
    autoAcceptOrders: boolean;
    defaultPrepMinutes: number;
    soundAlerts: boolean;
  };
  payment: {
    cash: boolean;
    qr: boolean;
  };
}

export const defaults = (): RestaurantSettings => ({
  name: "Demo Restaurant",
  logoDataUrl: null,
  address: "",
  gstNumber: "",
  phone: "",
  email: "",
  openingTime: "10:00",
  closingTime: "23:00",
  gstRatePercent: 5,
  serviceChargePercent: 0,
  additionalTaxPercent: 0,
  additionalTaxLabel: "Additional tax",
  pricesIncludeTax: false,
  currency: "INR",
  language: "en",
  printer: {
    enabled: true,
    paperWidthMm: 80,
    autoPrintOnPayment: false,
  },
  kitchen: {
    autoAcceptOrders: false,
    defaultPrepMinutes: 15,
    soundAlerts: true,
  },
  payment: {
    cash: true,
    qr: true,
  },
});

const COLLECTION = "settings";
const ID = "restaurant";

/** The tenant's own profile row, used until the owner saves a settings document. */
async function getRestaurantProfile(
  restaurantId: string,
): Promise<Pick<RestaurantSettings, "name" | "email" | "phone" | "address"> | null> {
  // Demo / unscoped sessions have no restaurants row.
  if (!restaurantId || restaurantId === "demo-restaurant") return null;
  try {
    const [r] = await withAuthDb((tx) =>
      tx
        .select({
          name: restaurants.name,
          email: restaurants.email,
          phone: restaurants.phone,
          address: restaurants.address,
          city: restaurants.city,
        })
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1),
    );
    if (!r) return null;
    return {
      name: r.name,
      email: r.email ?? "",
      phone: r.phone ?? "",
      address: [r.address, r.city].filter(Boolean).join(", "),
    };
  } catch (err) {
    console.error("[settings] restaurant profile lookup failed", err);
    return null;
  }
}

/**
 * Saved settings merged over defaults, so newly added fields always exist.
 * With no saved document yet, name/email/phone/address come from the restaurant's
 * own row (never "Demo Restaurant" for a real tenant).
 */
export async function getSettings(
  restaurantId: string,
): Promise<RestaurantSettings> {
  const [stored, profile] = await Promise.all([
    getDoc<Partial<RestaurantSettings>>(restaurantId, COLLECTION, ID),
    getRestaurantProfile(restaurantId),
  ]);
  const base = { ...defaults(), ...(profile ?? {}) };
  if (!stored) return base;
  return {
    ...base,
    ...stored,
    // A saved doc can hold blank strings; keep the profile value in that case.
    name: stored.name || base.name,
    email: stored.email || base.email,
    phone: stored.phone || base.phone,
    address: stored.address || base.address,
    printer: { ...base.printer, ...stored.printer },
    kitchen: { ...base.kitchen, ...stored.kitchen },
    payment: { ...base.payment, ...stored.payment },
  };
}

export async function saveSettings(
  restaurantId: string,
  next: RestaurantSettings,
): Promise<void> {
  await putDoc(restaurantId, COLLECTION, ID, next);

  if (restaurantId && restaurantId !== "demo-restaurant") {
    try {
      await withAuthDb((tx) =>
        tx
          .update(restaurants)
          .set({
            name: next.name,
            email: next.email || null,
            phone: next.phone || null,
            address: next.address || null,
          })
          .where(eq(restaurants.id, restaurantId)),
      );
    } catch (err) {
      console.error("[settings] failed to sync restaurants table", err);
    }
  }
}