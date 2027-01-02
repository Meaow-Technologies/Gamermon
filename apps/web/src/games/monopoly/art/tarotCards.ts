export type TarotEffectKind =
  | "gold"
  | "drain"
  | "portal"
  | "jail"
  | "upgrade"
  | "demolish"
  | "gift"
  | "auction"
  | "key"
  | "quake";

export interface TarotMeta {
  numeral: string;
  arcana: string;
  effect: TarotEffectKind;
  accent: string;
  glow: string;
  tagline: string;
}

const DEFAULT_TAROT: TarotMeta = {
  numeral: "0",
  arcana: "THE MYSTERY",
  effect: "portal",
  accent: "#d4af37",
  glow: "rgba(212, 175, 55, 0.45)",
  tagline: "Fate shifts the board",
};

export const TAROT_BY_CARD_ID: Record<string, TarotMeta> = {
  advance_to_go: {
    numeral: "I",
    arcana: "THE CHARIOT",
    effect: "gold",
    accent: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.5)",
    tagline: "Forward to the origin",
  },
  go_to_jail: {
    numeral: "XII",
    arcana: "THE HANGED MAN",
    effect: "jail",
    accent: "#ef4444",
    glow: "rgba(239, 68, 68, 0.5)",
    tagline: "Chains bind your stride",
  },
  income_tax: {
    numeral: "XV",
    arcana: "THE DEVIL",
    effect: "drain",
    accent: "#f43f5e",
    glow: "rgba(244, 63, 94, 0.5)",
    tagline: "The vault demands tribute",
  },
  bank_dividend: {
    numeral: "XIX",
    arcana: "THE SUN",
    effect: "gold",
    accent: "#facc15",
    glow: "rgba(250, 204, 21, 0.5)",
    tagline: "Fortune smiles in gold",
  },
  pay_each_player: {
    numeral: "V",
    arcana: "THE HIEROPHANT",
    effect: "drain",
    accent: "#fb7185",
    glow: "rgba(251, 113, 133, 0.45)",
    tagline: "Wealth flows outward",
  },
  collect_from_each: {
    numeral: "IV",
    arcana: "THE EMPEROR",
    effect: "gold",
    accent: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.5)",
    tagline: "All tables pay homage",
  },
  nearest_finance: {
    numeral: "VIII",
    arcana: "JUSTICE",
    effect: "portal",
    accent: "#94a3b8",
    glow: "rgba(148, 163, 184, 0.5)",
    tagline: "Drawn to the ledgers",
  },
  nearest_industry: {
    numeral: "X",
    arcana: "WHEEL OF FORTUNE",
    effect: "portal",
    accent: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.5)",
    tagline: "The gears carry you onward",
  },
  go_back_3: {
    numeral: "IX",
    arcana: "THE HERMIT",
    effect: "portal",
    accent: "#a78bfa",
    glow: "rgba(167, 139, 250, 0.5)",
    tagline: "Retrace three footsteps",
  },
  building_repairs: {
    numeral: "XVI",
    arcana: "THE TOWER",
    effect: "demolish",
    accent: "#f97316",
    glow: "rgba(249, 115, 22, 0.5)",
    tagline: "Foundations crack & fall",
  },
  get_out_of_jail_free: {
    numeral: "XVII",
    arcana: "THE STAR",
    effect: "key",
    accent: "#fde047",
    glow: "rgba(253, 224, 71, 0.5)",
    tagline: "A key forged in starlight",
  },
  advance_to_tesla: {
    numeral: "VII",
    arcana: "THE FLASH",
    effect: "portal",
    accent: "#34d399",
    glow: "rgba(52, 211, 153, 0.5)",
    tagline: "Arcing toward Tesla",
  },
  bank_bonus: {
    numeral: "III",
    arcana: "THE EMPRESS",
    effect: "gold",
    accent: "#fcd34d",
    glow: "rgba(252, 211, 77, 0.5)",
    tagline: "Abundance pours forth",
  },
  casino_trip: {
    numeral: "0",
    arcana: "THE FOOL",
    effect: "portal",
    accent: "#c084fc",
    glow: "rgba(192, 132, 252, 0.5)",
    tagline: "A leap toward the jackpot",
  },
  advance_to_amazon: {
    numeral: "II",
    arcana: "THE HIGH PRIESTESS",
    effect: "portal",
    accent: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.45)",
    tagline: "Summoned to Amazon",
  },
  bank_error: {
    numeral: "XIV",
    arcana: "TEMPERANCE",
    effect: "gold",
    accent: "#fde68a",
    glow: "rgba(253, 230, 138, 0.45)",
    tagline: "Balance tips in your favor",
  },
  street_repairs: {
    numeral: "XVIII",
    arcana: "THE MOON",
    effect: "demolish",
    accent: "#fb923c",
    glow: "rgba(251, 146, 60, 0.5)",
    tagline: "Shadow taxes every tower",
  },
  advance_to_mcdonalds: {
    numeral: "XI",
    arcana: "STRENGTH",
    effect: "portal",
    accent: "#f472b6",
    glow: "rgba(244, 114, 182, 0.5)",
    tagline: "Marching to McDonald's",
  },
  shared_cash_gift: {
    numeral: "VI",
    arcana: "THE LOVERS",
    effect: "gift",
    accent: "#4ade80",
    glow: "rgba(74, 222, 128, 0.5)",
    tagline: "A pact of shared fortune",
  },
  self_level_up: {
    numeral: "XXI",
    arcana: "THE WORLD",
    effect: "upgrade",
    accent: "#22c55e",
    glow: "rgba(34, 197, 94, 0.55)",
    tagline: "Your monument ascends",
  },
  opponent_level_up: {
    numeral: "XX",
    arcana: "JUDGEMENT",
    effect: "upgrade",
    accent: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.5)",
    tagline: "Another's tower rises",
  },
  self_demolition: {
    numeral: "XIII",
    arcana: "DEATH",
    effect: "demolish",
    accent: "#ef4444",
    glow: "rgba(239, 68, 68, 0.55)",
    tagline: "One pillar falls to dust",
  },
  opponent_demolition: {
    numeral: "XXII",
    arcana: "THE REAPER",
    effect: "demolish",
    accent: "#dc2626",
    glow: "rgba(220, 38, 38, 0.55)",
    tagline: "Strike a rival's crown",
  },
  surprise_auction: {
    numeral: "XXIII",
    arcana: "THE MASK",
    effect: "auction",
    accent: "#c084fc",
    glow: "rgba(192, 132, 252, 0.58)",
    tagline: "Sealed bids under midnight",
  },
  field_destruction: {
    numeral: "XXIV",
    arcana: "THE ECLIPSE",
    effect: "quake",
    accent: "#f87171",
    glow: "rgba(248, 113, 113, 0.6)",
    tagline: "Shockwaves tear the sector",
  },
  // ── Möbius Citadel Exclusive Tarot Cards ─────────────────────────────────
  dimensional_ascent: {
    numeral: "XXV",
    arcana: "THE STAIRWAY",
    effect: "portal",
    accent: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.6)",
    tagline: "Tear a seam inward toward the Core",
  },
  cast_out_rim: {
    numeral: "XXVI",
    arcana: "THE EXILE",
    effect: "jail",
    accent: "#fb7185",
    glow: "rgba(251, 113, 133, 0.6)",
    tagline: "Banish a rival to the Outer Rim",
  },
  nebula_swap: {
    numeral: "XXVII",
    arcana: "THE MIRROR",
    effect: "portal",
    accent: "#a78bfa",
    glow: "rgba(167, 139, 250, 0.6)",
    tagline: "Two souls trade places across rings",
  },
  scenario_breach: {
    numeral: "XXVIII",
    arcana: "THE BREACH",
    effect: "auction",
    accent: "#2dd4bf",
    glow: "rgba(45, 212, 191, 0.6)",
    tagline: "A sealed Inner Core lot breaks open",
  },
  dokkaebi_tribute: {
    numeral: "XXIX",
    arcana: "THE LEDGER",
    effect: "drain",
    accent: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.58)",
    tagline: "The Star Stream collects its toll",
  },
  cataclysm: {
    numeral: "XXX",
    arcana: "THE CATACLYSM",
    effect: "quake",
    accent: "#ef4444",
    glow: "rgba(239, 68, 68, 0.65)",
    tagline: "A ring trembles; one tower falls",
  },
  potlatch_pact: {
    numeral: "XXXI",
    arcana: "THE COVENANT",
    effect: "gift",
    accent: "#34d399",
    glow: "rgba(52, 211, 153, 0.6)",
    tagline: "Offer wealth; walk untouched for 2 turns",
  },
};

export function getTarotMeta(cardId: string): TarotMeta {
  return TAROT_BY_CARD_ID[cardId] ?? DEFAULT_TAROT;
}
