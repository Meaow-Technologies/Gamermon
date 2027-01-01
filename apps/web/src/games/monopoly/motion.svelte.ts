import type { GameEvent, PlayerState } from "@gamermon/monopoly-engine";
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
  title: string;
  description: string;
  drawerName: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Svelte 5 reactive animation controller for Monopoly gameplay.
 *
 * - Hydration-safe: seeds `lastSeq` from snapshot backlog so reconnecting never replays stale FX.
 * - Rapid-turn safe: new `player_moved` events cleanly supersede prior hop timers.
 * - Leak-free: `destroy()` clears every active timeout on unmount.
 */
export class MonopolyMotion {
  visualPositions = $state<Record<string, number>>({});
  hopTicks = $state<Record<string, { id: number; slam: boolean }>>({});
  tileFx = $state<Record<number, TileFx>>({});
  cashFloats = $state<Record<string, CashFloat[]>>({});
  cardFlash = $state<Record<string, { id: number; tone: "gain" | "loss" }>>({});

  diceRolling = $state(false);
  diceSettleKey = $state(0);

  boardShaking = $state(false);
  banner = $state<DramaBanner | null>(null);
  mysteryReveal = $state<MysteryReveal | null>(null);

  private initialized = false;
  private lastSeq = 0;
  private nextId = 1;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private moveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private diceTimer: ReturnType<typeof setTimeout> | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private mysteryTimer: ReturnType<typeof setTimeout> | null = null;
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  private schedule(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  /**
   * Processes incoming `events` delta against the latest `players`.
   * On the first call (initial snapshot / room switch), syncs positions silently without spamming old FX.
   */
  ingest(events: GameEvent[], players: PlayerState[], seatColorFor: (playerId: string) => string): void {
    // Ensure newly added players always have a visual position.
    const nextPos = { ...this.visualPositions };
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
      // Reconcile any drifted visual positions when no hop timer is active for a player.
      this.reconcileIdlePositions(players);
      return;
    }

    this.lastSeq = fresh[fresh.length - 1]!.seq;
    const reduced = prefersReducedMotion();
    const playerName = (id?: string) => players.find((p) => p.id === id)?.name ?? "Player";

    for (const ev of fresh) {
      const d = ev.data ?? {};
      const pid = ev.playerId;

      switch (ev.type) {
        case "dice_rolled":
        case "reroll_used": {
          const roll = d.roll as { isDoubles?: boolean; isTriple?: boolean; die1?: number; die2?: number } | undefined;
          this.triggerDiceRoll(reduced);
          if (ev.type === "reroll_used") {
            this.showBanner("⚡ REROLL!", `${playerName(pid)} spent a Reroll Charge`, "gold");
            if (pid) this.pushCashFloat(pid, "⚡ -1", "spark");
          } else if (roll?.isTriple) {
            this.showBanner("TRIPLE!", `${playerName(pid)} can jump anywhere!`, "gold");
            this.triggerShake(reduced);
          } else if (roll?.isDoubles) {
            this.showBanner("DOUBLES!", `${playerName(pid)} rolled ${roll.die1}+${roll.die2}`, "accent");
          }
          break;
        }

        case "player_moved": {
          const from = typeof d.from === "number" ? d.from : undefined;
          const to = typeof d.to === "number" ? d.to : undefined;
          if (pid && from !== undefined && to !== undefined) {
            this.animateMove(pid, from, to, seatColorFor(pid), reduced);
          }
          break;
        }

        case "sent_to_jail": {
          if (pid) {
            this.cancelMoveTimer(pid);
            this.visualPositions = { ...this.visualPositions, [pid]: 10 };
            this.triggerHop(pid, true);
            this.triggerTileFx(10, "demolish", "#ef4444");
          }
          this.showBanner("SENT TO JAIL!", playerName(pid), "loss");
          this.triggerShake(reduced);
          break;
        }

        case "passed_go": {
          const salary = Number(d.salary ?? 0);
          if (pid && salary > 0) this.pushCashFloat(pid, `+${fmtCash(salary)}`, "gain");
          this.showBanner("PASSED GO", salary > 0 ? `+${fmtCash(salary)} salary` : "GO salary ended", "gain");
          break;
        }

        case "landed_on_go": {
          const total = Number(d.salary ?? 0) + Number(d.bonus ?? 0);
          if (pid && total > 0) this.pushCashFloat(pid, `+${fmtCash(total)}`, "gain");
          this.triggerTileFx(0, "bonus", "#facc15");
          this.showBanner("LANDED ON GO!", total > 0 ? `+${fmtCash(total)} bonus` : undefined, "gold");
          break;
        }

        case "reroll_charge_earned": {
          if (pid) this.pushCashFloat(pid, "⚡ +1", "spark");
          break;
        }

        case "property_bought": {
          const pos = Number(d.position);
          const price = Number(d.price ?? 0);
          if (pid && price > 0) this.pushCashFloat(pid, `-${fmtCash(price)}`, "loss");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "buy", pid ? seatColorFor(pid) : "#22c55e");
          break;
        }

        case "auction_won": {
          const pos = Number(d.position);
          const amount = Number(d.amount ?? 0);
          if (pid && amount > 0) this.pushCashFloat(pid, `-${fmtCash(amount)}`, "loss");
          if (!Number.isNaN(pos)) this.triggerTileFx(pos, "buy", pid ? seatColorFor(pid) : "#f59e0b");
          this.showBanner("SOLD!", `${playerName(pid)} won for ${fmtCash(amount)}`, "gold");
          break;
        }

        case "rent_paid": {
          const gross = Number(d.grossRent ?? 0);
          const net = Number(d.netToOwner ?? 0);
          const creditorId = typeof d.creditorId === "string" ? d.creditorId : undefined;
          if (pid && gross > 0) this.pushCashFloat(pid, `-${fmtCash(gross)}`, "loss");
          if (creditorId && net > 0) this.pushCashFloat(creditorId, `+${fmtCash(net)}`, "gain");
          break;
        }

        case "tax_paid": {
          const amount = Number(d.amount ?? 0);
          if (pid && amount > 0) this.pushCashFloat(pid, `-${fmtCash(amount)}`, "loss");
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
          for (const u of upgraded) {
            this.triggerTileFx(u.position, "bonus", "#facc15");
          }
          this.showBanner("COLOR SET +1 BONUS!", `${playerName(pid)} upgraded ${upgraded.length} tile(s)`, "gold");
          break;
        }

        case "chance_drawn": {
          const title = typeof d.title === "string" ? d.title : "Mystery Card";
          const description = typeof d.description === "string" ? d.description : ev.message;
          this.showMysteryReveal(title, description, playerName(pid));
          break;
        }

        case "mystery_choice_resolved": {
          const cardId = typeof d.cardId === "string" ? d.cardId : "";
          if (cardId === "shared_cash_gift") {
            const amount = Number(d.amount ?? 0);
            const recipientId = typeof d.recipientId === "string" ? d.recipientId : undefined;
            if (pid && amount > 0) this.pushCashFloat(pid, `+${fmtCash(amount)}`, "gain");
            if (recipientId && amount > 0) this.pushCashFloat(recipientId, `+${fmtCash(amount)}`, "gain");
            this.showBanner("SHARED GIFT!", `+${fmtCash(amount)} each!`, "gold");
          } else if (cardId === "self_level_up" || cardId === "opponent_level_up") {
            const pos = Number(d.position);
            if (!Number.isNaN(pos)) this.triggerTileFx(pos, "bonus", "#22c55e");
          } else if (cardId === "self_demolition" || cardId === "opponent_demolition") {
            const pos = Number(d.position);
            if (!Number.isNaN(pos)) this.triggerTileFx(pos, "demolish", "#ef4444");
            this.triggerShake(reduced);
          }
          break;
        }

        case "field_destruction": {
          this.showBanner("FIELD DESTRUCTION!", ev.message, "loss");
          this.triggerShake(reduced);
          break;
        }

        case "casino_result": {
          const diePayout = Number(d.diePayout ?? 0);
          const jackpotPayout = Number(d.jackpotPayout ?? 0);
          const totalWin = diePayout + jackpotPayout;
          if (pid && totalWin > 0) this.pushCashFloat(pid, `+${fmtCash(totalWin)}`, "gain");
          if (d.wonJackpot) {
            this.showBanner("JACKPOT!", `${playerName(pid)} won ${fmtCash(jackpotPayout)}!`, "gold");
            this.triggerShake(reduced);
          } else if (d.wonDie) {
            this.showBanner("CASINO WIN!", `+${fmtCash(diePayout)}`, "gain");
          }
          break;
        }

        case "trade_accepted": {
          this.showBanner("TRADE DEAL!", ev.message, "accent");
          break;
        }

        case "player_bankrupt": {
          this.showBanner("BANKRUPT!", `${playerName(pid)} is eliminated`, "loss");
          this.triggerShake(reduced);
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

  private animateMove(playerId: string, from: number, to: number, color: string, reduced: boolean): void {
    this.cancelMoveTimer(playerId);

    if (reduced || from === to) {
      this.visualPositions = { ...this.visualPositions, [playerId]: to };
      if (from !== to) this.triggerTileFx(to, "land", color);
      return;
    }

    const fwd = (to - from + 40) % 40;
    const bwd = (from - to + 40) % 40;

    // Long jump (e.g., Triple die or Advance across the board) -> crisp single arc slam
    if (fwd > 15 && bwd > 6) {
      this.visualPositions = { ...this.visualPositions, [playerId]: to };
      this.triggerHop(playerId, true);
      this.triggerTileFx(to, "land", color);
      return;
    }

    const dir = bwd <= 6 && bwd < fwd ? -1 : 1;
    const totalSteps = dir === 1 ? fwd : bwd;
    const stepMs = totalSteps >= 9 ? 68 : totalSteps >= 5 ? 82 : 102;

    // Build ordered path of tiles to hop across
    const path: number[] = [];
    for (let i = 1; i <= totalSteps; i++) {
      path.push((from + dir * i + 40) % 40);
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
        this.triggerTileFx(to, "land", color);
      }
    };

    // Start immediately on first frame so controls feel responsive!
    this.visualPositions = { ...this.visualPositions, [playerId]: from };
    const t = this.schedule(step, 18);
    this.moveTimers.set(playerId, t);
  }

  private triggerHop(playerId: string, slam: boolean): void {
    this.hopTicks = {
      ...this.hopTicks,
      [playerId]: { id: this.nextId++, slam },
    };
  }

  private triggerDiceRoll(reduced: boolean): void {
    if (this.diceTimer) {
      clearTimeout(this.diceTimer);
      this.timers.delete(this.diceTimer);
    }
    if (reduced) {
      this.diceRolling = false;
      this.diceSettleKey++;
      return;
    }
    this.diceRolling = true;
    this.diceTimer = this.schedule(() => {
      this.diceRolling = false;
      this.diceSettleKey++;
      this.diceTimer = null;
    }, 560);
  }

  private triggerTileFx(pos: number, kind: TileFxKind, color: string): void {
    const id = this.nextId++;
    this.tileFx = { ...this.tileFx, [pos]: { id, kind, color } };
    const duration = kind === "bonus" ? 950 : 680;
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
      }, 720);
    }

    this.schedule(() => {
      const list = this.cashFloats[playerId];
      if (!list) return;
      const filtered = list.filter((x) => x.id !== id);
      const next = { ...this.cashFloats };
      if (filtered.length > 0) next[playerId] = filtered;
      else delete next[playerId];
      this.cashFloats = next;
    }, 1500);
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
    }, 2150);
  }

  private showMysteryReveal(title: string, description: string, drawerName: string): void {
    if (this.mysteryTimer) {
      clearTimeout(this.mysteryTimer);
      this.timers.delete(this.mysteryTimer);
    }
    const id = this.nextId++;
    this.mysteryReveal = { id, title, description, drawerName };
    this.mysteryTimer = this.schedule(() => {
      if (this.mysteryReveal?.id === id) this.mysteryReveal = null;
      this.mysteryTimer = null;
    }, 2700);
  }

  dismissMysteryReveal(): void {
    if (this.mysteryTimer) {
      clearTimeout(this.mysteryTimer);
      this.timers.delete(this.mysteryTimer);
      this.mysteryTimer = null;
    }
    this.mysteryReveal = null;
  }

  private triggerShake(reduced: boolean): void {
    if (reduced) return;
    if (this.shakeTimer) {
      clearTimeout(this.shakeTimer);
      this.timers.delete(this.shakeTimer);
    }
    this.boardShaking = false;
    // Defer one tick so consecutive shakes reliably restart the CSS keyframe.
    this.shakeTimer = this.schedule(() => {
      this.boardShaking = true;
      this.shakeTimer = this.schedule(() => {
        this.boardShaking = false;
        this.shakeTimer = null;
      }, 390);
    }, 16);
  }

  destroy(): void {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.moveTimers.clear();
    this.diceTimer = null;
    this.bannerTimer = null;
    this.mysteryTimer = null;
    this.shakeTimer = null;
  }
}
