export type GameId = "monopoly" | "mafia" | "cah" | "blitz";

export interface GameRegistryEntry {
  id: GameId;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  status: "playable" | "in_development";
  minPlayers: number;
  maxPlayers: number;
}

export const GAME_REGISTRY: readonly GameRegistryEntry[] = [
  {
    id: "monopoly",
    slug: "monopoly",
    name: "Monopoly",
    tagline: "Own sectors, outbid rivals, bankrupt the table.",
    description:
      "Real-company Monopoly and 4–8 player Möbius Citadel spiral mode with sector-scaled building, economy-aware anonymous auctions, tarot Mystery deck, and unbiased multi-factor dice.",
    status: "playable",
    minPlayers: 2,
    maxPlayers: 8,
  },
  {
    id: "mafia",
    slug: "mafia",
    name: "Mafia",
    tagline: "Bluff by day, survive the night.",
    description:
      "Classic social deduction with server-hidden roles, private night actions, and brisk day voting.",
    status: "in_development",
    minPlayers: 5,
    maxPlayers: 12,
  },
  {
    id: "cah",
    slug: "cards-against-humanity",
    name: "Cards Against Humanity",
    tagline: "Unfiltered prompts. Questionable punchlines.",
    description:
      "Private hands, anonymous card submissions, and rotating judging built for chaotic friend groups.",
    status: "in_development",
    minPlayers: 3,
    maxPlayers: 10,
  },
  {
    id: "blitz",
    slug: "blitz",
    name: "Blitz",
    tagline: "Protect your codename. Crack everyone else's.",
    description:
      "A high-tension elimination game where every player submits a secret codename and tries to guess rivals' codenames to survive till the end.",
    status: "in_development",
    minPlayers: 3,
    maxPlayers: 10,
  },
];

export function getGameBySlug(slug: string): GameRegistryEntry | undefined {
  return GAME_REGISTRY.find((g) => g.slug === slug);
}

export function getGameById(id: GameId): GameRegistryEntry {
  const found = GAME_REGISTRY.find((g) => g.id === id);
  if (!found) throw new Error(`Unknown game id: ${id}`);
  return found;
}
