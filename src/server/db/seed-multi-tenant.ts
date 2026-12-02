import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

import argon2 from "argon2";
import { db } from "@/server/db/client";
import {
  areas,
  categories,
  devices,
  menuItems,
  restaurants,
  restaurantTables,
  users,
} from "@/server/db/schema";

async function seedRestaurant(cfg: {
  id: string;
  code: string;
  name: string;
  city: string;
  ownerEmail: string;
  kitchenEmail: string;
  waiterEmail: string;
  menu: { id: string; code: string; name: string; category: string; priceRupees: number; veg: boolean }[];
}) {
  const passwordHash = await argon2.hash("TablorsPass#2026");

  await db
    .insert(restaurants)
    .values({
      id: cfg.id,
      code: cfg.code,
      name: cfg.name,
      ownerName: `${cfg.name} Owner`,
      email: cfg.ownerEmail,
      phone: "+91-9000000000",
      city: cfg.city,
      timezone: "Asia/Kolkata",
    })
    .onConflictDoNothing();

  await db
    .insert(users)
    .values([
      {
        id: `${cfg.id}_owner`,
        restaurantId: cfg.id,
        role: "owner",
        name: `${cfg.name} Owner`,
        email: cfg.ownerEmail,
        passwordHash,
        active: true,
      },
      {
        id: `${cfg.id}_kitchen`,
        restaurantId: cfg.id,
        role: "kitchen",
        name: `${cfg.name} Kitchen`,
        email: cfg.kitchenEmail,
        passwordHash,
        active: true,
      },
      {
        id: `${cfg.id}_waiter_1`,
        restaurantId: cfg.id,
        role: "cashier", // or waiter once userRole enum includes 'waiter'
        name: `${cfg.name} Waiter 1`,
        email: cfg.waiterEmail,
        passwordHash,
        active: true,
      },
    ])
    .onConflictDoNothing();

  const areaId = `${cfg.id}_area_main`;
  await db
    .insert(areas)
    .values({ id: areaId, restaurantId: cfg.id, name: "Main Hall", sortOrder: 0 })
    .onConflictDoNothing();

  const tableRows = Array.from({ length: 5 }, (_, idx) => ({
    id: `${cfg.id}_t0${idx + 1}`,
    restaurantId: cfg.id,
    areaId,
    label: `Table ${String(idx + 1).padStart(2, "0")}`,
    number: idx + 1,
    status: "available" as const,
  }));
  await db.insert(restaurantTables).values(tableRows).onConflictDoNothing();

  const catNames = [...new Set(cfg.menu.map((m) => m.category))];
  await db
    .insert(categories)
    .values(
      catNames.map((name, i) => ({
        id: `${cfg.id}_cat_${i + 1}`,
        restaurantId: cfg.id,
        name,
        sortOrder: i,
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(menuItems)
    .values(
      cfg.menu.map((m, i) => ({
        id: m.id,
        restaurantId: cfg.id,
        categoryId: `${cfg.id}_cat_${catNames.indexOf(m.category) + 1}`,
        code: m.code,
        name: m.name,
        description: `${cfg.name} signature ${m.name.toLowerCase()}`,
        category: m.category,
        pricePaise: Math.round(m.priceRupees * 100),
        veg: m.veg,
        available: true,
        prepMinutes: 15 + i * 3,
      })),
    )
    .onConflictDoNothing();

  // 2 devices bound to first two tables
  await db
    .insert(devices)
    .values([
      {
        id: `${cfg.id}_dev_1`,
        restaurantId: cfg.id,
        deviceUid: `${cfg.id}_uid_1`,
        tableId: `${cfg.id}_t01`,
        status: "online",
        batteryPercent: 92,
        lastSeenAt: new Date(),
      },
      {
        id: `${cfg.id}_dev_2`,
        restaurantId: cfg.id,
        deviceUid: `${cfg.id}_uid_2`,
        tableId: `${cfg.id}_t02`,
        status: "online",
        batteryPercent: 84,
        lastSeenAt: new Date(),
      },
    ])
    .onConflictDoNothing();
}

async function main() {
  await seedRestaurant({
    id: "rest_spice_garden",
    code: "TBL-SPG01",
    name: "Spice Garden",
    city: "Visakhapatnam",
    ownerEmail: "owner@spicegarden.tablors.test",
    kitchenEmail: "kitchen@spicegarden.tablors.test",
    waiterEmail: "waiter1@spicegarden.tablors.test",
    menu: [
      { id: "sg_m1", code: "SG101", name: "Paneer Tikka Masala", category: "Mains", priceRupees: 280, veg: true },
      { id: "sg_m2", code: "SG102", name: "Butter Garlic Naan", category: "Breads", priceRupees: 60, veg: true },
    ],
  });

  await seedRestaurant({
    id: "rest_coastal_bistro",
    code: "TBL-CST02",
    name: "Coastal Bistro",
    city: "Visakhapatnam",
    ownerEmail: "owner@coastalbistro.tablors.test",
    kitchenEmail: "kitchen@coastalbistro.tablors.test",
    waiterEmail: "waiter1@coastalbistro.tablors.test",
    menu: [
      { id: "cb_m1", code: "CB201", name: "Grilled Coastal Pomfret", category: "Mains", priceRupees: 490, veg: false },
      { id: "cb_m2", code: "CB202", name: "Coconut Lemon Cooler", category: "Beverages", priceRupees: 140, veg: true },
    ],
  });

  console.log("Seeded Spice Garden and Coastal Bistro.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});