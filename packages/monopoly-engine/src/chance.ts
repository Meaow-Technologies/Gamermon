import { shuffle, type Rng } from "./rng.js";
import type { ChanceCardDef, ChanceCardId, GameState } from "./types.js";

/**
 * Complete Gamermon Mystery / Chance deck (23 standard cards + 1 Showdown card).
 * Duplicates `Birthday` and `Investment Matures` were trimmed and 5 interactive
 * Mystery cards were added (all drawn cards are publicly revealed to everyone).
 */
export const CHANCE_CARDS: Record<ChanceCardId, ChanceCardDef> = {
  advance_to_go: {
    id: "advance_to_go",
    title: "Advance to GO",
    description: "Move straight to GO. Collect $2,000 salary plus $1,000 landing bonus ($3,000 if salary is active).",
  },
  go_to_jail: {
    id: "go_to_jail",
    title: "Go to Jail",
    description: "Go directly to Jail. Do not pass GO, do not collect salary.",
  },
  income_tax: {
    id: "income_tax",
    title: "Income Tax",
    description: "Pay the bank $1,000.",
  },
  bank_dividend: {
    id: "bank_dividend",
    title: "Bank Dividend",
    description: "Collect $1,500 from the bank.",
  },
  pay_each_player: {
    id: "pay_each_player",
    title: "Pay Each Player",
    description: "Pay $500 to every active opponent.",
  },
  collect_from_each: {
    id: "collect_from_each",
    title: "Collect From Each",
    description: "Collect $500 from every active opponent.",
  },
  nearest_finance: {
    id: "nearest_finance",
    title: "Nearest Finance",
    description: "Advance to the next Finance company (Visa, Mastercard, PayPal, or Revolut). Pay normal rent if owned.",
  },
  nearest_industry: {
    id: "nearest_industry",
    title: "Nearest Industry",
    description: "Advance to the next Industry company (DHL or FedEx). Pay normal dice-multiple rent if owned.",
  },
  go_back_3: {
    id: "go_back_3",
    title: "Go Back 3",
    description: "Move back 3 spaces and resolve the destination square.",
  },
  building_repairs: {
    id: "building_repairs",
    title: "Building Repairs",
    description: "Pay $250 per branch and $1,000 per Corporation.",
  },
  get_out_of_jail_free: {
    id: "get_out_of_jail_free",
    title: "Get Out of Jail Free",
    description: "Keep this card until used to leave Jail for free. Cannot be sold or traded.",
  },
  advance_to_tesla: {
    id: "advance_to_tesla",
    title: "Advance to Tesla",
    description: "Advance to Tesla (#31). Collect salary if you pass GO.",
  },
  bank_bonus: {
    id: "bank_bonus",
    title: "Bank Bonus",
    description: "Collect $2,000 from the bank.",
  },
  casino_trip: {
    id: "casino_trip",
    title: "Casino Trip",
    description: "Advance to the Casino (#20). Collect salary if you pass GO.",
  },
  advance_to_amazon: {
    id: "advance_to_amazon",
    title: "Advance to Amazon",
    description: "Advance to Amazon (#26). Collect salary if you pass GO.",
  },
  bank_error: {
    id: "bank_error",
    title: "Bank Error",
    description: "Collect $1,000 from the bank.",
  },
  street_repairs: {
    id: "street_repairs",
    title: "Street Repairs",
    description: "Pay $400 per branch and $1,150 per Corporation.",
  },
  advance_to_mcdonalds: {
    id: "advance_to_mcdonalds",
    title: "Advance to McDonald's",
    description: "Advance to McDonald's (#11). Collect salary if you pass GO.",
  },
  shared_cash_gift: {
    id: "shared_cash_gift",
    title: "Shared Cash Gift",
    description: "Collect $2,000 from the bank and choose another active player to receive $2,000 with you.",
  },
  self_level_up: {
    id: "self_level_up",
    title: "Property Upgrade (Self)",
    description: "Choose one of your unmortgaged buildable properties to upgrade +1 level for free (bypasses sector cap, max Corporation).",
  },
  opponent_level_up: {
    id: "opponent_level_up",
    title: "Property Upgrade (Other)",
    description: "Choose another player's unmortgaged buildable property to upgrade +1 level for free (bypasses sector cap, max Corporation).",
  },
  self_demolition: {
    id: "self_demolition",
    title: "Property Demolition (Self)",
    description: "Choose one of your built properties to demolish -1 level with no refund.",
  },
  opponent_demolition: {
    id: "opponent_demolition",
    title: "Property Demolition (Other)",
    description: "Choose another player's built property to demolish -1 level with no refund.",
  },
  surprise_auction: {
    id: "surprise_auction",
    title: "Surprise Auction",
    description:
      "A random unowned company goes to a secret sealed-bid auction! Everyone submits one hidden bid — highest wins.",
  },
  field_destruction: {
    id: "field_destruction",
    title: "Field Destruction",
    description:
      "Every owned company within 3 squares of you (both directions) loses 1 building; if it has no buildings, it becomes mortgaged.",
    showdownOnly: true,
  },
  dimensional_ascent: {
    id: "dimensional_ascent",
    title: "Dimensional Ascent",
    description:
      "Warp straight across a hidden rift to the nearest unowned company on the next ring inward! (The only shortcut across rings.)",
    mobiusOnly: true,
  },
  cast_out_rim: {
    id: "cast_out_rim",
    title: "Cast Out to the Rim",
    description:
      "Choose yourself or an active rival to banish back to Outer Ring GO (no Diagonal Escape bonus).",
    mobiusOnly: true,
  },
  nebula_swap: {
    id: "nebula_swap",
    title: "Nebula Swap",
    description:
      "Swap board positions — even across different rings — with any chosen active rival.",
    mobiusOnly: true,
  },
  scenario_breach: {
    id: "scenario_breach",
    title: "Scenario Breach",
    description:
      "Force a secret sealed-bid Surprise Auction for a random unowned Mythic Ring or Inner Core organization!",
    mobiusOnly: true,
  },
  dokkaebi_tribute: {
    id: "dokkaebi_tribute",
    title: "Dokkaebi Tribute",
    description:
      "The Bureau collects $400 per Mythic/Inner Core company you hold — or grants $1,500 subsidy if you hold none!",
    mobiusOnly: true,
  },
  cataclysm: {
    id: "cataclysm",
    title: "Cataclysm",
    description:
      "Choose a built company on your current ring to demolish 1 level with no refund.",
    mobiusOnly: true,
  },
  potlatch_pact: {
    id: "potlatch_pact",
    title: "Potlatch Pact",
    description:
      "Gift $1,500 split between the two poorest rivals in exchange for 2 rounds of total rent immunity!",
    mobiusOnly: true,
  },
};

export const STANDARD_CHANCE_IDS: readonly ChanceCardId[] = Object.values(CHANCE_CARDS)
  .filter((c) => !c.showdownOnly && !c.mobiusOnly)
  .map((c) => c.id);

export const MOBIUS_CHANCE_IDS: readonly ChanceCardId[] = Object.values(CHANCE_CARDS)
  .filter((c) => c.mobiusOnly)
  .map((c) => c.id);

/** Creates a shuffled Mystery/Chance deck (24 standard, 25 Showdown, 31 Möbius). */
export function createChanceDeck(
  includeFieldDestruction: boolean,
  rng: Rng,
  includeMobiusCards = false,
): ChanceCardId[] {
  const cards: ChanceCardId[] = [...STANDARD_CHANCE_IDS];
  if (includeFieldDestruction) cards.push("field_destruction");
  if (includeMobiusCards) cards.push(...MOBIUS_CHANCE_IDS);
  return shuffle(cards, rng);
}

/**
 * Draws the top card from the deck.
 * Reshuffles the discard pile automatically when the draw pile runs empty.
 * Note: Get Out of Jail Free is NOT added to discard when drawn; it returns only when played.
 */
export function drawChanceCard(state: GameState, rng: Rng): ChanceCardId {
  if (state.chanceDeck.length === 0) {
    if (state.chanceDiscard.length === 0) {
      state.chanceDeck = createChanceDeck(
        state.rules.fieldDestructionCard,
        rng,
        Boolean(state.rules.mobiusMysteryCards),
      );
    } else {
      state.chanceDeck = shuffle(state.chanceDiscard, rng);
      state.chanceDiscard = [];
    }
  }
  const card = state.chanceDeck.pop();
  if (!card) {
    throw new Error("Chance deck is unexpectedly empty");
  }
  if (card !== "get_out_of_jail_free") {
    state.chanceDiscard.push(card);
  }
  return card;
}

/** Returns a Get Out of Jail Free card back to the discard pile when used or owner is eliminated. */
export function returnJailCardToDiscard(state: GameState, count = 1): void {
  for (let i = 0; i < count; i++) {
    state.chanceDiscard.push("get_out_of_jail_free");
  }
}
