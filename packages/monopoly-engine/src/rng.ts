/**
 * Injectable random number generator interface for deterministic tests and simulations.
 */
export interface Rng {
  /** Returns a floating-point number in [0, 1). */
  next(): number;
}

/** Default Math.random-backed RNG (prefer `createCryptoRng` in production servers). */
export const defaultRng: Rng = {
  next: () => Math.random(),
};

/**
 * Cryptographically fair Web Crypto RNG (`crypto.getRandomValues`).
 * Works natively in Cloudflare Workers, Bun, and modern browsers.
 */
export function createCryptoRng(): Rng {
  const buf = new Uint32Array(1);
  return {
    next(): number {
      crypto.getRandomValues(buf);
      return buf[0]! / 4294967296;
    },
  };
}

/**
 * Deterministic Mulberry32 PRNG for reproducible tests and headless simulations.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** Returns an integer in [min, max] inclusive. */
export function randomInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng.next() * (max - min + 1));
}

/** Returns a shuffled copy of an array using Fisher-Yates. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

/** Number of remaining combinations at which the Hybrid Fate Dice bag reshuffles early. */
export const DICE_BAG_RESHUFFLE_AT = 12;

/** Probability of drawing from the fair 36-combo bag (remainder = pure random 2d6). */
export const DICE_BAG_DRAW_PROBABILITY = 0.75;

/** Creates a shuffled bag containing all 36 (die1, die2) pairs. */
export function createDiceBag(rng: Rng): Array<[number, number]> {
  const combos: Array<[number, number]> = [];
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      combos.push([d1, d2]);
    }
  }
  return shuffle(combos, rng);
}

/**
 * Draws a 2d6 pair using Gamermon's Hybrid Fate Dice rule:
 * - 75% chance: draw from the shuffled 36-combo bag (reshuffled early at <= 12 remaining).
 * - 25% chance: pure independent random 2d6 (keeps genuine luck and blocks card-counting).
 */
export function drawHybrid2d6(
  bag: Array<[number, number]>,
  rng: Rng,
): { die1: number; die2: number; bag: Array<[number, number]>; fromBag: boolean } {
  let activeBag = bag;
  if (rng.next() < DICE_BAG_DRAW_PROBABILITY) {
    if (activeBag.length <= DICE_BAG_RESHUFFLE_AT) {
      activeBag = createDiceBag(rng);
    }
    const pair = activeBag.pop()!;
    return { die1: pair[0], die2: pair[1], bag: activeBag, fromBag: true };
  }
  return {
    die1: randomInt(rng, 1, 6),
    die2: randomInt(rng, 1, 6),
    bag: activeBag,
    fromBag: false,
  };
}
