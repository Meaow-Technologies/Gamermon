import { getBoardSizeFor, getJailPositionFor, type BoardLayout, type DiceRoll, type GameEvent, type PlayerState } from "@gamermon/monopoly-engine";
import { fmtCash } from "./art/boardData.js";

export type TileFxKind = "buy" | "build" | "bonus" | "demolish" | "land";

export interface TileFx {
  id: number;
  kind: TileFxKind;
  color: string;
}

export interface CashFloat {
  id: number;
  label: string;
  tone: "gain" | "loss" | "spark";
}

export interface DramaBanner {
  id: number;
  text: string;
  sub?: string;
  tone: "accent" | "gain" | "loss" | "gold";
}

export interface MysteryReveal {
  id: number;
  cardId: string;
  title: string;
  description: string;
  drawerName: string;
}

export interface BankruptReveal {
  id: number;
  playerName: string;
  creditorName: string | null;
  inherited: boolean;
  cashTransferred: number;
  propCount: number;
}

export interface CasinoReveal {
  id: number;
  playerName: string;
  betAmount: number;
  picks: number[];
  rolled: number;
  wonDie: boolean;
  diePayout: number;
  wonJackpot: boolean;
  jackpotPayout: number;
}

export interface ActiveThrow {
  id: number;
  rollerName: string;
  roll: DiceRoll;
  settled: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Svelte 5 reactive animation & roll-reveal controller for Monopoly.
 *
 * Key behavior:
 * - Launches true 3D thrown dice in the center of the board on every `dice_rolled` / `reroll_used`.
 * - Sets `revealPending = true` while the 3D dice are tossing AND while the player's token hops
 *   tile-by-tile, so the landed tile card, Mystery card flip, and landing FX wait cleanly until
 *   the dice settle AND the token arrives!
 * - Hydration-safe: seeds `lastSeq` from snapshot backlog so reconnecting never replays stale FX.
 */
export class MonopolyMotion {
  visualPositions = $state<Record<string, number>>({});
  hopTicks = $state<Record<string, { id: number; slam: boolean }>>({});
  /** Per-player glide duration (ms) synced smoothly with the current tile-to-tile step speed. */
  moveStepMs = $state<Record<string, number>>({});
  tileFx = $state<Record<number, TileFx>>({});
  cashFloats = $state<Record<string, CashFloat[]>>({});
  cardFlash = $state<Record<string, { id: number; tone: "gain" | "loss" }>>({});

  /** Active 3D thrown dice overlay on the board center (null when idle). */
  activeThrow = $state<ActiveThrow | null>(null);
  /** True from dice throw launch until token finishes hopping to the destination tile. */
  revealPending = $state(false);
  /** Kept for compact dice tray settle bounce sync. */
  diceRolling = $state(false);
  diceSettleKey = $state(0);

  boardShaking = $state(false);
  banner = $state<DramaBanner | null>(null);
  mysteryReveal = $state<MysteryReveal | null>(null);
  bankruptReveal = $state<BankruptReveal | null>(null);
  casinoReveal = $state<CasinoReveal | null>(null);

  private initialized = false;
  private layout: BoardLayout = "classic40";
  private lastSeq = 0;
  private nextId = 1;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private moveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private throwTimers: ReturnType<typeof setTimeout>[] = [];
  private deferredFns: Array<() => void> = [];
  private lastKnownPositions: Record<string, number> = {};
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private mysteryTimer: ReturnType<typeof setTimeout> | null = null;
  private bankruptTimer: ReturnType<typeof setTimeout> | null = null;
  private casinoTimer: ReturnType<typeof setTimeout> | null = null;
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  private schedule(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private clearThrowTimers(): void {
    for (const t of this.throwTimers) {
      clearTimeout(t);
      this.timers.delete(t);
    }
    this.throwTimers = [];
  }

  private flushDeferred(): void {
    const fns = this.deferredFns;
    this.deferredFns = [];
    for (const fn of fns) fn();
  }

  /** Allows tapping the overlay during a long throw/hop to reveal immediately if desired. */
  skipReveal(): void {
    this.clearThrowTimers();
    for (const pid of [...this.moveTimers.keys()]) {
      this.cancelMoveTimer(pid);
    }
    this.visualPositions = { ...this.visualPositions, ...this.lastKnownPositions };
    this.activeThrow = null;
    this.diceRolling = false;
    this.revealPending = false;
    this.flushDeferred();
  }

  ingest(
    events: GameEvent[],
    players: PlayerState[],
    seatColorFor: (playerId: string) => string,
    layout: BoardLayout = "classic40",
  ): void {
    this.layout = layout;
    const nextPos = { ...this.visualPositions };
    const latest: Record<string, number> = {};
    for (const p of players) latest[p.id] = p.position;
    this.lastKnownPositions = latest;
    let posChanged = false;
    for (const p of players) {
      if (nextPos[p.id] === undefined) {
        nextPos[p.id] = p.position;
        posChanged = true;
      }
    }
    if (posChanged) this.visualPositions = nextPos;

    if (!this.initialized) {
      this.initialized = true;
      const synced: Record<string, number> = {};
      for (const p of players) synced[p.id] = p.position;
      this.visualPositions = synced;
      this.lastSeq = events.length > 0 ? events[events.length - 1]!.seq : 0;
      return;
    }

    const fresh = events.filter((e) => e.seq > this.lastSeq);
    if (fresh.length === 0) {
      if (!this.revealPending) this.reconcileIdlePositions(players);
      return;
    }

    this.lastSeq = fresh[fresh.length - 1]!.seq;
    const reduced = prefersReducedMotion();
    const playerName = (id?: string) => players.find((p) => p.id === id)?.name ?? "Player";

    // Detect if this batch contains a dice roll so we can sequence throw -> hop -> reveal!
    const rollEvent = fresh.find((e) => e.type === "dice_rolled" || e.type === "reroll_used");
    const moveEvent = fresh.find((e) => e.type === "player_moved");
    const shouldSequence = Boolean(rollEvent && !reduced);

    if (shouldSequence) {
      // Flush any still-running prior sequence so deferred FX/reveals aren't dropped and tokens don't strand.
      if (this.revealPending || this.deferredFns.length > 0) {
        this.clearThrowTimers();
        for (const pid of [...this.moveTimers.keys()]) {
          this.cancelMoveTimer(pid);
        }
        this.visualPositions = { ...this.visualPositions, ...this.lastKnownPositions };
        this.flushDeferred();
      }
      this.deferredFns = [];
      this.revealPending = true;
      this.diceRolling = true;

      const d = rollEvent!.data ?? {};
      const roll = d.roll as DiceRoll | undefined;
      const rollerName = playerName(rollEvent!.playerId);
      const throwId = this.nextId++;

      if (roll) {
        this.activeThrow = { id: throwId, rollerName, roll, settled: false };
      }

      // Hold the token at `from` until the 3D dice land!
      if (moveEvent && moveEvent.playerId && typeof moveEvent.data?.from === "number") {
        this.cancelMoveTimer(moveEvent.playerId);
        this.visualPositions = { ...this.visualPositions, [moveEvent.playerId]: moveEvent.data.from };
      }

      // Smooth 3D dice tumble (~1.7–1.8s), hold settled faces for 1.7s so players clearly read the roll, then glide token!
      const settleMs = roll?.speedDie ? 1800 : 1700;
      const showDiceResultPauseMs = 1700;

      const t1 = this.schedule(() => {
        if (this.activeThrow?.id === throwId) {
          this.activeThrow = { ...this.activeThrow, settled: true };
        }
        this.diceRolling = false;
        this.diceSettleKey++;

        // Show doubles/triple/reroll celebration right as dice settle!
        if (rollEvent!.type === "reroll_used") {
          this.showBanner("⚡ REROLL!", `${rollerName} spent a Reroll Charge`, "gold");
          if (rollEvent!.playerId) this.pushCashFloat(rollEvent!.playerId, "⚡ -1", "spark");
        } else if (roll?.isQuad) {
          this.showBanner("QUAD BREAK!", `${rollerName} hit 4-of-a-kind (+$3,000)!`, "gold");
          this.triggerShake(false);
        } else if (roll?.isTriple && roll.speedDie !== null) {
          this.showBanner("TRIPLE!", `${rollerName} can jump anywhere!`, "gold");
          this.triggerShake(false);
        } else if (roll?.isTriple) {
          this.showBanner("TRIPLE!", `${rollerName} earns a bonus turn!`, "gold");
        } else if (roll?.isDoubles) {
          this.showBanner("DOUBLES!", `${rollerName} rolled ${roll.die1}+${roll.die2}`, "accent");
        }
      }, settleMs);
      this.throwTimers.push(t1);

      const t2 = this.schedule(() => {
        if (this.activeThrow?.id === throwId) {
          this.activeThrow = null;
        }
        if (
          moveEvent &&
          moveEvent.playerId &&
          typeof moveEvent.data?.from === "number" &&
          typeof moveEvent.data?.to === "number"
        ) {
          this.animateMove(
            moveEvent.playerId,
            moveEvent.data.from,
            moveEvent.data.to,
            seatColorFor(moveEvent.playerId),
            false,
            () => {
              this.revealPending = false;
              this.flushDeferred();
            },
          );
        } else {
          this.revealPending = false;
          this.flushDeferred();
        }
      }, settleMs + showDiceResultPauseMs);
      this.throwTimers.push(t2);
    }

    const runOrDefer = (fn: () => void) => {
      if (shouldSequence) this.deferredFns.push(fn);
      else fn();
    };

    for (const ev of fresh) {
      const d = ev.data ?? {};
      const pid = ev.playerId;

      switch (ev.type) {
        case "dice_rolled":
        case "reroll_used": {
          if (!shouldSequence) {
            const roll = d.roll as DiceRoll | undefined;
            this.diceRolling = false;
            this.diceSettleKey++;
            if (ev.type === "reroll_used") {
              this.showBanner("⚡ REROLL!", `${playerName(pid)} spent a Reroll Charge`, "gold");
              if (pid) this.pushCashFloat(pid, "⚡ -1", "spark");
            } else if (roll?.isQuad) {
              this.showBanner("QUAD BREAK!", `${playerName(pid)} hit 4-of-a-kind (+$3,000)!`, "gold");
            } else if (roll?.isTriple && roll.speedDie !== null) {
              this.showBanner("TRIPLE!", `${playerName(pid)} can jump anywhere!`, "gold");
            } else if (roll?.isTriple) {
              this.showBanner("TRIPLE!", `${playerName(pid)} earns a bonus turn!`, "gold");
            } else if (roll?.isDoubles) {
              this.showBanner("DOUBLES!", `${playerName(pid)} rolled ${roll.die1}+${roll.die2}`, "accent");
            }
          }
          break;
        }

        case "player_moved": {
          if (shouldSequence && ev === moveEvent) break;
          const from = typeof d.from === "number" ? d.from : undefined;
          const to = typeof d.to === "number" ? d.to : undefined;
          if (pid && from !== undefined && to !== undefined) {
            runOrDefer(() => this.animateMove(pid, from, to, seatColorFor(pid), reduced));
          }
          break;
        }

        case "sent_to_jail": {
          const jailPos = getJailPositionFor(this.layout);
          runOrDefer(() => {
            if (pid) {
              this.cancelMoveTimer(pid);
              this.visualPositions = { ...this.visualPositions, [pid]: jailPos };
              this.triggerHop(pid, true);
              this.triggerTileFx(jailPos, "demolish", "#ef4444");
            }
            this.showBanner("SENT TO JAIL!", playerName(pid), "loss");
            this.triggerShake(reduced);
          });
          break;
        }

        case "ring_unlocked": {
          const unlocked = Number(d.unlockedRings ?? 2);
          const ringLabel = unlocked === 3 ? "INNER CORE UNLOCKED!" : "MYTHIC RING UNLOCKED!";
          runOrDefer(() => {
            this.showBanner(ringLabel, ev.message, "gold");
            this.triggerShake(reduced);
          });
          break;
        }

        case "dice_era_changed": {
          const diceEra = Number(d.diceEra ?? 2);
          const diceLabel = diceEra === 3 ? "ERA III · 4D6!" : "ERA II · 3D6!";
          runOrDefer(() => {
            this.showBanner(diceLabel, ev.message, "accent");
            this.triggerShake(reduced);
          });
          break;
        }

        case "diagonal_escape": {
          const bonus = Number(d.bonus ?? d.amount ?? 0);
          runOrDefer(() => {
            if (pid && bonus > 0) this.pushCashFloat(pid, `+${fmtCash(bonus)}`, "gain");
            this.triggerTileFx(0, "bonus", "#facc15");
            this.showBanner("DIAGONAL ESCAPE!", `${playerName(pid)} +${fmtCash(bonus)}`, "gold");
          });
          break;
        }

        case "passed_go": {
          const salary = Number(d.salary ?? 0);
          runOrDefer(() => {
            if (pid && salary > 0) this.pushCashFloat(pid, `+${fmtCash(salary)}`, "gain");
            this.showBanner("PASSED GO", salary > 0 ? `+${fmtCash(salary)} salary` : "GO salary ended", "gain");
          });
          break;
        }

        case "landed_on_go": {
          const total = Number(d.salary ?? 0) + Number(d.bonus ?? 0);
          runOrDefer(() => {
            if (pid && total > 0) this.pushCashFloat(pid, `+${fmtCash(total)}`, "gain");
            this.triggerTileFx(0, "bonus", "#facc15");
            this.showBanner("LANDED ON GO!", total > 0 ? `+${fmtCash(total)} bonus` : undefined, "gold");
          });
          break;
        }

        case "reroll_charge_earned": {
          runOrDefer(() => {
            if (pid) this.pushCashFloat(pid, "⚡ +1", "spark");
          });
          break;
        }

        case "property_bought": {
          const pos = Number(d.position);
          const price = Number(d.price ?? 0);
          runOrDefer(() => {
            if (pid && price > 0) this.pushCashFloat(pid, `-${fmtCash(price)}`, "loss");
            if (!Number.isNaN(pos)) this.triggerTileFx(pos, "buy", pid ? seatColorFor(pid) : "#22c55e");
          });
          break;
        }

        case "auction_won": {
          const pos = Number(d.position);
          const amount = Number(d.amount ?? 0);
          runOrDefer(() => {
            if (pid && amount > 0) this.pushCashFloat(pid, `-${fmtCash(amount)}`, "loss");
            if (!Number.isNaN(pos)) this.triggerTileFx(pos, "buy", pid ? seatColorFor(pid) : "#f59e0b");
            this.showBanner("SOLD!", `${playerName(pid)} won for ${fmtCash(amount)}`, "gold");
          });
          break;
        }

        case "rent_paid": {
          const gross = Number(d.grossRent ?? 0);
          const net = Number(d.netToOwner ?? 0);
          const creditorId = typeof d.creditorId === "string" ? d.creditorId : undefined;
          runOrDefer(() => {
            if (pid && gross > 0) this.pushCashFloat(pid, `-${fmtCash(gross)}`, "loss");
            if (creditorId && net > 0) this.pushCashFloat(creditorId, `+${fmtCash(net)}`, "gain");
          });
          break;
        }

        case "tax_paid": {
          const amount = Number(d.amount ?? 0);
          runOrDefer(() => {
            if (pid && amount > 0) this.pushCashFloat(pid, `-${fmtCash(amount)}`, "loss");
          });
          break;
        }

        case "building_built": {
          const pos = Number(d.position);
          const cost = Number(d.cost ?? 0);
          if (pid && cost > 0) this.pushCashFloat(pid, `-${fmtCash(cost)}`, "loss");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "build", "#22c55e");
          break;
        }

        case "building_sold": {
          const pos = Number(d.position);
          const refund = Number(d.refund ?? 0);
          if (pid && refund > 0) this.pushCashFloat(pid, `+${fmtCash(refund)}`, "gain");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "demolish", "#f97316");
          break;
        }

        case "property_mortgaged": {
          const pos = Number(d.position);
          const val = Number(d.mortgageValue ?? 0);
          if (pid && val > 0) this.pushCashFloat(pid, `+${fmtCash(val)}`, "gain");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "demolish", "#94a3b8");
          break;
        }

        case "property_unmortgaged": {
          const pos = Number(d.position);
          const cost = Number(d.cost ?? 0);
          if (pid && cost > 0) this.pushCashFloat(pid, `-${fmtCash(cost)}`, "loss");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "build", "#22c55e");
          break;
        }

        case "set_bonus_awarded": {
          const upgraded = Array.isArray(d.upgraded) ? (d.upgraded as Array<{ position: number }>) : [];
          runOrDefer(() => {
            for (const u of upgraded) this.triggerTileFx(u.position, "bonus", "#facc15");
            this.showBanner("COLOR SET +1 BONUS!", `${playerName(pid)} upgraded ${upgraded.length} tile(s)`, "gold");
          });
          break;
        }

        case "chance_drawn": {
          const cardId = typeof d.cardId === "string" ? d.cardId : "";
          const title = typeof d.title === "string" ? d.title : "Mystery Card";
          const description = typeof d.description === "string" ? d.description : ev.message;
          runOrDefer(() => this.showMysteryReveal(cardId, title, description, playerName(pid)));
          break;
        }

        case "mystery_choice_resolved": {
          const cardId = typeof d.cardId === "string" ? d.cardId : "";
          runOrDefer(() => {
            if (cardId === "shared_cash_gift") {
              const amount = Number(d.amount ?? 0);
              const recipientId = typeof d.recipientId === "string" ? d.recipientId : undefined;
              if (pid && amount > 0) this.pushCashFloat(pid, `+${fmtCash(amount)}`, "gain");
              if (recipientId && amount > 0) this.pushCashFloat(recipientId, `+${fmtCash(amount)}`, "gain");
              this.showBanner("SHARED GIFT!", `+${fmtCash(amount)} each!`, "gold");
            } else if (cardId === "self_level_up" || cardId === "opponent_level_up") {
              const pos = Number(d.position);
              if (!Number.isNaN(pos)) this.triggerTileFx(pos, "bonus", "#22c55e");
            } else if (cardId === "self_demolition" || cardId === "opponent_demolition" || cardId === "cataclysm") {
              const pos = Number(d.position);
              if (!Number.isNaN(pos)) this.triggerTileFx(pos, "demolish", "#ef4444");
              this.triggerShake(reduced);
            } else if (cardId === "dokkaebi_tribute") {
              const amount = Number(d.amount ?? 0);
              if (pid && amount > 0) this.pushCashFloat(pid, `+${fmtCash(amount)}`, "gain");
            }
          });
          break;
        }

        case "field_destruction": {
          runOrDefer(() => {
            this.showBanner("FIELD DESTRUCTION!", ev.message, "loss");
            this.triggerShake(reduced);
          });
          break;
        }

        case "casino_result": {
          const betAmount = Number(d.betAmount ?? 1000);
          const picks = Array.isArray(d.picks) ? d.picks.map(Number) : [];
          const rolled = Number(d.rolled ?? 1);
          const wonDie = Boolean(d.wonDie);
          const wonJackpot = Boolean(d.wonJackpot);
          const diePayout = Number(d.diePayout ?? 0);
          const jackpotPayout = Number(d.jackpotPayout ?? 0);
          const totalWin = diePayout + jackpotPayout;
          this.showCasinoReveal(
            playerName(pid),
            betAmount,
            picks,
            rolled,
            wonDie,
            diePayout,
            wonJackpot,
            jackpotPayout,
          );
          if (pid && totalWin > 0) {
            this.pushCashFloat(pid, `+${fmtCash(totalWin)}`, "gain");
          } else if (pid) {
            this.pushCashFloat(pid, `-${fmtCash(betAmount)}`, "loss");
          }
          if (wonJackpot) {
            this.showBanner("JACKPOT!", `${playerName(pid)} won ${fmtCash(jackpotPayout)}!`, "gold");
            this.triggerShake(reduced);
          } else if (wonDie) {
            this.showBanner("CASINO WIN!", `+${fmtCash(diePayout)}`, "gain");
          }
          break;
        }

        case "trade_accepted": {
          this.showBanner("TRADE DEAL!", ev.message, "accent");
          break;
        }

        case "player_bankrupt": {
          const creditorId = typeof d.creditorId === "string" ? d.creditorId : null;
          const creditorName = creditorId ? playerName(creditorId) : null;
          const inherited = Boolean(d.inherited);
          const cashTransferred = Number(d.cashTransferred ?? 0);
          const transferredList = Array.isArray(d.propertiesTransferred) ? d.propertiesTransferred : [];
          const returnedList = Array.isArray(d.propertiesReturned) ? d.propertiesReturned : [];
          const propCount = creditorId ? transferredList.length : returnedList.length;
          runOrDefer(() => {
            this.showBankruptReveal(playerName(pid), creditorName, inherited, cashTransferred, propCount);
            this.triggerShake(reduced);
          });
          break;
        }
      }
    }
  }

  private reconcileIdlePositions(players: PlayerState[]): void {
    let changed = false;
    const next = { ...this.visualPositions };
    for (const p of players) {
      if (!this.moveTimers.has(p.id) && next[p.id] !== p.position) {
        next[p.id] = p.position;
        changed = true;
      }
    }
    if (changed) this.visualPositions = next;
  }

  private cancelMoveTimer(playerId: string): void {
    const existing = this.moveTimers.get(playerId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(existing);
      this.moveTimers.delete(playerId);
    }
  }

  private animateMove(
    playerId: string,
    from: number,
    to: number,
    color: string,
    reduced: boolean,
    onDone?: () => void,
  ): void {
    this.cancelMoveTimer(playerId);

    if (reduced || from === to) {
      this.visualPositions = { ...this.visualPositions, [playerId]: to };
      if (from !== to) this.triggerTileFx(to, "land", color);
      onDone?.();
      return;
    }

    const size = getBoardSizeFor(this.layout);
    const fwd = (to - from + size) % size;
    const bwd = (from - to + size) % size;
    const warpThreshold = this.layout === "mobius64" ? 26 : 15;

    if (fwd > warpThreshold && bwd > 6) {
      this.moveStepMs = { ...this.moveStepMs, [playerId]: 560 };
      this.visualPositions = { ...this.visualPositions, [playerId]: to };
      this.triggerHop(playerId, true);
      this.triggerTileFx(to, "land", color);
      this.schedule(() => onDone?.(), 600);
      return;
    }

    const dir = bwd <= 6 && bwd < fwd ? -1 : 1;
    const totalSteps = dir === 1 ? fwd : bwd;
    // Deliberate, silky 60fps glide speed per tile so the player's bead is effortless to follow!
    const stepMs = totalSteps >= 12 ? 210 : totalSteps >= 9 ? 250 : totalSteps >= 5 ? 280 : 310;
    this.moveStepMs = { ...this.moveStepMs, [playerId]: stepMs };

    const path: number[] = [];
    for (let i = 1; i <= totalSteps; i++) {
      path.push((from + dir * i + size) % size);
    }

    let stepIdx = 0;
    const step = () => {
      const nextTile = path[stepIdx]!;
      this.visualPositions = { ...this.visualPositions, [playerId]: nextTile };
      this.triggerHop(playerId, false);
      stepIdx++;

      if (stepIdx < path.length) {
        const t = this.schedule(step, stepMs);
        this.moveTimers.set(playerId, t);
      } else {
        this.moveTimers.delete(playerId);
        this.schedule(() => {
          this.triggerTileFx(to, "land", color);
          if (onDone) this.schedule(onDone, 360);
        }, stepMs);
      }
    };

    this.visualPositions = { ...this.visualPositions, [playerId]: from };
    const t = this.schedule(step, 50);
    this.moveTimers.set(playerId, t);
  }

  private triggerHop(playerId: string, slam: boolean): void {
    this.hopTicks = {
      ...this.hopTicks,
      [playerId]: { id: this.nextId++, slam },
    };
  }

  private triggerTileFx(pos: number, kind: TileFxKind, color: string): void {
    const id = this.nextId++;
    this.tileFx = { ...this.tileFx, [pos]: { id, kind, color } };
    const duration = kind === "bonus" ? 1200 : 950;
    this.schedule(() => {
      if (this.tileFx[pos]?.id === id) {
        const next = { ...this.tileFx };
        delete next[pos];
        this.tileFx = next;
      }
    }, duration);
  }

  private pushCashFloat(playerId: string, label: string, tone: "gain" | "loss" | "spark"): void {
    const id = this.nextId++;
    const current = this.cashFloats[playerId] ?? [];
    this.cashFloats = {
      ...this.cashFloats,
      [playerId]: [...current.slice(-2), { id, label, tone }],
    };

    if (tone === "gain" || tone === "loss") {
      this.cardFlash = { ...this.cardFlash, [playerId]: { id, tone } };
      this.schedule(() => {
        if (this.cardFlash[playerId]?.id === id) {
          const next = { ...this.cardFlash };
          delete next[playerId];
          this.cardFlash = next;
        }
      }, 1000);
    }

    this.schedule(() => {
      const list = this.cashFloats[playerId];
      if (!list) return;
      const filtered = list.filter((x) => x.id !== id);
      const next = { ...this.cashFloats };
      if (filtered.length > 0) next[playerId] = filtered;
      else delete next[playerId];
      this.cashFloats = next;
    }, 2100);
  }

  private showBanner(text: string, sub: string | undefined, tone: DramaBanner["tone"]): void {
    if (this.bannerTimer) {
      clearTimeout(this.bannerTimer);
      this.timers.delete(this.bannerTimer);
    }
    const id = this.nextId++;
    this.banner = { id, text, sub, tone };
    this.bannerTimer = this.schedule(() => {
      if (this.banner?.id === id) this.banner = null;
      this.bannerTimer = null;
    }, 3000);
  }

  private showMysteryReveal(cardId: string, title: string, description: string, drawerName: string): void {
    if (this.mysteryTimer) {
      clearTimeout(this.mysteryTimer);
      this.timers.delete(this.mysteryTimer);
    }
    const id = this.nextId++;
    this.mysteryReveal = { id, cardId, title, description, drawerName };
    this.mysteryTimer = this.schedule(() => {
      if (this.mysteryReveal?.id === id) this.mysteryReveal = null;
      this.mysteryTimer = null;
    }, 4600);
  }

  dismissMysteryReveal(): void {
    if (this.mysteryTimer) {
      clearTimeout(this.mysteryTimer);
      this.timers.delete(this.mysteryTimer);
      this.mysteryTimer = null;
    }
    this.mysteryReveal = null;
  }

  private showBankruptReveal(
    playerName: string,
    creditorName: string | null,
    inherited: boolean,
    cashTransferred: number,
    propCount: number,
  ): void {
    if (this.bankruptTimer) {
      clearTimeout(this.bankruptTimer);
      this.timers.delete(this.bankruptTimer);
    }
    const id = this.nextId++;
    this.bankruptReveal = { id, playerName, creditorName, inherited, cashTransferred, propCount };
    const duration = creditorName ? 3450 : 2500;
    this.bankruptTimer = this.schedule(() => {
      if (this.bankruptReveal?.id === id) this.bankruptReveal = null;
      this.bankruptTimer = null;
    }, duration);
  }

  dismissBankruptReveal(): void {
    if (this.bankruptTimer) {
      clearTimeout(this.bankruptTimer);
      this.timers.delete(this.bankruptTimer);
      this.bankruptTimer = null;
    }
    this.bankruptReveal = null;
  }

  private showCasinoReveal(
    playerName: string,
    betAmount: number,
    picks: number[],
    rolled: number,
    wonDie: boolean,
    diePayout: number,
    wonJackpot: boolean,
    jackpotPayout: number,
  ): void {
    if (this.casinoTimer) {
      clearTimeout(this.casinoTimer);
      this.timers.delete(this.casinoTimer);
    }
    const id = this.nextId++;
    this.casinoReveal = {
      id,
      playerName,
      betAmount,
      picks,
      rolled,
      wonDie,
      diePayout,
      wonJackpot,
      jackpotPayout,
    };
    this.casinoTimer = this.schedule(() => {
      if (this.casinoReveal?.id === id) this.casinoReveal = null;
      this.casinoTimer = null;
    }, 4800);
  }

  dismissCasinoReveal(): void {
    if (this.casinoTimer) {
      clearTimeout(this.casinoTimer);
      this.timers.delete(this.casinoTimer);
      this.casinoTimer = null;
    }
    this.casinoReveal = null;
  }

  private triggerShake(reduced: boolean): void {
    if (reduced) return;
    if (this.shakeTimer) {
      clearTimeout(this.shakeTimer);
      this.timers.delete(this.shakeTimer);
    }
    this.boardShaking = false;
    this.shakeTimer = this.schedule(() => {
      this.boardShaking = true;
      this.shakeTimer = this.schedule(() => {
        this.boardShaking = false;
        this.shakeTimer = null;
      }, 540);
    }, 16);
  }

  destroy(): void {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.moveTimers.clear();
    this.throwTimers = [];
    this.deferredFns = [];
    this.bannerTimer = null;
    this.mysteryTimer = null;
    this.bankruptTimer = null;
    this.casinoTimer = null;
    this.shakeTimer = null;
  }
}
