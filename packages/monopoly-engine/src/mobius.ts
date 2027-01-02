import type {
  BoardSpace,
  ColorGroupInfo,
  CompanySpace,
  MobiusTelemetryEvent,
  PropertyGroupId,
} from "./types.js";

/** Total number of spaces on the 3-ring nested Möbius spiral board. */
export const MOBIUS_BOARD_SIZE = 64;

/** Fixed special coordinates on mobius64. */
export const MOBIUS_GO_POS = 0;
export const MOBIUS_JAIL_POS = 8;
export const MOBIUS_CASINO_POS = 16;
export const MOBIUS_GO_TO_JAIL_POS = 24;
export const MOBIUS_MID_GATE_POS = 31;
export const MOBIUS_INNER_GATE_POS = 51;
export const MOBIUS_ESCAPE_POS = 63;

export interface MobiusRingMeta {
  index: 0 | 1 | 2;
  id: "outer" | "mid" | "inner";
  name: string;
  subtitle: string;
  accent: string;
  startPos: number;
  endPos: number;
  tileCount: number;
  sides: number;
}

export const MOBIUS_RINGS: readonly MobiusRingMeta[] = [
  {
    index: 0,
    id: "outer",
    name: "Outer Realm",
    subtitle: "Modern Enterprises",
    accent: "#10b981",
    startPos: 0,
    endPos: 31,
    tileCount: 32,
    sides: 8,
  },
  {
    index: 1,
    id: "mid",
    name: "Mythic Ring",
    subtitle: "Sects & Pantheons",
    accent: "#a855f7",
    startPos: 32,
    endPos: 51,
    tileCount: 20,
    sides: 5,
  },
  {
    index: 2,
    id: "inner",
    name: "Inner Core",
    subtitle: "Absolute Nebulas",
    accent: "#f59e0b",
    startPos: 52,
    endPos: 63,
    tileCount: 12,
    sides: 3,
  },
];

/** Returns which ring (0 = Outer, 1 = Mid, 2 = Inner) a mobius64 position lives on. */
export function getMobiusRing(position: number): 0 | 1 | 2 {
  const norm = ((position % MOBIUS_BOARD_SIZE) + MOBIUS_BOARD_SIZE) % MOBIUS_BOARD_SIZE;
  if (norm >= 52) return 2;
  if (norm >= 32) return 1;
  return 0;
}

/**
 * Property groups used by mobius64:
 * - Ring 0 (Outer): 8 classic real-company groups (reusing bundled SVGs in /logos/)
 * - Ring 1 (Mid):   5 Xianxia, Mythic & Pantheon groups
 * - Ring 2 (Inner): 3 Primordial & Constellation Nebula groups
 */
export const MOBIUS_PROPERTY_GROUPS: Record<PropertyGroupId, ColorGroupInfo> = {
  supermarkets: {
    id: "supermarkets",
    name: "Supermarkets",
    hexColor: "#8B4513",
    buildCost: 500,
    buildable: true,
    positions: [1, 3],
  },
  apparel: {
    id: "apparel",
    name: "Apparel & Cosmetics",
    hexColor: "#5BC0EB",
    buildCost: 500,
    buildable: true,
    positions: [6, 9, 10],
  },
  cafes: {
    id: "cafes",
    name: "Cafes & Restaurants",
    hexColor: "#D93A96",
    buildCost: 1000,
    buildable: true,
    positions: [11, 13, 14],
  },
  social: {
    id: "social",
    name: "Social Networks",
    hexColor: "#F7941D",
    buildCost: 1000,
    buildable: true,
    positions: [17, 19, 20],
  },
  airlines: {
    id: "airlines",
    name: "Airlines",
    hexColor: "#ED1B24",
    buildCost: 1500,
    buildable: true,
    positions: [],
  },
  marketplaces: {
    id: "marketplaces",
    name: "Marketplaces",
    hexColor: "#EAB308",
    buildCost: 1500,
    buildable: true,
    positions: [21, 23, 25],
  },
  automotive: {
    id: "automotive",
    name: "Automotive",
    hexColor: "#1FB25A",
    buildCost: 2000,
    buildable: true,
    positions: [27, 28, 29],
  },
  technology: {
    id: "technology",
    name: "Technology",
    hexColor: "#0072BB",
    buildCost: 2000,
    buildable: true,
    positions: [],
  },
  finance: {
    id: "finance",
    name: "Finance",
    hexColor: "#475569",
    buildCost: null,
    buildable: false,
    positions: [5, 15],
  },
  industry: {
    id: "industry",
    name: "Industry",
    hexColor: "#64748B",
    buildCost: null,
    buildable: false,
    positions: [12, 26],
  },
  // Ring 1 — Mid (Xianxia, Mythic Sects & Pantheons)
  immortal_sects: {
    id: "immortal_sects",
    name: "Immortal Sects",
    hexColor: "#0d9488",
    buildCost: 2500,
    buildable: true,
    positions: [32, 34, 35],
  },
  martial_guilds: {
    id: "martial_guilds",
    name: "Martial & Shadow Guilds",
    hexColor: "#7c3aed",
    buildCost: 2500,
    buildable: true,
    positions: [37, 38, 40],
  },
  pantheons: {
    id: "pantheons",
    name: "Primordial Pantheons",
    hexColor: "#d97706",
    buildCost: 3000,
    buildable: true,
    positions: [42, 43, 45],
  },
  arcane_orders: {
    id: "arcane_orders",
    name: "Arcane Orders",
    hexColor: "#2563eb",
    buildCost: 3000,
    buildable: true,
    positions: [47, 48, 49],
  },
  mythic_gates: {
    id: "mythic_gates",
    name: "World Gates",
    hexColor: "#334155",
    buildCost: null,
    buildable: false,
    positions: [36, 46],
  },
  // Ring 2 — Inner Core (Absolute Nebulas & Primordial Thrones)
  primordial_thrones: {
    id: "primordial_thrones",
    name: "Primordial Thrones",
    hexColor: "#dc2626",
    buildCost: 4000,
    buildable: true,
    positions: [52, 54],
  },
  constellation_nebulas: {
    id: "constellation_nebulas",
    name: "Constellation Nebulas",
    hexColor: "#9333ea",
    buildCost: 4500,
    buildable: true,
    positions: [55, 56, 57],
  },
  absolute_sovereigns: {
    id: "absolute_sovereigns",
    name: "Absolute Sovereigns",
    hexColor: "#ca8a04",
    buildCost: 5000,
    buildable: true,
    positions: [59, 61, 62],
  },
};

/** Complete 64-space nested Möbius spiral board. */
export const MOBIUS_SPACES: readonly BoardSpace[] = [
  // ── RING 0: OUTER REALM (0..31, 32 tiles) ───────────────────────────────────
  { position: 0, kind: "go", name: "GO", ring: 0 },
  {
    position: 1, kind: "company", id: "lidl", name: "Lidl", group: "supermarkets",
    price: 600, mortgageValue: 300, buildCost: 500,
    rentTable: [40, 200, 600, 1800, 3200, 4500], ring: 0,
    profile: { founded: 1930, sector: "Supermarkets", headquarters: "Neckarsulm, Germany" },
  },
  { position: 2, kind: "chance", name: "Mystery", ring: 0 },
  {
    position: 3, kind: "company", id: "walmart", name: "Walmart", group: "supermarkets",
    price: 600, mortgageValue: 300, buildCost: 500,
    rentTable: [40, 200, 600, 1800, 3200, 4500], ring: 0,
    profile: { founded: 1962, sector: "Supermarkets", headquarters: "Bentonville, USA" },
  },
  { position: 4, kind: "tax", name: "Income Tax", amount: 1000, ring: 0 },
  {
    position: 5, kind: "company", id: "visa", name: "Visa", group: "finance",
    price: 2000, mortgageValue: 1000, buildCost: null, rentTable: null, ring: 0,
    profile: { founded: 1958, sector: "Financial Services", headquarters: "San Francisco, USA" },
  },
  {
    position: 6, kind: "company", id: "zara", name: "Zara", group: "apparel",
    price: 1000, mortgageValue: 500, buildCost: 500,
    rentTable: [60, 300, 900, 2700, 4000, 5500], ring: 0,
    profile: { founded: 1975, sector: "Apparel", headquarters: "Arteixo, Spain" },
  },
  { position: 7, kind: "chance", name: "Mystery", ring: 0 },
  { position: 8, kind: "jail", name: "Jail", ring: 0 },
  {
    position: 9, kind: "company", id: "adidas", name: "Adidas", group: "apparel",
    price: 1000, mortgageValue: 500, buildCost: 500,
    rentTable: [60, 300, 900, 2700, 4000, 5500], ring: 0,
    profile: { founded: 1949, sector: "Sportswear", headquarters: "Herzogenaurach, Germany" },
  },
  {
    position: 10, kind: "company", id: "nike", name: "Nike", group: "apparel",
    price: 1200, mortgageValue: 600, buildCost: 500,
    rentTable: [80, 400, 1000, 3000, 4500, 6000], ring: 0,
    profile: { founded: 1964, sector: "Sportswear", headquarters: "Beaverton, USA" },
  },
  {
    position: 11, kind: "company", id: "kfc", name: "KFC", group: "cafes",
    price: 1400, mortgageValue: 700, buildCost: 1000,
    rentTable: [100, 500, 1500, 4500, 6250, 7500], ring: 0,
    profile: { founded: 1952, sector: "Restaurants", headquarters: "Louisville, USA" },
  },
  {
    position: 12, kind: "company", id: "dhl", name: "DHL", group: "industry",
    price: 1500, mortgageValue: 750, buildCost: null, rentTable: null, ring: 0,
    profile: { founded: 1969, sector: "Logistics", headquarters: "Bonn, Germany" },
  },
  {
    position: 13, kind: "company", id: "mcdonalds", name: "McDonald's", group: "cafes",
    price: 1400, mortgageValue: 700, buildCost: 1000,
    rentTable: [100, 500, 1500, 4500, 6250, 7500], ring: 0,
    profile: { founded: 1940, sector: "Restaurants", headquarters: "Chicago, USA" },
  },
  {
    position: 14, kind: "company", id: "starbucks", name: "Starbucks", group: "cafes",
    price: 1600, mortgageValue: 800, buildCost: 1000,
    rentTable: [120, 600, 1800, 5000, 7000, 9000], ring: 0,
    profile: { founded: 1971, sector: "Coffeehouses", headquarters: "Seattle, USA" },
  },
  {
    position: 15, kind: "company", id: "mastercard", name: "Mastercard", group: "finance",
    price: 2000, mortgageValue: 1000, buildCost: null, rentTable: null, ring: 0,
    profile: { founded: 1966, sector: "Financial Services", headquarters: "Purchase, USA" },
  },
  { position: 16, kind: "casino", name: "Casino", ring: 0 },
  {
    position: 17, kind: "company", id: "instagram", name: "Instagram", group: "social",
    price: 1800, mortgageValue: 900, buildCost: 1000,
    rentTable: [140, 700, 2000, 5500, 7500, 9500], ring: 0,
    profile: { founded: 2010, sector: "Social Media", headquarters: "Menlo Park, USA" },
  },
  { position: 18, kind: "chance", name: "Mystery", ring: 0 },
  {
    position: 19, kind: "company", id: "x", name: "X", group: "social",
    price: 1800, mortgageValue: 900, buildCost: 1000,
    rentTable: [140, 700, 2000, 5500, 7500, 9500], ring: 0,
    profile: { founded: 2006, sector: "Social Media", headquarters: "Bastrop, USA" },
  },
  {
    position: 20, kind: "company", id: "youtube", name: "YouTube", group: "social",
    price: 2000, mortgageValue: 1000, buildCost: 1000,
    rentTable: [160, 800, 2200, 6000, 8000, 10000], ring: 0,
    profile: { founded: 2005, sector: "Video Platform", headquarters: "San Bruno, USA" },
  },
  {
    position: 21, kind: "company", id: "aliexpress", name: "AliExpress", group: "marketplaces",
    price: 2200, mortgageValue: 1100, buildCost: 1500,
    rentTable: [180, 900, 2500, 7000, 8750, 10500], ring: 0,
    profile: { founded: 2010, sector: "E-Commerce", headquarters: "Hangzhou, China" },
  },
  { position: 22, kind: "chance", name: "Mystery", ring: 0 },
  {
    position: 23, kind: "company", id: "ebay", name: "eBay", group: "marketplaces",
    price: 2200, mortgageValue: 1100, buildCost: 1500,
    rentTable: [180, 900, 2500, 7000, 8750, 10500], ring: 0,
    profile: { founded: 1995, sector: "E-Commerce", headquarters: "San Jose, USA" },
  },
  { position: 24, kind: "go_to_jail", name: "Go to Jail", ring: 0 },
  {
    position: 25, kind: "company", id: "amazon", name: "Amazon", group: "marketplaces",
    price: 2400, mortgageValue: 1200, buildCost: 1500,
    rentTable: [200, 1000, 3000, 7500, 9250, 11000], ring: 0,
    profile: { founded: 1994, sector: "E-Commerce & Cloud", headquarters: "Seattle, USA" },
  },
  {
    position: 26, kind: "company", id: "fedex", name: "FedEx", group: "industry",
    price: 1500, mortgageValue: 750, buildCost: null, rentTable: null, ring: 0,
    profile: { founded: 1971, sector: "Logistics", headquarters: "Memphis, USA" },
  },
  {
    position: 27, kind: "company", id: "bmw", name: "BMW", group: "automotive",
    price: 2600, mortgageValue: 1300, buildCost: 2000,
    rentTable: [220, 1100, 3300, 8000, 9750, 11500], ring: 0,
    profile: { founded: 1916, sector: "Automotive", headquarters: "Munich, Germany" },
  },
  {
    position: 28, kind: "company", id: "toyota", name: "Toyota", group: "automotive",
    price: 2600, mortgageValue: 1300, buildCost: 2000,
    rentTable: [220, 1100, 3300, 8000, 9750, 11500], ring: 0,
    profile: { founded: 1937, sector: "Automotive", headquarters: "Toyota City, Japan" },
  },
  {
    position: 29, kind: "company", id: "tesla", name: "Tesla", group: "automotive",
    price: 3000, mortgageValue: 1500, buildCost: 2000,
    rentTable: [260, 1300, 3900, 9000, 11000, 12750], ring: 0,
    profile: { founded: 2003, sector: "Electric Vehicles", headquarters: "Austin, USA" },
  },
  { position: 30, kind: "chance", name: "Mystery", ring: 0 },
  { position: 31, kind: "warp_gate", name: "Gate to Mythic Ring", ring: 0, targetRing: 1 },

  // ── RING 1: MYTHIC & XIANXIA SECTS (32..51, 20 tiles) ───────────────────────
  {
    position: 32, kind: "company", id: "heavenly_court", name: "Heavenly Court", group: "immortal_sects",
    price: 3200, mortgageValue: 1600, buildCost: 2500,
    rentTable: [340, 1700, 4800, 10800, 13200, 16000], ring: 1,
    profile: { founded: 0, sector: "Immortal Bureaucracy", headquarters: "Thirty-Three Heavens" },
  },
  { position: 33, kind: "chance", name: "Mystery", ring: 1 },
  {
    position: 34, kind: "company", id: "buddhist_sect", name: "Buddhist Sect", group: "immortal_sects",
    price: 3400, mortgageValue: 1700, buildCost: 2500,
    rentTable: [360, 1800, 5200, 11500, 14000, 16800], ring: 1,
    profile: { founded: 0, sector: "Western Pure Land", headquarters: "Mount Sumeru" },
  },
  {
    position: 35, kind: "company", id: "kunlun_palace", name: "Kunlun Palace", group: "immortal_sects",
    price: 3600, mortgageValue: 1800, buildCost: 2500,
    rentTable: [400, 2000, 5600, 12400, 15000, 18000], ring: 1,
    profile: { founded: 0, sector: "Daoist Lineage", headquarters: "Kunlun Peak" },
  },
  {
    position: 36, kind: "company", id: "river_styx", name: "River Styx", group: "mythic_gates",
    price: 3500, mortgageValue: 1750, buildCost: null, rentTable: null, ring: 1,
    profile: { founded: 0, sector: "World Gate Crossing", headquarters: "Underworld Border" },
  },
  {
    position: 37, kind: "company", id: "murim_alliance", name: "Murim Alliance", group: "martial_guilds",
    price: 3800, mortgageValue: 1900, buildCost: 2500,
    rentTable: [420, 2100, 6000, 13200, 16000, 19200], ring: 1,
    profile: { founded: 0, sector: "Orthodox Martial Pact", headquarters: "Central Plains" },
  },
  {
    position: 38, kind: "company", id: "demonic_cult", name: "Demonic Cult", group: "martial_guilds",
    price: 4000, mortgageValue: 2000, buildCost: 2500,
    rentTable: [460, 2300, 6400, 14000, 17000, 20500], ring: 1,
    profile: { founded: 0, sector: "Heavenly Demon Order", headquarters: "Ten Thousand Mountains" },
  },
  { position: 39, kind: "chance", name: "Mystery", ring: 1 },
  {
    position: 40, kind: "company", id: "underworld", name: "Underworld", group: "martial_guilds",
    price: 4200, mortgageValue: 2100, buildCost: 2500,
    rentTable: [500, 2500, 7000, 15200, 18400, 22000], ring: 1,
    profile: { founded: 0, sector: "Sovereign of Dead", headquarters: "Tartarus Abyss" },
  },
  { position: 41, kind: "tax", name: "Tribulation Tax", amount: 2000, ring: 1 },
  {
    position: 42, kind: "company", id: "olympus", name: "Olympus", group: "pantheons",
    price: 4400, mortgageValue: 2200, buildCost: 3000,
    rentTable: [540, 2700, 7400, 16000, 19500, 23500], ring: 1,
    profile: { founded: 0, sector: "Thunder Pantheon", headquarters: "Mount Olympus" },
  },
  {
    position: 43, kind: "company", id: "asgard", name: "Asgard", group: "pantheons",
    price: 4600, mortgageValue: 2300, buildCost: 3000,
    rentTable: [580, 2900, 7800, 16800, 20400, 24500], ring: 1,
    profile: { founded: 0, sector: "Aesir Citadel", headquarters: "Bifrost Summit" },
  },
  { position: 44, kind: "chance", name: "Mystery", ring: 1 },
  {
    position: 45, kind: "company", id: "vedas", name: "Vedas", group: "pantheons",
    price: 4800, mortgageValue: 2400, buildCost: 3000,
    rentTable: [620, 3100, 8400, 18000, 21800, 26000], ring: 1,
    profile: { founded: 0, sector: "Primordial Nebula", headquarters: "Meru Sanctum" },
  },
  {
    position: 46, kind: "company", id: "yggdrasil_root", name: "Yggdrasil Root", group: "mythic_gates",
    price: 3500, mortgageValue: 1750, buildCost: null, rentTable: null, ring: 1,
    profile: { founded: 0, sector: "World Gate Crossing", headquarters: "Nine Realms Axis" },
  },
  {
    position: 47, kind: "company", id: "eden", name: "Eden", group: "arcane_orders",
    price: 5000, mortgageValue: 2500, buildCost: 3000,
    rentTable: [660, 3300, 8800, 19000, 23000, 27500], ring: 1,
    profile: { founded: 0, sector: "Absolute Good Nebula", headquarters: "Radiant Garden" },
  },
  {
    position: 48, kind: "company", id: "chronos_order", name: "Chronos Order", group: "arcane_orders",
    price: 5200, mortgageValue: 2600, buildCost: 3000,
    rentTable: [700, 3500, 9400, 20000, 24200, 29000], ring: 1,
    profile: { founded: 0, sector: "Temporal Syndicate", headquarters: "Outside Time" },
  },
  {
    position: 49, kind: "company", id: "star_stream_bureau", name: "Star Stream Bureau", group: "arcane_orders",
    price: 5500, mortgageValue: 2750, buildCost: 3000,
    rentTable: [750, 3800, 10000, 21500, 26000, 31000], ring: 1,
    profile: { founded: 0, sector: "Scenario Administration", headquarters: "Dokkaebi Spire" },
  },
  { position: 50, kind: "chance", name: "Mystery", ring: 1 },
  { position: 51, kind: "warp_gate", name: "Gate to Inner Core", ring: 1, targetRing: 2 },

  // ── RING 2: INNER CORE — ABSOLUTE NEBULAS (52..63, 12 tiles) ────────────────
  {
    position: 52, kind: "company", id: "chaos_void", name: "Chaos Void", group: "primordial_thrones",
    price: 6000, mortgageValue: 3000, buildCost: 4000,
    rentTable: [900, 4400, 11500, 24500, 29500, 35500], ring: 2,
    profile: { founded: 0, sector: "Primordial Sea", headquarters: "Before Creation" },
  },
  { position: 53, kind: "chance", name: "Mystery", ring: 2 },
  {
    position: 54, kind: "company", id: "pangu_domain", name: "Pangu Domain", group: "primordial_thrones",
    price: 6400, mortgageValue: 3200, buildCost: 4000,
    rentTable: [1000, 4800, 12400, 26500, 32000, 38000], ring: 2,
    profile: { founded: 0, sector: "World-Splitting Axis", headquarters: "Primeval Core" },
  },
  {
    position: 55, kind: "company", id: "kim_dokja_company", name: "Kim Dokja's Co.", group: "constellation_nebulas",
    price: 6800, mortgageValue: 3400, buildCost: 4500,
    rentTable: [1100, 5200, 13400, 28500, 34500, 41000], ring: 2,
    profile: { founded: 0, sector: "Nebula of Readers", headquarters: "Industrial Complex" },
  },
  {
    position: 56, kind: "company", id: "void_sovereign", name: "Void Sovereign", group: "constellation_nebulas",
    price: 7200, mortgageValue: 3600, buildCost: 4500,
    rentTable: [1200, 5600, 14400, 30500, 37000, 44000], ring: 2,
    profile: { founded: 0, sector: "Outer God Covenant", headquarters: "Silent Rift" },
  },
  {
    position: 57, kind: "company", id: "secretive_conclave", name: "Secretive Conclave", group: "constellation_nebulas",
    price: 7600, mortgageValue: 3800, buildCost: 4500,
    rentTable: [1300, 6000, 15500, 32500, 39500, 47000], ring: 2,
    profile: { founded: 0, sector: "Hidden Plotters", headquarters: "Final Wall" },
  },
  { position: 58, kind: "tax", name: "Star Stream Tax", amount: 3500, ring: 2 },
  {
    position: 59, kind: "company", id: "emperors_court", name: "Emperor's Court", group: "absolute_sovereigns",
    price: 8000, mortgageValue: 4000, buildCost: 5000,
    rentTable: [1450, 6600, 16800, 35500, 43000, 51000], ring: 2,
    profile: { founded: 0, sector: "Imperial Primordial", headquarters: "Solar Throne" },
  },
  { position: 60, kind: "chance", name: "Mystery", ring: 2 },
  {
    position: 61, kind: "company", id: "jade_palace", name: "Jade Palace", group: "absolute_sovereigns",
    price: 8500, mortgageValue: 4250, buildCost: 5000,
    rentTable: [1600, 7200, 18200, 38500, 46500, 55000], ring: 2,
    profile: { founded: 0, sector: "Supreme Celestial", headquarters: "Nine Heavens Apex" },
  },
  {
    position: 62, kind: "company", id: "eternal_dao", name: "Eternal Dao", group: "absolute_sovereigns",
    price: 9000, mortgageValue: 4500, buildCost: 5000,
    rentTable: [1800, 8000, 20000, 42000, 51000, 60000], ring: 2,
    profile: { founded: 0, sector: "Origin of All Things", headquarters: "Beyond the Spiral" },
  },
  { position: 63, kind: "warp_gate", name: "Diagonal Escape → GO", ring: 2, targetRing: 0 },
];

export const MOBIUS_COMPANY_SPACES: readonly CompanySpace[] = MOBIUS_SPACES.filter(
  (s): s is CompanySpace => s.kind === "company",
);

export const MOBIUS_MAX_COMPANY_PRICE = Math.max(...MOBIUS_COMPANY_SPACES.map((c) => c.price));

/** Rent table for Mythic Gates (non-buildable Ring 1 hubs: 1 owned = $1,000, both = $3,000). */
export const MYTHIC_GATE_RENT_BY_COUNT: readonly [0, 1000, 3000] = [0, 1000, 3000];

/** Maximum telemetry entries retained per active match in memory/DO storage. */
export const MAX_MOBIUS_TELEMETRY = 2500;

export interface MobiusTelemetrySummary {
  matchId: string;
  totalEvents: number;
  rounds: number;
  durationMs: number;
  avgTurnMs: number;
  medianTurnMs: number;
  avgRollByEra: { era1: number | null; era2: number | null; era3: number | null };
  ringUnlockRounds: { mid: number | null; inner: number | null };
  eraSwitchRounds: { era2: number | null; era3: number | null };
  diagonalEscapes: number;
  rentTotalsByRing: { outer: number; mid: number; inner: number };
  rentCountByRing: { outer: number; mid: number; inner: number };
  bankruptcies: Array<{ round: number; ring: number | null; playerId: string | undefined; elapsedMs: number }>;
  avgAuctionOpeningRatio: number | null;
  avgAuctionFloorRatio: number | null;
  eventsByType: Record<string, number>;
}

/** Summarizes raw `MobiusTelemetryEvent[]` for /dev inspection and balance tuning. */
export function summarizeMobiusTelemetry(
  matchId: string,
  events: readonly MobiusTelemetryEvent[],
): MobiusTelemetrySummary {
  const turnDurations: number[] = [];
  const rollsByEra: Record<1 | 2 | 3, number[]> = { 1: [], 2: [], 3: [] };
  const rentTotals = { outer: 0, mid: 0, inner: 0 };
  const rentCounts = { outer: 0, mid: 0, inner: 0 };
  const bankruptcies: MobiusTelemetrySummary["bankruptcies"] = [];
  const openingRatios: number[] = [];
  const floorRatios: number[] = [];
  const eventsByType: Record<string, number> = {};
  let maxRound = 0;
  let maxElapsed = 0;
  let midUnlockRound: number | null = null;
  let innerUnlockRound: number | null = null;
  let era2Round: number | null = null;
  let era3Round: number | null = null;
  let diagonalEscapes = 0;

  for (const e of events) {
    eventsByType[e.type] = (eventsByType[e.type] ?? 0) + 1;
    if (e.round > maxRound) maxRound = e.round;
    if (e.elapsedMs > maxElapsed) maxElapsed = e.elapsedMs;
    if (typeof e.turnDurationMs === "number" && e.turnDurationMs > 0 && e.turnDurationMs < 600_000) {
      turnDurations.push(e.turnDurationMs);
    }
    if (e.type === "dice_rolled" && typeof e.diceTotal === "number") {
      rollsByEra[e.diceEra].push(e.diceTotal);
    }
    if (e.type === "ring_unlocked") {
      if (e.unlockedRings === 2 && midUnlockRound === null) midUnlockRound = e.round;
      if (e.unlockedRings === 3 && innerUnlockRound === null) innerUnlockRound = e.round;
    }
    if (e.type === "dice_era_changed") {
      if (e.diceEra === 2 && era2Round === null) era2Round = e.round;
      if (e.diceEra === 3 && era3Round === null) era3Round = e.round;
    }
    if (e.type === "diagonal_escape") diagonalEscapes += 1;
    if (e.type === "rent_paid" && typeof e.amount === "number") {
      if (e.ring === 2) {
        rentTotals.inner += e.amount;
        rentCounts.inner += 1;
      } else if (e.ring === 1) {
        rentTotals.mid += e.amount;
        rentCounts.mid += 1;
      } else {
        rentTotals.outer += e.amount;
        rentCounts.outer += 1;
      }
    }
    if (e.type === "player_bankrupt") {
      bankruptcies.push({
        round: e.round,
        ring: e.ring ?? null,
        playerId: e.playerId,
        elapsedMs: e.elapsedMs,
      });
    }
    if (typeof e.auctionRatio === "number") openingRatios.push(e.auctionRatio);
    if (typeof e.auctionFloorRatio === "number") floorRatios.push(e.auctionFloorRatio);
  }

  const avg = (nums: number[]): number | null =>
    nums.length === 0 ? null : Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));

  turnDurations.sort((a, b) => a - b);
  const medianTurnMs =
    turnDurations.length === 0 ? 0 : turnDurations[Math.floor(turnDurations.length / 2)]!;

  return {
    matchId,
    totalEvents: events.length,
    rounds: maxRound,
    durationMs: maxElapsed,
    avgTurnMs: Math.round(avg(turnDurations) ?? 0),
    medianTurnMs: Math.round(medianTurnMs),
    avgRollByEra: {
      era1: avg(rollsByEra[1]),
      era2: avg(rollsByEra[2]),
      era3: avg(rollsByEra[3]),
    },
    ringUnlockRounds: { mid: midUnlockRound, inner: innerUnlockRound },
    eraSwitchRounds: { era2: era2Round, era3: era3Round },
    diagonalEscapes,
    rentTotalsByRing: rentTotals,
    rentCountByRing: rentCounts,
    bankruptcies,
    avgAuctionOpeningRatio: avg(openingRatios),
    avgAuctionFloorRatio: avg(floorRatios),
    eventsByType,
  };
}
