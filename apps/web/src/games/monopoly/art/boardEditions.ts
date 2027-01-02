/**
 * Classic 40-tile board edition definitions (`modern`, `vintage`, `mythology`, `xianxia`).
 *
 * Engine mechanics, tile positions (0..39), prices, rents, and color groups stay 100%
 * identical across all 4 editions — only visual palette, company display names, sector
 * titles, and logo assets adapt seamlessly.
 */
import type { BoardEdition } from "@gamermon/shared";
import type { BoardSpace, ClassicPropertyGroupId, PropertyGroupId } from "@gamermon/monopoly-engine";

export interface BoardEditionMeta {
  id: BoardEdition;
  label: string;
  shortLabel: string;
  hint: string;
}

export const BOARD_EDITION_OPTIONS: readonly BoardEditionMeta[] = [
  { id: "modern", label: "Modern", shortLabel: "Modern", hint: "Real companies · sleek editorial" },
  { id: "vintage", label: "Vintage (90s)", shortLabel: "Vintage", hint: "Real companies · vibrant retro" },
  { id: "mythology", label: "Mythology", shortLabel: "Mythology", hint: "Olympus, Asgard, Styx & ancient lore" },
  { id: "xianxia", label: "Xianxia", shortLabel: "Xianxia", hint: "Heavenly Court, sects & Eternal Dao" },
];

export interface ThemedCompanySkin {
  name: string;
  /** Path relative to `/logos/` without leading slash (e.g. `olympus.webp`, `myth/delphi.svg`). */
  logoFile: string;
  sector: string;
  headquarters: string;
  /** True when the logo artwork already includes a clear readable wordmark. */
  selfTitled?: boolean;
}

export const MYTHOLOGY_GROUPS: Partial<Record<PropertyGroupId, string>> = {
  supermarkets: "Ancient Sanctums",
  apparel: "Mythic Hosts",
  cafes: "Feast Halls",
  social: "Cosmic Realms",
  airlines: "Great Pantheons",
  marketplaces: "Hidden Orders",
  automotive: "High Thrones",
  technology: "Apex Domains",
  finance: "Sacred Crossings",
  industry: "World Pillars",
};

export const XIANXIA_GROUPS: Partial<Record<PropertyGroupId, string>> = {
  supermarkets: "Outer Valleys",
  apparel: "Sword Sects",
  cafes: "Alchemy Halls",
  social: "Murim Powers",
  airlines: "Immortal Sects",
  marketplaces: "Divine Sanctums",
  automotive: "Sovereign Courts",
  technology: "Primordial Apex",
  finance: "Spirit Passages",
  industry: "Forges & Arrays",
};

export const MYTHOLOGY_TILES: Record<number, ThemedCompanySkin> = {
  1: { name: "Oracle of Delphi", logoFile: "myth/delphi.webp", sector: "Prophecy", headquarters: "Mount Parnassus", selfTitled: true },
  3: { name: "Troy", logoFile: "myth/troy.webp", sector: "Citadel", headquarters: "Anatolia", selfTitled: true },
  5: { name: "River Styx", logoFile: "river_styx.webp", sector: "Sacred Crossing", headquarters: "Underworld", selfTitled: true },
  6: { name: "Valkyries", logoFile: "myth/valkyries.webp", sector: "Host", headquarters: "Valhalla" },
  8: { name: "Griffin Peak", logoFile: "myth/griffin.webp", sector: "Beasts", headquarters: "Hyperborea" },
  9: { name: "Phoenix Nest", logoFile: "myth/phoenix.webp", sector: "Rebirth", headquarters: "Heliopolis" },
  11: { name: "Ambrosia Hall", logoFile: "myth/ambrosia.webp", sector: "Nectar", headquarters: "Olympus" },
  12: { name: "Yggdrasil Root", logoFile: "yggdrasil_root.webp", sector: "World Tree", headquarters: "Nine Realms" },
  13: { name: "Mead Hall", logoFile: "myth/mead_hall.webp", sector: "Feast", headquarters: "Asgard" },
  14: { name: "Avalon", logoFile: "myth/avalon.webp", sector: "Isle of Mist", headquarters: "Britannia", selfTitled: true },
  15: { name: "Bifröst", logoFile: "myth/bifrost.webp", sector: "Rainbow Bridge", headquarters: "Midgard", selfTitled: true },
  16: { name: "Star Stream", logoFile: "star_stream_bureau.webp", sector: "Broadcast", headquarters: "Constellations", selfTitled: true },
  18: { name: "Chronos Order", logoFile: "chronos_order.webp", sector: "Timekeepers", headquarters: "Aeon", selfTitled: true },
  19: { name: "Atlantis", logoFile: "myth/atlantis.webp", sector: "Sunken Realm", headquarters: "Pillars of Heracles", selfTitled: true },
  21: { name: "Vedas", logoFile: "vedas.webp", sector: "Pantheon", headquarters: "Svarga", selfTitled: true },
  23: { name: "Duat", logoFile: "myth/duat.webp", sector: "Afterlife", headquarters: "Nile Realm", selfTitled: true },
  24: { name: "Takamagahara", logoFile: "myth/takamagahara.webp", sector: "High Plain", headquarters: "Yamato" },
  25: { name: "River Lethe", logoFile: "myth/lethe.webp", sector: "Sacred Crossing", headquarters: "Elysium", selfTitled: true },
  26: { name: "Secretive Conclave", logoFile: "secretive_conclave.webp", sector: "Order", headquarters: "Unseen Spire" },
  27: { name: "Kim Dokja's Co.", logoFile: "kim_dokja_company.webp", sector: "Nebula", headquarters: "Star Stream", selfTitled: true },
  28: { name: "Hephaestus Forge", logoFile: "myth/hephaestus_forge.webp", sector: "World Forge", headquarters: "Lemnos" },
  29: { name: "Void Sovereign", logoFile: "void_sovereign.webp", sector: "Abyss", headquarters: "Outer Eclipse", selfTitled: true },
  31: { name: "Underworld", logoFile: "underworld.webp", sector: "Dominion", headquarters: "Hades" },
  32: { name: "Asgard", logoFile: "asgard.webp", sector: "Pantheon", headquarters: "Golden Hall" },
  34: { name: "Eden", logoFile: "eden.webp", sector: "Sanctuary", headquarters: "First Garden", selfTitled: true },
  35: { name: "Mount Meru", logoFile: "myth/mount_meru.webp", sector: "Axis Mundi", headquarters: "Center of Worlds", selfTitled: true },
  37: { name: "Olympus", logoFile: "olympus.webp", sector: "Supreme Court", headquarters: "Mount Olympus", selfTitled: true },
  39: { name: "Chaos Void", logoFile: "chaos_void.webp", sector: "Primordial Abyss", headquarters: "Before Dawn" },
};

export const XIANXIA_TILES: Record<number, ThemedCompanySkin> = {
  1: { name: "Bamboo Valley", logoFile: "xianxia/bamboo_valley.webp", sector: "Outer Sect", headquarters: "Misty Ravine" },
  3: { name: "Cloud Pavilion", logoFile: "xianxia/cloud_pavilion.webp", sector: "Trading Post", headquarters: "White Clouds" },
  5: { name: "Spirit Market", logoFile: "xianxia/spirit_market.webp", sector: "Spirit Stones", headquarters: "Central Plains" },
  6: { name: "Mount Hua", logoFile: "xianxia/mount_hua.webp", sector: "Sword Sect", headquarters: "Shaanxi Peaks" },
  8: { name: "Wudang Sect", logoFile: "xianxia/wudang_sect.svg", sector: "Taiji Sect", headquarters: "Hubei Ridge" },
  9: { name: "Qingcheng", logoFile: "xianxia/qingcheng.webp", sector: "Daoist Sect", headquarters: "Sichuan Mist", selfTitled: true },
  11: { name: "Alchemy Hall", logoFile: "xianxia/alchemy_hall.svg", sector: "Pill Furnace", headquarters: "Elixir Peak" },
  12: { name: "Sword Forge", logoFile: "xianxia/sword_forge.svg", sector: "Artifact Smith", headquarters: "Ember Valley" },
  13: { name: "Hundred Herbs", logoFile: "xianxia/hundred_herbs.svg", sector: "Medicine", headquarters: "Gourd Valley" },
  14: { name: "Peach Garden", logoFile: "xianxia/peach_garden.svg", sector: "Immortality", headquarters: "Jade Pool" },
  15: { name: "Sky Ferry", logoFile: "xianxia/sky_ferry.webp", sector: "Cloud Ship", headquarters: "Floating Pier", selfTitled: true },
  16: { name: "Murim Alliance", logoFile: "murim_alliance.webp", sector: "Orthodox League", headquarters: "Central Plains" },
  18: { name: "Demonic Cult", logoFile: "demonic_cult.webp", sector: "Heavenly Demon", headquarters: "Hundred Thousand Mts" },
  19: { name: "Shaolin Temple", logoFile: "xianxia/shaolin_temple.svg", sector: "Zen Monastery", headquarters: "Mount Song", selfTitled: true },
  21: { name: "Buddhist Sect", logoFile: "buddhist_sect.webp", sector: "Lingshan", headquarters: "Western Paradise" },
  23: { name: "Kunlun Palace", logoFile: "kunlun_palace.webp", sector: "Sacred Peak", headquarters: "Mount Kunlun", selfTitled: true },
  24: { name: "Penglai Isle", logoFile: "xianxia/penglai_isle.svg", sector: "Immortal Sea", headquarters: "Eastern Ocean", selfTitled: true },
  25: { name: "Dragon Gate", logoFile: "xianxia/dragon_gate.webp", sector: "Tribulation Pass", headquarters: "Yellow River" },
  26: { name: "Thunder Temple", logoFile: "xianxia/thunder_temple.svg", sector: "Tribulation", headquarters: "Nine Heavens" },
  27: { name: "Vermilion Hall", logoFile: "xianxia/vermilion_hall.svg", sector: "Four Symbols", headquarters: "Southern Flame" },
  28: { name: "Array Tower", logoFile: "xianxia/array_tower.svg", sector: "Formations", headquarters: "Bagua Citadel" },
  29: { name: "Azure Dragon", logoFile: "xianxia/azure_dragon.svg", sector: "Four Symbols", headquarters: "Eastern Sea" },
  31: { name: "Jade Palace", logoFile: "jade_palace.webp", sector: "Celestial Seat", headquarters: "Yaochi", selfTitled: true },
  32: { name: "Heavenly Court", logoFile: "heavenly_court.webp", sector: "Imperial Ministry", headquarters: "Thirty-Three Heavens", selfTitled: true },
  34: { name: "Emperor's Court", logoFile: "emperors_court.webp", sector: "Son of Heaven", headquarters: "Ziwei Palace", selfTitled: true },
  35: { name: "Star Bridge", logoFile: "xianxia/star_bridge.webp", sector: "Astral Crossing", headquarters: "Milky River", selfTitled: true },
  37: { name: "Pangu Domain", logoFile: "pangu_domain.webp", sector: "Creation Origin", headquarters: "Chaos Axis" },
  39: { name: "Eternal Dao", logoFile: "eternal_dao.webp", sector: "Absolute Origin", headquarters: "Beyond Form" },
};

export function getEditionMeta(edition: BoardEdition | undefined): BoardEditionMeta {
  return BOARD_EDITION_OPTIONS.find((e) => e.id === edition) ?? BOARD_EDITION_OPTIONS[0]!;
}

export function getThemedSkin(position: number, edition: BoardEdition | undefined): ThemedCompanySkin | null {
  if (edition === "mythology") return MYTHOLOGY_TILES[position] ?? null;
  if (edition === "xianxia") return XIANXIA_TILES[position] ?? null;
  return null;
}

export function resolveThemedGroupName(
  group: PropertyGroupId,
  fallback: string,
  edition: BoardEdition | undefined,
): string {
  if (edition === "mythology") return MYTHOLOGY_GROUPS[group] ?? fallback;
  if (edition === "xianxia") return XIANXIA_GROUPS[group] ?? fallback;
  return fallback;
}

/** Returns a display-safe copy of a Classic BoardSpace with Mythology/Xianxia skins applied. */
export function resolveThemedSpace(space: BoardSpace, edition: BoardEdition | undefined): BoardSpace {
  if (space.kind !== "company") return space;
  const skin = getThemedSkin(space.position, edition);
  if (!skin) return space;
  return {
    ...space,
    name: skin.name,
    profile: {
      founded: 0,
      sector: skin.sector,
      headquarters: skin.headquarters,
    },
  };
}

/** Helper to keep TypeScript aware of unused ClassicPropertyGroupId imports. */
export type _ClassicGroup = ClassicPropertyGroupId;
