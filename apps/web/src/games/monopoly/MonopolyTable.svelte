<script lang="ts">
  import { untrack } from "svelte";
  import {
    CHANCE_CARDS,
    getBoardSizeFor,
    getMobiusRing,
    getRentTaxRate,
    type GameEvent,
    type GameState,
    type PublicAuctionView,
    type PublicSealedAuctionView,
  } from "@gamermon/monopoly-engine";
  import type { ChatMessage, MatchEndReport, RoomState } from "@gamermon/shared";
  import CustomSelect from "../../components/CustomSelect.svelte";
  import PlayerPreviewModal from "../../components/PlayerPreviewModal.svelte";
  import { auth } from "../../lib/auth.svelte.js";
  import { prefs, setEdition, toggleTheme, type BoardEdition } from "../../lib/preferences.svelte.js";
  import { navigate } from "../../lib/router.svelte.js";
  import { fmtCash, fmtClock, getSpaceByPos } from "./art/boardData-helper.js";
  import { getGridCoords } from "./art/boardData.js";
  import Dice3D from "./art/Dice3D.svelte";
  import "./art/animations.css";
  import { playSfx } from "./art/sound.js";
  import { getSeatToken } from "./art/tokens.js";
  import DeedCard from "./DeedCard.svelte";
  import ManagePanel from "./ManagePanel.svelte";
  import MobiusBoard from "./MobiusBoard.svelte";
  import MobiusRadarCard from "./MobiusRadarCard.svelte";
  import MonopolyBoard from "./MonopolyBoard.svelte";
  import { MonopolyMotion } from "./motion.svelte.js";
  import PhaseCard from "./PhaseCard.svelte";
  import PropertiesPanel from "./PropertiesPanel.svelte";
  import RulesPanel from "./RulesPanel.svelte";
  import BankruptRevealModal from "./BankruptRevealModal.svelte";
  import CasinoRevealModal from "./CasinoRevealModal.svelte";
  import TarotRevealModal from "./TarotRevealModal.svelte";
  import TradePanel from "./TradePanel.svelte";
  import WinReportModal from "./WinReportModal.svelte";

  interface ProjectedView {
    state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard" | "mobiusTelemetry">;
    currentPlayerId: string;
    salaryActive: boolean;
    elapsedActiveMs: number;
    turnDeadlineMs: number | null;
    lastRevealedCard: { cardId: string; title: string; description: string; drawnByPlayerId: string | null } | null;
    auctionView: PublicAuctionView | null;
    sealedAuctionView: PublicSealedAuctionView | null;
    eligibility: {
      upgradablePositions: number[];
      mortgageablePositions: number[];
      unmortgageablePositions: number[];
      sellablePositions: number[];
    };
  }

  type CenterOverlay =
    | { kind: "none" }
    | { kind: "deed"; position: number }
    | { kind: "properties" }
    | { kind: "manage"; tab: "build" | "sell" | "mortgage" | "unmortgage" }
    | { kind: "trade" }
    | { kind: "rules" }
    | { kind: "log" }
    | { kind: "surrender" }
    | { kind: "sandbox" };

  let {
    room,
    projected,
    matchReport = null,
    events,
    chat,
    viewerId,
    isSpectator,
    clockOffsetMs,
    onAction,
    onLobbyAction,
    onSandboxAction,
    onSendChat,
  }: {
    room: RoomState;
    projected: ProjectedView;
    matchReport?: MatchEndReport | null;
    events: GameEvent[];
    chat: ChatMessage[];
    viewerId: string;
    isSpectator: boolean;
    clockOffsetMs: number;
    onAction: (action: Record<string, unknown>) => void;
    onLobbyAction: (action: Record<string, unknown>) => void;
    onSandboxAction: (command: Record<string, unknown>) => void;
    onSendChat: (text: string) => void;
  } = $props();

  const gs = $derived(projected.state);
  const layout = $derived(gs.rules.boardLayout ?? "classic40");
  const isMobius = $derived(layout === "mobius64");
  let mobiusPeekRing = $state<0 | 1 | 2 | null>(null);
  const activePlayerRing = $derived.by(() => {
    const p = gs.players.find((x) => x.id === projected.currentPlayerId);
    if (!p) return 0;
    return getMobiusRing(motion.visualPositions[p.id] ?? p.position);
  });
  const isHost = $derived(room.hostId === viewerId);
  const isMyTurn = $derived(!isSpectator && gs.phase.kind !== "game_over" && projected.currentPlayerId === viewerId);
  const me = $derived(gs.players.find((p) => p.id === viewerId));

  let overlay = $state<CenterOverlay>({ kind: "none" });
  let tradeInitialTab = $state<"build" | "offers">("build");
  let seenIncomingTradeIds = new Set<string>();
  let mobileSheetOpen = $state(false);
  let mobileToolsOpen = $state(false);
  let mobileSpectatorsOpen = $state(false);
  let settingsOpen = $state(false);
  let confirmCloseRoomArmed = $state(false);
  let playerMenuTarget = $state<{
    id: string;
    name: string;
    isSelf: boolean;
    isBot: boolean;
    color: string;
    glyph: string;
  } | null>(null);
  let previewTarget = $state<{ id: string; role: string; color: string; glyph: string } | null>(null);
  let friendBtnStatus = $state<Record<string, "idle" | "busy" | "sent" | "friends" | "unavailable" | "error">>({});
  let friendBtnError = $state<string | null>(null);
  let drawerTouchStartX = 0;
  let specTouchStartX = 0;

  function onSpecPanelTouchStart(e: TouchEvent): void {
    specTouchStartX = e.touches[0]?.clientX ?? 0;
  }

  function onSpecPanelTouchEnd(e: TouchEvent): void {
    const endX = e.changedTouches[0]?.clientX ?? specTouchStartX;
    if (specTouchStartX - endX > 36) mobileSpectatorsOpen = false;
  }

  function onDrawerPanelTouchStart(e: TouchEvent): void {
    drawerTouchStartX = e.touches[0]?.clientX ?? 0;
  }

  function onDrawerPanelTouchEnd(e: TouchEvent): void {
    const endX = e.changedTouches[0]?.clientX ?? drawerTouchStartX;
    if (endX - drawerTouchStartX > 36) mobileToolsOpen = false;
  }

  function openMobileTool(next: CenterOverlay): void {
    mobileToolsOpen = false;
    openOverlay(next);
  }
  let winDismissed = $state(false);
  let chatOnly = $state(false);
  let chatInput = $state("");
  let feedEl = $state<HTMLDivElement | null>(null);
  let mobileFeedEl = $state<HTMLDivElement | null>(null);
  const EDITION_ORDER: readonly BoardEdition[] = ["modern", "vintage", "mythology", "xianxia"];
  let localEditionOverride = $state<BoardEdition | null>(null);
  const activeEdition = $derived<BoardEdition>(
    localEditionOverride ?? room.boardEdition ?? prefs.edition,
  );
  function cycleBoardEdition(): void {
    const idx = EDITION_ORDER.indexOf(activeEdition);
    const next = EDITION_ORDER[(idx + 1) % EDITION_ORDER.length]!;
    localEditionOverride = next;
    setEdition(next);
  }
  const activeEditionLabel = $derived(
    activeEdition === "vintage"
      ? "90s"
      : activeEdition === "mythology"
        ? "Myth"
        : activeEdition === "xianxia"
          ? "Xian"
          : "Mod",
  );

  let sfxEnabled = $state(true);
  let offerProps = $state<number[]>([]);
  let requestProps = $state<number[]>([]);
  let tradeTargetId = $state("");
  let copiedInvite = $state(false);

  // Sandbox form state
  let sbCardId = $state("shared_cash_gift");
  let sbCash = $state(25000);
  let sbTile = $state(20);

  // Smooth 1s local clock synced to server time (every displayed countdown uses whole seconds)
  let nowMs = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => {
      nowMs = Date.now() + clockOffsetMs;
    }, 1000);
    return () => clearInterval(id);
  });

  // Reset winDismissed on new match
  $effect(() => {
    if (gs.phase.kind !== "game_over") winDismissed = false;
  });

  // Mirror "● Your turn!" into browser tab title + chime once on turn start
  let lastTurnId = "";
  $effect(() => {
    if (typeof document === "undefined") return;
    document.title = isMyTurn ? "● Your turn! — Gamermon" : gs.phase.kind === "game_over" ? "Match Complete — Gamermon" : "Gamermon — Monopoly";
    if (isMyTurn && lastTurnId !== `${gs.round}-${projected.currentPlayerId}-${gs.phase.kind}`) {
      if (gs.phase.kind === "pre_roll" || gs.phase.kind === "jail_turn") {
        playSfx("turn", sfxEnabled);
      }
    }
    lastTurnId = `${gs.round}-${projected.currentPlayerId}-${gs.phase.kind}`;
    return () => {
      document.title = "Gamermon — Multiplayer Board & Party Games";
    };
  });

  // Auto-surface urgent phases once entered (never close deeds opened mid-auction)
  let lastUrgentKey = "";
  $effect(() => {
    const kind = gs.phase.kind;
    const isUrgent =
      kind === "auction" ||
      kind === "sealed_auction" ||
      kind === "reroll_decision" ||
      kind === "mystery_choice";
    const key = isUrgent ? `${gs.round}-${kind}-${projected.currentPlayerId}` : "";
    if (isUrgent && key !== lastUrgentKey) {
      overlay = { kind: "none" };
    }
    lastUrgentKey = key;
  });

  // Dedicated 3D dice + hop + roll-reveal gating controller
  const motion = new MonopolyMotion();
  $effect(() => () => motion.destroy());

  const seatColorIndexById = $derived.by(() => {
    const out: Record<string, number> = {};
    room.seats.forEach((s, idx) => {
      out[s.id] = s.colorIndex ?? idx;
    });
    return out;
  });

  function seatColorFor(playerId: string): string {
    const idx = gs.players.findIndex((p) => p.id === playerId);
    return getSeatToken(seatColorIndexById[playerId] ?? (idx >= 0 ? idx : 0)).color;
  }

  $effect(() => {
    const evs = events;
    const pls = gs.players;
    const lay = layout;
    untrack(() => motion.ingest(evs, pls, seatColorFor, lay));
  });

  // Live sound cues (seed on first non-empty snapshot so reconnecting never replays stale audio)
  let sfxSeeded = false;
  let lastSeqSeen = 0;
  $effect(() => {
    const newest = events[events.length - 1];
    if (!newest) return;
    if (!sfxSeeded) {
      sfxSeeded = true;
      lastSeqSeen = newest.seq;
      return;
    }
    if (newest.seq <= lastSeqSeen) return;
    const fresh = events.filter((e) => e.seq > lastSeqSeen);
    lastSeqSeen = newest.seq;
    for (const ev of fresh) {
      if (ev.type === "dice_rolled" || ev.type === "reroll_used") playSfx("dice", sfxEnabled);
      else if (ev.type === "property_bought" || ev.type === "auction_won") playSfx("buy", sfxEnabled);
      else if (ev.type === "rent_paid" || ev.type === "tax_paid") playSfx("rent", sfxEnabled);
      else if (ev.type === "building_built" || ev.type === "set_bonus_awarded") playSfx("build", sfxEnabled);
      else if (ev.type === "chance_drawn") playSfx("mystery", sfxEnabled);
      else if (ev.type === "casino_result") playSfx("casino", sfxEnabled);
      else if (ev.type === "auction_bid" || ev.type === "sealed_auction_submitted") playSfx("auction", sfxEnabled);
    }
  });

  // Live right-rail badges + precomputed player cards
  const propCountsByOwner = $derived.by(() => {
    const map = new Map<string, number>();
    for (const p of Object.values(gs.properties)) {
      if (p.ownerId) map.set(p.ownerId, (map.get(p.ownerId) ?? 0) + 1);
    }
    return map;
  });
  const seatAvatarById = $derived.by(() => {
    const out: Record<string, string | null> = {};
    for (const s of room.seats) out[s.id] = s.avatarUrl ?? null;
    return out;
  });
  const playerCards = $derived(
    gs.players.map((p, idx) => {
      const isActive = p.id === projected.currentPlayerId && !p.bankrupt && gs.phase.kind !== "game_over";
      return {
        p,
        tok: getSeatToken(seatColorIndexById[p.id] ?? idx),
        avatarUrl: seatAvatarById[p.id] ?? null,
        isActive,
        propCount: propCountsByOwner.get(p.id) ?? 0,
        timerLeft: isActive && projected.turnDeadlineMs ? Math.max(0, projected.turnDeadlineMs - nowMs) : null,
      };
    }),
  );
  const myOwnedCount = $derived(propCountsByOwner.get(viewerId) ?? 0);
  const myMortgages = $derived(
    Object.values(gs.properties).filter((p) => p.ownerId === viewerId && p.mortgaged),
  );
  const hasUrgentMortgage = $derived(
    myMortgages.some((p) => (p.mortgageRoundsLeft ?? 99) <= 2),
  );
  const incomingTradesCount = $derived(
    gs.pendingTrades.filter((t) => t.toPlayerId === viewerId).length,
  );

  // Only show the centered PhaseCard when this viewer actually needs to act or participate
  // (keeps other players' turn/wait cards from blocking the unified chat & event feed!).
  const shouldShowPhaseCard = $derived.by(() => {
    if (gs.paused) return true;
    const ph = gs.phase;
    if (ph.kind === "game_over" || ph.kind === "auction" || ph.kind === "sealed_auction" || ph.kind === "debt") return true;
    if (isSpectator) return false;
    switch (ph.kind) {
      case "reroll_decision":
      case "buy_decision":
      case "casino":
      case "mystery_choice":
      case "speed_bus_choice":
      case "speed_triple_choice":
        return ph.playerId === viewerId;
      default:
        return projected.currentPlayerId === viewerId;
    }
  });

  const myDebtInfo = $derived(
    !isSpectator && gs.phase.kind === "debt" && gs.phase.debtorId === viewerId
      ? {
          amountOwed: gs.phase.amountOwed,
          cash: me?.cash ?? 0,
          reason: gs.phase.reason,
          leftMs: gs.phase.deadlineMs ? Math.max(0, gs.phase.deadlineMs - nowMs) : 0,
        }
      : null,
  );

  // Auto-open the Trade window directly to the recipient when a new incoming offer arrives
  // (seeds on initial mount so reloads don't hijack the screen, and skips urgent auction/debt phases).
  let tradesSeeded = false;
  $effect(() => {
    const incoming = gs.pendingTrades.filter((t) => t.toPlayerId === viewerId);
    const liveIds = new Set(incoming.map((t) => t.id));
    for (const id of [...seenIncomingTradeIds]) {
      if (!liveIds.has(id)) seenIncomingTradeIds.delete(id);
    }
    if (!tradesSeeded) {
      tradesSeeded = true;
      for (const t of incoming) seenIncomingTradeIds.add(t.id);
      return;
    }
    if (isSpectator) return;
    let openedNew = false;
    for (const t of incoming) {
      if (!seenIncomingTradeIds.has(t.id)) {
        seenIncomingTradeIds.add(t.id);
        openedNew = true;
      }
    }
    const urgentPhase =
      gs.phase.kind === "auction" ||
      gs.phase.kind === "sealed_auction" ||
      gs.phase.kind === "debt";
    if (openedNew && !urgentPhase) {
      untrack(() => {
        tradeInitialTab = "offers";
        overlay = { kind: "trade" };
        mobileSheetOpen = true;
      });
    }
  });

  async function openPlayerMenu(
    p: GameState["players"][number],
    color: string,
    glyph: string,
  ): Promise<void> {
    if (p.isBot) return;
    const isSelf = p.id === viewerId;
    friendBtnError = null;
    playerMenuTarget = { id: p.id, name: p.name, isSelf, isBot: p.isBot, color, glyph };
    if (!isSelf && auth.user?.provider === "discord") {
      try {
        const res = await fetch(`/api/players/${encodeURIComponent(p.id)}/preview`);
        if (res.ok) {
          const d = (await res.json()) as { relation: string };
          if (d.relation === "friend") friendBtnStatus = { ...friendBtnStatus, [p.id]: "friends" };
          else if (d.relation === "outgoing" || d.relation === "incoming") friendBtnStatus = { ...friendBtnStatus, [p.id]: "sent" };
          else if (d.relation === "unavailable") friendBtnStatus = { ...friendBtnStatus, [p.id]: "unavailable" };
          else friendBtnStatus = { ...friendBtnStatus, [p.id]: "idle" };
        }
      } catch {
        // Leave clickable
      }
    }
  }

  async function quickAddFriend(targetId: string): Promise<void> {
    if (friendBtnStatus[targetId] === "busy") return;
    friendBtnError = null;
    friendBtnStatus = { ...friendBtnStatus, [targetId]: "busy" };
    try {
      const res = await fetch("/api/friends/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetId }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => null)) as { error?: string } | null;
        friendBtnError = d?.error ?? "Could not send friend request.";
        friendBtnStatus = { ...friendBtnStatus, [targetId]: "error" };
        return;
      }
      const d = (await res.json().catch(() => ({}))) as { status?: string };
      friendBtnStatus = { ...friendBtnStatus, [targetId]: d.status === "accepted" ? "friends" : "sent" };
    } catch {
      friendBtnError = "Network error.";
      friendBtnStatus = { ...friendBtnStatus, [targetId]: "error" };
    }
  }

  // Economy status text
  const elapsedMin = $derived(projected.elapsedActiveMs / 60_000);
  const rentTaxRate = $derived(getRentTaxRate(gs.rules, elapsedMin));
  const salaryRemainingMs = $derived(Math.max(0, gs.rules.salaryStopMinutes * 60_000 - projected.elapsedActiveMs));
  const idleCountdownLabel = $derived.by(() => {
    const closeAt = room.idleCloseAtMs;
    if (!closeAt) return null;
    const leftSec = Math.max(0, Math.ceil((closeAt - nowMs) / 1000));
    const m = Math.floor(leftSec / 60);
    const s = leftSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  });

  // Hide landed-tile event lines (and dice_rolled while cubes are still mid-air!)
  const visibleEvents = $derived.by(() => {
    if (!motion.revealPending) return events;
    for (let i = events.length - 1; i >= 0; i--) {
      const t = events[i]!.type;
      if (t === "dice_rolled" || t === "reroll_used") {
        return motion.activeThrow && !motion.activeThrow.settled ? events.slice(0, i) : events.slice(0, i + 1);
      }
    }
    return events;
  });

  type UnifiedFeedItem =
    | {
        key: string;
        kind: "event";
        timestampMs: number;
        order: number;
        playerName: string | null;
        playerColor: string;
        playerInk: string;
        rest: string;
        eventType: GameEvent["type"];
      }
    | {
        key: string;
        kind: "chat";
        timestampMs: number;
        order: number;
        senderName: string;
        senderColor: string;
        senderInk: string;
        senderAvatarUrl: string | null;
        senderGlyph: string;
        text: string;
        system: boolean;
      };

  const seatById = $derived.by(() => {
    const map = new Map<
      string,
      { name: string; color: string; ink: string; avatarUrl: string | null; glyph: string }
    >();
    gs.players.forEach((p, idx) => {
      const tok = getSeatToken(seatColorIndexById[p.id] ?? idx);
      map.set(p.id, {
        name: p.name,
        color: tok.color,
        ink: tok.ink,
        avatarUrl: seatAvatarById[p.id] ?? null,
        glyph: tok.glyph,
      });
    });
    return map;
  });

  const unifiedFeed = $derived.by((): UnifiedFeedItem[] => {
    const items: UnifiedFeedItem[] = [];
    if (!chatOnly) {
      visibleEvents.forEach((ev, idx) => {
        const seat = ev.playerId ? seatById.get(ev.playerId) : undefined;
        let playerName: string | null = null;
        let rest = ev.message;
        if (seat && ev.message.startsWith(seat.name)) {
          playerName = seat.name;
          rest = ev.message.slice(seat.name.length);
        } else if (seat) {
          playerName = seat.name;
          rest = ` ${ev.message}`;
        }
        items.push({
          key: `ev-${ev.seq}`,
          kind: "event",
          timestampMs: ev.timestampMs,
          order: idx,
          playerName,
          playerColor: seat?.color ?? "#64748b",
          playerInk: seat?.ink ?? "#ffffff",
          rest,
          eventType: ev.type,
        });
      });
    }
    chat.forEach((msg, idx) => {
      if (chatOnly && msg.system) return;
      const seat = seatById.get(msg.senderId);
      items.push({
        key: `ch-${msg.id}`,
        kind: "chat",
        timestampMs: msg.timestampMs,
        order: 100_000 + idx,
        senderName: msg.senderName,
        senderColor: seat?.color ?? "#38bdf8",
        senderInk: seat?.ink ?? "#0f172a",
        senderAvatarUrl: seat?.avatarUrl ?? null,
        senderGlyph: seat?.glyph ?? msg.senderName.slice(0, 1).toUpperCase(),
        text: msg.text,
        system: Boolean(msg.system),
      });
    });
    items.sort((a, b) => a.timestampMs - b.timestampMs || a.order - b.order);
    return items.slice(-120);
  });

  // Auto-scroll both desktop & mobile unified feeds to newest item when entries arrive
  $effect(() => {
    const count = unifiedFeed.length;
    if (count >= 0 && (feedEl || mobileFeedEl)) {
      queueMicrotask(() => {
        if (feedEl) feedEl.scrollTop = feedEl.scrollHeight;
        if (mobileFeedEl) mobileFeedEl.scrollTop = mobileFeedEl.scrollHeight;
      });
    }
  });

  // Position a clicked property's DeedCard right next to its own tile inside the cavity!
  const deedAnchorClass = $derived.by(() => {
    if (overlay.kind !== "deed") return "";
    if (isMobius) return "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2";
    const c = getGridCoords(overlay.position);
    if (c.edge === "left") {
      const vert = c.row <= 4 ? "top-1.5" : c.row >= 8 ? "bottom-1.5" : "top-1/2 -translate-y-1/2";
      return `left-1.5 ${vert}`;
    }
    if (c.edge === "right") {
      const vert = c.row <= 4 ? "top-1.5" : c.row >= 8 ? "bottom-1.5" : "top-1/2 -translate-y-1/2";
      return `right-1.5 ${vert}`;
    }
    if (c.edge === "top") {
      const horiz = c.col <= 5 ? "left-1.5" : c.col >= 7 ? "right-1.5" : "left-1/2 -translate-x-1/2";
      return `top-1.5 ${horiz}`;
    }
    if (c.edge === "bottom") {
      const horiz = c.col <= 5 ? "left-1.5" : c.col >= 7 ? "right-1.5" : "left-1/2 -translate-x-1/2";
      return `bottom-1.5 ${horiz}`;
    }
    if (overlay.position === 0) return "left-1.5 top-1.5";
    if (overlay.position === 10) return "right-1.5 top-1.5";
    if (overlay.position === 20) return "bottom-1.5 right-1.5";
    return "bottom-1.5 left-1.5";
  });

  // Highlighted tiles on board (only revealed after dice+hop finish!)
  const highlightedPositions = $derived.by(() => {
    if (motion.revealPending) return [];
    if (gs.phase.kind === "mystery_choice" && gs.phase.playerId === viewerId) {
      return gs.phase.eligiblePositions;
    }
    if (gs.phase.kind === "speed_triple_choice" && gs.phase.playerId === viewerId) {
      return Array.from({ length: getBoardSizeFor(layout) }, (_, i) => i);
    }
    return [];
  });

  function closeOverlay(): void {
    overlay = { kind: "none" };
    mobileSheetOpen = false;
  }

  // Click/tap anywhere outside in-table popups (desktop utility popups + mobile/desktop DeedCard)
  // or press Escape to close them cleanly. Board tiles & right-rail buttons manage their own toggle/switch.
  $effect(() => {
    const hasOpenPopup = overlay.kind !== "none" && overlay.kind !== "trade";
    if (!hasOpenPopup) return;
    const onPointerDown = (e: PointerEvent) => {
      const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
      // On mobile, bottom sheets already have full-screen backdrops; handle the floating DeedCard here.
      if (!isDesktop && overlay.kind !== "deed") return;
      if (settingsOpen || playerMenuTarget || previewTarget) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-gm-popup]") || target.closest("[data-gm-keep-popup]")) return;
      closeOverlay();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (settingsOpen || playerMenuTarget || previewTarget) return;
      closeOverlay();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  });

  function openOverlay(next: CenterOverlay): void {
    const same = overlay.kind === next.kind && next.kind !== "deed" && next.kind !== "manage";
    if (same && mobileSheetOpen) {
      overlay = { kind: "none" };
      mobileSheetOpen = false;
      return;
    }
    overlay = same ? { kind: "none" } : next;
    mobileSheetOpen = !same;
  }

  function handleTileClick(pos: number): void {
    if (motion.revealPending) return;
    if (gs.phase.kind === "mystery_choice" && gs.phase.playerId === viewerId && gs.phase.eligiblePositions.includes(pos)) {
      onAction({ kind: "mystery_choice", position: pos });
      return;
    }
    if (gs.phase.kind === "speed_triple_choice" && gs.phase.playerId === viewerId) {
      onAction({ kind: "triple_choice", position: pos });
      return;
    }
    if (overlay.kind === "trade") {
      const prop = gs.properties[pos];
      if (prop?.ownerId === viewerId) {
        offerProps = offerProps.includes(pos) ? offerProps.filter((x) => x !== pos) : [...offerProps, pos];
        return;
      }
      if (prop?.ownerId && prop.ownerId !== viewerId) {
        if (tradeTargetId && tradeTargetId !== prop.ownerId) {
          tradeTargetId = prop.ownerId;
          requestProps = [pos];
        } else {
          tradeTargetId = prop.ownerId;
          requestProps = requestProps.includes(pos)
            ? requestProps.filter((x) => x !== pos)
            : [...requestProps, pos];
        }
        return;
      }
    }
    if (overlay.kind === "deed" && overlay.position === pos) {
      closeOverlay();
      return;
    }
    overlay = { kind: "deed", position: pos };
    mobileSheetOpen = true;
  }

  function tradeFromDeed(position: number, ownerId: string): void {
    if (ownerId === viewerId) {
      offerProps = [position];
      requestProps = [];
    } else {
      tradeTargetId = ownerId;
      offerProps = [];
      requestProps = [position];
    }
    tradeInitialTab = "build";
    overlay = { kind: "trade" };
    mobileSheetOpen = true;
  }

  function submitChat(e: SubmitEvent): void {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    onSendChat(text);
    chatInput = "";
  }

  async function copyRoomInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      copiedInvite = true;
      setTimeout(() => (copiedInvite = false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }
</script>

<!-- Floating Top-Right Gear Button on Desktop (mobile has its own integrated slim top control bar!) -->
<div class="fixed right-4 top-3 z-40 hidden items-center gap-1.5 lg:flex">
  <button
    type="button"
    aria-label="Game menu and settings"
    class="retro-shadow flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] border-2 border-line-strong bg-surface/98 text-foreground transition-colors hover:bg-surface-2"
    onclick={() => {
      settingsOpen = !settingsOpen;
      confirmCloseRoomArmed = false;
    }}
  >
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.68.26 1.15.9 1.15 1.63 0 .06 0 .12-.01.18A1.65 1.65 0 0 0 21 12a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51-1Z" />
    </svg>
  </button>
</div>

{#if settingsOpen}
  <div
    class="fixed inset-0 z-50 flex items-start justify-end bg-black/35 p-3 pt-14"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) settingsOpen = false;
    }}
  >
    <div class="gm-card-enter retro-shadow w-64 space-y-2.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-3.5 text-xs text-paper-ink">
      <div class="flex items-center justify-between border-b border-paper-rule pb-2">
        <div>
          <div class="font-mono text-[10px] font-extrabold uppercase tracking-wider opacity-70">Room #{room.code}</div>
          <div class="font-display text-base font-bold leading-tight">{gs.rules.mode.toUpperCase()} · Round {gs.round}</div>
        </div>
        <button type="button" class="flex h-7 w-7 items-center justify-center rounded border border-paper-rule font-bold" onclick={() => (settingsOpen = false)}>✕</button>
      </div>

      <div class="rounded border border-paper-rule bg-white/60 px-2.5 py-1.5 text-center font-mono text-[11px] font-bold tabular-nums">
        {#if projected.salaryActive}
          GO salary ends in {fmtClock(salaryRemainingMs)}
        {:else if gs.rules.rentTaxMode === "off"}
          Rent tax: OFF
        {:else}
          Rent tax: {Math.round(rentTaxRate * 100)}%
        {/if}
      </div>

      <!-- Mobile & desktop quick Spectators list inside Settings menu -->
      <div class="rounded border border-paper-rule bg-white/60 px-2.5 py-1.5">
        <div class="flex items-center justify-between font-mono text-[10px] font-extrabold uppercase tracking-wider opacity-75">
          <span>Spectators</span>
          <span>{room.spectators?.length ?? room.spectatorCount}</span>
        </div>
        {#if room.spectators && room.spectators.length > 0}
          <div class="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
            {#each room.spectators as spec (spec.id)}
              <span class="inline-flex items-center gap-1 rounded border border-paper-rule bg-white px-1.5 py-0.5 text-[10.5px] font-bold">
                {#if spec.avatarUrl}
                  <img src={spec.avatarUrl} alt="" class="h-3.5 w-3.5 rounded-full object-cover" />
                {/if}
                <span class="max-w-[6.5rem] truncate">{spec.name}</span>
              </span>
            {/each}
          </div>
        {:else}
          <div class="mt-0.5 text-[10.5px] opacity-60">None watching right now</div>
        {/if}
      </div>

      <button type="button" class="min-h-9 w-full rounded border-2 border-paper-ink bg-white font-bold hover:bg-paper-rule/30" onclick={copyRoomInvite}>
        {copiedInvite ? "Copied Invite Link!" : "Copy Invite Link"}
      </button>

      <div class="grid grid-cols-3 gap-1.5">
        <button type="button" class="min-h-9 rounded border-2 border-paper-rule bg-white text-[11px] font-bold" onclick={() => (sfxEnabled = !sfxEnabled)}>
          {sfxEnabled ? "SFX On" : "Muted"}
        </button>
        <button type="button" class="min-h-9 rounded border-2 border-paper-rule bg-white text-[11px] font-bold" onclick={cycleBoardEdition} title="Cycle board theme">
          {activeEditionLabel}
        </button>
        <button type="button" class="min-h-9 rounded border-2 border-paper-rule bg-white text-[11px] font-bold" onclick={toggleTheme}>
          {prefs.theme === "dark" ? "Dark" : "Light"}
        </button>
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        <button type="button" class="min-h-9 rounded border-2 border-paper-rule bg-white font-bold" onclick={() => { openOverlay({ kind: "rules" }); settingsOpen = false; }}>
          Rules
        </button>
        <button type="button" class="min-h-9 rounded border-2 border-paper-rule bg-white font-bold" onclick={() => { openOverlay({ kind: "log" }); settingsOpen = false; }}>
          Log ({events.length})
        </button>
      </div>

      {#if room.isDevSandbox}
        <button type="button" class="min-h-9 w-full rounded border-2 border-loss bg-loss/10 font-bold text-loss" onclick={() => { openOverlay({ kind: "sandbox" }); settingsOpen = false; }}>
          Sandbox God-Controls
        </button>
      {/if}

      {#if !isSpectator && !gs.paused && gs.phase.kind !== "game_over"}
        <button type="button" class="min-h-9 w-full rounded border-2 border-paper-ink bg-white font-bold" onclick={() => { onAction({ kind: "request_pause" }); settingsOpen = false; }}>
          ⏸ Request Pause
        </button>
      {/if}

      {#if !isSpectator && me && !me.bankrupt && gs.phase.kind !== "game_over"}
        <button type="button" class="min-h-9 w-full rounded border-2 border-loss bg-loss/10 font-bold text-loss" onclick={() => { openOverlay({ kind: "surrender" }); settingsOpen = false; }}>
          Surrender Match
        </button>
      {/if}

      {#if isHost}
        <button
          type="button"
          class="min-h-9 w-full rounded border-2 border-loss font-bold transition-colors {confirmCloseRoomArmed ? 'bg-loss text-white' : 'bg-loss/10 text-loss hover:bg-loss/20'}"
          onclick={() => {
            if (!confirmCloseRoomArmed) {
              confirmCloseRoomArmed = true;
              return;
            }
            confirmCloseRoomArmed = false;
            settingsOpen = false;
            onLobbyAction({ kind: "close_room" });
          }}
        >
          {confirmCloseRoomArmed ? "Confirm Disband Room" : "Close / Disband Room"}
        </button>
      {/if}

      <div class="grid grid-cols-2 gap-1.5 border-t border-paper-rule pt-2">
        <button type="button" class="min-h-9 rounded border border-paper-rule bg-white/70 font-bold" onclick={() => navigate("/games/monopoly")}>
          ← Lobby
        </button>
        <button type="button" class="min-h-9 rounded border border-paper-rule bg-white/70 font-bold" onclick={() => navigate("/")}>
          Home
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Full-Viewport Game Table: Mobile uses rock-solid 3-band flex (pinned top / scrolling board+chat / pinned bottom); Desktop uses dead-center 3-column layout via lg:contents! -->
<div class="mx-auto flex h-full w-full max-w-[1600px] flex-col overflow-hidden lg:h-dvh lg:flex-row lg:items-center lg:justify-center lg:gap-3 lg:px-4 lg:py-2">
  {#if idleCountdownLabel}
    <div
      class="shrink-0 bg-amber-100 px-3 py-1 text-center text-[11px] font-bold text-paper-ink lg:fixed lg:left-1/2 lg:top-2 lg:z-50 lg:flex lg:-translate-x-1/2 lg:items-center lg:gap-2 lg:rounded-full lg:border-2 lg:border-amber-500 lg:px-3.5 lg:text-xs lg:shadow-lg"
      role="alert"
    >
      <span>Room closing due to inactivity</span>
      <span class="ml-1.5 rounded bg-paper-ink px-1.5 py-0.5 font-mono text-[10.5px] font-black tabular-nums text-amber-300 lg:ml-0 lg:text-[11px]">
        {idleCountdownLabel}
      </span>
    </div>
  {/if}

  <!-- MOBILE BAND 1 (Pinned Top — compact, never scrolls off screen on phones!) -->
  <div class="flex shrink-0 flex-col gap-1 border-b border-line/60 bg-canvas px-1 pb-1 pt-1 sm:px-2 lg:contents">
  <!-- MOBILE TOP CONTROL BAR (status pill + spectators + pause + mute + gear) -->
  <div class="flex shrink-0 items-center gap-1 lg:hidden">
    <div class="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 font-mono text-[10.5px] font-bold tabular-nums">
      <span class="truncate">
        {#if projected.salaryActive}
          ⏳ GO ends {fmtClock(salaryRemainingMs)}
        {:else if gs.rules.rentTaxMode === "off"}
          Tax OFF · R{gs.round}
        {:else}
          Tax {Math.round(rentTaxRate * 100)}% · R{gs.round}
        {/if}
      </span>
      <span class="ml-auto shrink-0 text-[9px] uppercase tracking-wider text-muted">{gs.rules.mode}</span>
    </div>
    <button
      type="button"
      aria-label="Open spectators list"
      class="flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-1.5 font-mono text-[10px] font-bold text-foreground active:scale-95"
      onclick={() => (mobileSpectatorsOpen = true)}
      title="Spectators"
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span>{room.spectators?.length ?? room.spectatorCount}</span>
    </button>
    {#if !isSpectator && !gs.paused && gs.phase.kind !== "game_over"}
      <button
        type="button"
        aria-label="Request pause"
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-line-strong bg-surface text-foreground active:scale-95"
        onclick={() => onAction({ kind: "request_pause" })}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M9 5v14M15 5v14" />
        </svg>
      </button>
    {/if}
    <button
      type="button"
      aria-label={sfxEnabled ? "Mute sound" : "Unmute sound"}
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-line-strong bg-surface text-foreground active:scale-95"
      onclick={() => (sfxEnabled = !sfxEnabled)}
    >
      {#if sfxEnabled}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        </svg>
      {:else}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="m22 9-6 6M16 9l6 6" />
        </svg>
      {/if}
    </button>
    <button
      type="button"
      aria-label="Game menu and settings"
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-line-strong bg-surface text-foreground active:scale-95"
      onclick={() => {
      settingsOpen = !settingsOpen;
      confirmCloseRoomArmed = false;
    }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.68.26 1.15.9 1.15 1.63 0 .06 0 .12-.01.18A1.65 1.65 0 0 0 21 12a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51-1Z" />
      </svg>
    </button>
  </div>

  <!-- LEFT RAIL: Compact player cards + economy chip (sleek horizontal strip on mobile, vertical rail on desktop!) -->
  <aside class="flex w-full shrink-0 flex-col gap-1 lg:max-h-full lg:w-52 lg:overflow-y-auto xl:w-56">
    <!-- Mobile compact horizontal player strip (hidden scrollbar!) / Desktop vertical cards -->
    <div class="gm-no-scrollbar flex gap-1 overflow-x-auto lg:flex-col lg:gap-2 lg:overflow-visible">
      {#each playerCards as { p, tok, avatarUrl, isActive, propCount, timerLeft } (p.id)}
        <button
          type="button"
          disabled={p.isBot}
          onclick={() => openPlayerMenu(p, tok.color, tok.glyph)}
          class="relative min-w-[6.75rem] flex-1 overflow-hidden rounded-[var(--radius-control)] border-2 bg-surface px-1.5 pb-1 pt-1.5 text-left transition-colors lg:min-w-0 lg:flex-none lg:p-2.5 {p.isBot
            ? 'cursor-default'
            : 'cursor-pointer hover:bg-surface-2/90'} {isActive
            ? 'border-accent ring-1 ring-accent'
            : 'border-line-strong'} {p.bankrupt ? 'opacity-45 grayscale' : ''} {motion.cardFlash[p.id]?.tone === 'gain'
            ? 'gm-flash-gain'
            : motion.cardFlash[p.id]?.tone === 'loss'
              ? 'gm-flash-loss'
              : ''}"
        >
          <!-- Bold top seat color accent bar (instant turn & color identity on phone!) -->
          <span
            class="absolute inset-x-0 top-0 h-[2.5px] lg:h-[3px]"
            style="background: {tok.color};"
            aria-hidden="true"
          ></span>
          {#if motion.cashFloats[p.id]?.length}
            <div class="pointer-events-none absolute right-1 top-0.5 z-20 flex flex-col items-end gap-0.5 lg:-top-2">
              {#each motion.cashFloats[p.id]! as f (f.id)}
                <span
                  class="gm-cash-float rounded border border-white/60 px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none shadow-sm tabular-nums {f.tone ===
                  'gain'
                    ? 'bg-gain text-white'
                    : f.tone === 'loss'
                      ? 'bg-loss text-white'
                      : 'bg-amber-300 text-paper-ink'}"
                >
                  {f.label}
                </span>
              {/each}
            </div>
          {/if}

          <div class="flex items-center justify-between gap-1 lg:gap-1.5">
            <div class="flex min-w-0 items-center gap-1 lg:gap-1.5">
              <span
                class="flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white text-[8.5px] font-bold lg:h-5 lg:w-5 lg:text-[10px]"
                style="background: {tok.color}; color: {tok.ink};"
              >
                {#if avatarUrl}
                  <img src={avatarUrl} alt={p.name} class="h-full w-full object-cover" />
                {:else}
                  {tok.glyph}
                {/if}
              </span>
              <span class="truncate text-[11px] font-bold leading-tight lg:text-xs">{p.name}</span>
            </div>
            {#if p.id === viewerId}
              <span class="hidden rounded bg-surface-2 px-1 py-0.5 font-mono text-[8.5px] font-bold text-muted sm:inline">YOU</span>
            {:else if p.isBot}
              <span class="hidden rounded bg-surface-2 px-1 py-0.5 font-mono text-[8.5px] font-bold text-muted sm:inline">BOT</span>
            {/if}
          </div>

          <div class="mt-0.5 flex items-baseline justify-between gap-1 font-mono tabular-nums lg:mt-1 lg:gap-2">
            <span class="text-[11.5px] font-extrabold leading-tight lg:text-sm">{p.bankrupt ? "OUT" : fmtCash(p.cash)}</span>
            <span class="flex items-center gap-1 text-[9.5px] text-muted lg:text-[10px]">
              {#if p.rerollCharges > 0}
                <span class="font-bold text-amber-400" title="Reroll Charge ready">⚡</span>
              {/if}
              <span>{propCount}p</span>
              {#if timerLeft !== null}
                <span class="font-bold {timerLeft < 15000 ? 'text-loss' : 'text-foreground'}">
                  {Math.ceil(timerLeft / 1000)}s
                </span>
              {/if}
            </span>
          </div>

          {#if p.inJail || p.consecutiveTimeouts > 0 || p.team !== null}
            <div class="mt-1 flex flex-wrap gap-1 font-mono text-[9px] font-bold uppercase">
              {#if p.inJail}<span class="rounded bg-amber-500/20 px-1 text-amber-400">Jail</span>{/if}
              {#if p.consecutiveTimeouts > 0}
                <span class="rounded bg-loss/20 px-1 text-loss">Miss {p.consecutiveTimeouts}/{gs.rules.maxConsecutiveTimeouts}</span>
              {/if}
              {#if p.team !== null}
                <span class="rounded bg-surface-2 px-1 text-muted">Team {p.team === 0 ? "A" : "B"}</span>
              {/if}
            </div>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Mobile pause vote alert -->
    {#if gs.pauseVote}
      <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 border-amber-400 bg-amber-100 px-3 py-1.5 text-xs font-bold text-paper-ink lg:hidden">
        <span>Pause vote ({gs.pauseVote.approvals.length} approved)</span>
        {#if !isSpectator && !gs.pauseVote.approvals.includes(viewerId)}
          <div class="flex gap-1.5">
            <button type="button" class="min-h-8 rounded bg-gain px-2.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: true })}>Yes</button>
            <button type="button" class="min-h-8 rounded bg-loss px-2.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: false })}>No</button>
          </div>
        {/if}
      </div>
    {/if}

    <!-- Desktop slim economy badge (other utility controls live cleanly in the Gear menu!) -->
    <div class="hidden rounded-[var(--radius-control)] border-2 border-line bg-surface px-3 py-2 text-center font-mono text-[11px] lg:block">
      <div class="font-bold uppercase tracking-wider text-muted">{gs.rules.mode} · Round {gs.round}</div>
      <div class="mt-0.5 font-bold tabular-nums">
        {#if projected.salaryActive}
          GO ends {fmtClock(salaryRemainingMs)}
        {:else if gs.rules.rentTaxMode === "off"}
          Rent tax: OFF
        {:else}
          Rent tax: {Math.round(rentTaxRate * 100)}%
        {/if}
      </div>
    </div>

    <!-- Desktop Separate Spectators List -->
    <div class="hidden rounded-[var(--radius-control)] border-2 border-line bg-surface px-3 py-2 lg:block">
      <div class="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
        <span>Spectators</span>
        <span class="text-foreground">{room.spectators?.length ?? room.spectatorCount}</span>
      </div>
      {#if !room.spectators || room.spectators.length === 0}
        <div class="mt-1 text-[11px] text-muted">None watching</div>
      {:else}
        <div class="mt-1.5 max-h-28 space-y-1 overflow-y-auto">
          {#each room.spectators as spec (spec.id)}
            <div class="flex items-center gap-1.5 rounded bg-surface-2/70 px-1.5 py-1 text-[11px] font-bold">
              <span class="flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface text-[8.5px]">
                {#if spec.avatarUrl}
                  <img src={spec.avatarUrl} alt="" class="h-full w-full object-cover" />
                {:else}
                  {spec.name.slice(0, 1).toUpperCase()}
                {/if}
              </span>
              <span class="truncate">{spec.name}</span>
              {#if spec.id === viewerId}
                <span class="ml-auto font-mono text-[8.5px] uppercase text-muted">You</span>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </aside>
  </div>

  <!-- MOBILE BAND 2 (Board + Chat: fills 100% remaining height with zero horizontal overflow & chat input visible at 360×660!) -->
  <div class="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-contain px-1 py-1 sm:px-2 lg:contents">
  <!-- CENTER: GIANT Board (Classic 11×11 or Zone-Streaming Möbius Citadel) + Non-overlapping Center Stage + 3D Thrown Dice -->
  <section class="w-full shrink-0 lg:flex-1 lg:max-w-[min(calc(100dvh-1rem),56rem)] xl:max-w-[min(calc(100dvh-1rem),62rem)]">
    {#snippet boardCenter()}
        <!-- TRUE 3D THROWN DICE OVERLAY (covers center while rolling; tap to skip!) -->
        {#if motion.activeThrow}
          {#key motion.activeThrow.id}
            <button
              type="button"
              class="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/62"
              onclick={() => motion.skipReveal()}
              title="Tap to skip animation"
            >
              <div class="relative z-20 mb-2 rounded border border-white/25 bg-black/75 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white sm:text-xs">
                {motion.activeThrow.rollerName} rolling{motion.activeThrow.roll.diceCount && motion.activeThrow.roll.diceCount >= 3 ? ` ${motion.activeThrow.roll.diceCount}d6` : ""}…
              </div>
              <div class="relative z-10 flex flex-wrap items-center justify-center gap-4 py-3 sm:gap-6">
                <Dice3D value={motion.activeThrow.roll.die1} size={motion.activeThrow.roll.extraDice?.length ? 46 : 54} rolling={true} variant={0} />
                <Dice3D value={motion.activeThrow.roll.die2} size={motion.activeThrow.roll.extraDice?.length ? 46 : 54} rolling={true} variant={1} />
                {#if motion.activeThrow.roll.extraDice?.length}
                  {#each motion.activeThrow.roll.extraDice as extraDie, eIdx (`throw-ex-${eIdx}`)}
                    <Dice3D value={extraDie} size={46} rolling={true} variant={eIdx + 2} />
                  {/each}
                {/if}
                {#if motion.activeThrow.roll.speedDie}
                  <Dice3D value={motion.activeThrow.roll.speedDie} speed size={54} rolling={true} variant={2} />
                {/if}
              </div>
              <div class="relative z-20 mt-2 h-6 font-mono text-sm font-black tracking-wider text-amber-300">
                {#if motion.activeThrow.settled}
                  {motion.activeThrow.roll.die1} + {motion.activeThrow.roll.die2}{motion.activeThrow.roll.extraDice?.length ? ` + ${motion.activeThrow.roll.extraDice.join(" + ")}` : ""} = {motion.activeThrow.roll.total}
                  {motion.activeThrow.roll.isQuad
                    ? " · QUAD BREAK!"
                    : motion.activeThrow.roll.isTriple
                      ? " · TRIPLE!"
                      : motion.activeThrow.roll.isDoubles
                        ? " · DOUBLES!"
                        : ""}
                {/if}
              </div>
            </button>
          {/key}
        {/if}

        <!-- Public Drama Banner Ribbon -->
        {#if motion.banner}
          {#key motion.banner.id}
            <div class="pointer-events-none absolute inset-x-3 top-2 z-30 flex justify-center">
              <div
                class="gm-toast-pop rounded-[var(--radius-control)] border-2 border-paper-ink px-3 py-1 text-center shadow-lg {motion
                  .banner.tone === 'gold'
                  ? 'bg-amber-300 text-paper-ink'
                  : motion.banner.tone === 'gain'
                    ? 'bg-gain text-white'
                    : motion.banner.tone === 'loss'
                      ? 'bg-loss text-white'
                      : 'bg-accent text-accent-ink'}"
              >
                <div class="font-display text-xs font-extrabold uppercase tracking-wide sm:text-sm">
                  {motion.banner.text}
                </div>
                {#if motion.banner.sub}
                  <div class="font-mono text-[9px] font-bold opacity-90 sm:text-[10px]">
                    {motion.banner.sub}
                  </div>
                {/if}
              </div>
            </div>
          {/key}
        {/if}

        <!-- Desktop embedded unified Chat + Events center stage (matches reference!) -->
        <div class="relative hidden h-full flex-col overflow-hidden bg-[#10131d] lg:flex">
          <!-- Main cavity area above bottom chat bar -->
          <div class="relative min-h-0 flex-1 overflow-hidden">
            <!-- Top-right "Chat only" toggle pill -->
            <button
              type="button"
              class="absolute right-2.5 top-2 z-20 flex items-center gap-1 rounded-[var(--radius-control)] border px-2 py-1 font-mono text-[10px] font-bold transition-colors {chatOnly
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-white/25 bg-[#161b29]/90 text-white/85 hover:border-white/50 hover:text-white'}"
              onclick={() => (chatOnly = !chatOnly)}
              title={chatOnly ? "Show events and chat" : "Show chat messages only"}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>{chatOnly ? "All feed" : "Chat only"}</span>
            </button>

            <!-- Scrollable unified chronological events + chat feed filling the ENTIRE cavity -->
            <div
              bind:this={feedEl}
              class="h-full space-y-2 overflow-y-auto px-3.5 pb-4 pt-3 pr-24 text-[14.5px] leading-[1.45] text-slate-200"
            >
              {#if unifiedFeed.length === 0}
                <div class="flex h-full items-start justify-center pt-2 text-[14px] text-white/45">
                  {chatOnly ? "No chat messages yet — say hi below!" : "Game events & chat will appear here"}
                </div>
              {:else}
                {#each unifiedFeed as item (item.key)}
                  {#if item.kind === "event"}
                    <div
                      class="flex flex-wrap items-center gap-x-2 gap-y-0.5 break-words rounded-[5px] px-2 py-1"
                      style={item.playerName
                        ? `background: color-mix(in srgb, ${item.playerColor} 8%, transparent);`
                        : ""}
                    >
                      {#if item.playerName}
                        <span
                          class="inline-flex shrink-0 items-center rounded-[5px] px-2 py-0.5 text-[13px] font-extrabold leading-tight shadow-sm"
                          style="background: color-mix(in srgb, {item.playerColor} 26%, #181d2b); color: color-mix(in srgb, {item.playerColor} 78%, white); border: 1px solid color-mix(in srgb, {item.playerColor} 42%, transparent);"
                        >
                          {item.playerName}
                        </span>
                      {/if}
                      <span
                        class={item.eventType === "set_bonus_awarded" || item.eventType === "chance_drawn"
                          ? "font-semibold text-amber-200"
                          : item.eventType === "property_bought" || item.eventType === "auction_won"
                            ? "text-slate-100"
                            : item.playerName
                              ? "text-slate-200"
                              : "text-slate-400"}
                      >
                        {item.rest.trimStart()}
                      </span>
                    </div>
                  {:else if item.system}
                    <div class="rounded-[5px] bg-white/[0.06] px-2.5 py-1 text-[13px] italic text-slate-300">
                      {item.text}
                    </div>
                  {:else}
                    <div
                      class="flex items-start gap-2 rounded-[6px] border border-white/10 border-l-[3px] px-2.5 py-1.5 text-white shadow-sm"
                      style="border-left-color: {item.senderColor}; background: color-mix(in srgb, {item.senderColor} 11%, rgba(255,255,255,0.05));"
                    >
                      <span
                        class="mt-[1px] flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/40 text-[11px] font-bold shadow-sm"
                        style="background: {item.senderColor}; color: {item.senderInk};"
                        aria-hidden="true"
                      >
                        {#if item.senderAvatarUrl}
                          <img src={item.senderAvatarUrl} alt="" class="h-full w-full object-cover" />
                        {:else}
                          {item.senderGlyph}
                        {/if}
                      </span>
                      <div class="min-w-0 flex-1 break-words">
                        <span
                          class="mr-1.5 inline-flex shrink-0 items-center rounded-[5px] px-2 py-[1px] align-baseline text-[13px] font-extrabold leading-tight"
                          style="background: color-mix(in srgb, {item.senderColor} 32%, #181d2b); color: color-mix(in srgb, {item.senderColor} 82%, white); border: 1px solid color-mix(in srgb, {item.senderColor} 50%, transparent);"
                        >
                          {item.senderName}
                        </span>
                        <span class="mr-1 font-bold text-white/60">:</span>
                        <span class="text-[14.5px] font-medium text-white/95">{item.text}</span>
                      </div>
                    </div>
                  {/if}
                {/each}
              {/if}
            </div>

            <!-- Centered PhaseCard (ONLY shown when this viewer needs to act or participate; other events stay in chat!) -->
            {#if (overlay.kind === "none" || overlay.kind === "deed") && (motion.revealPending || gs.phase.kind === "game_over" || shouldShowPhaseCard)}
              <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-3">
                <div class="pointer-events-auto flex max-h-full w-full items-center justify-center">
                  {#if motion.revealPending}
                    <div class="flex flex-col items-center gap-2 rounded-[var(--radius-control)] border border-white/15 bg-black/78 px-5 py-3 text-center text-white/95">
                      <div class="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                        {motion.activeThrow && !motion.activeThrow.settled ? "Rolling…" : "Moving…"}
                      </div>
                      {#if gs.lastRoll && (!motion.activeThrow || motion.activeThrow.settled)}
                        <div class="font-mono text-sm font-bold opacity-85">Rolled {gs.lastRoll.total}</div>
                      {/if}
                    </div>
                  {:else if gs.phase.kind === "game_over"}
                    <div class="retro-shadow flex flex-col items-center gap-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-center text-paper-ink">
                      <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-gain">Match Complete</div>
                      <h3 class="font-display text-2xl font-bold">Game Over</h3>
                      <button
                        type="button"
                        class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper"
                        onclick={() => (winDismissed = false)}
                      >
                        View Full Results
                      </button>
                    </div>
                  {:else}
                    <PhaseCard
                      state={gs}
                      {viewerId}
                      {isSpectator}
                      {isHost}
                      {nowMs}
                      lastRevealedCard={projected.lastRevealedCard}
                      publicAuctionView={projected.auctionView}
                      publicSealedAuctionView={projected.sealedAuctionView}
                      diceRolling={motion.diceRolling}
                      diceSettleKey={motion.diceSettleKey}
                      {onAction}
                      {onLobbyAction}
                      onOpenManage={(tab) => (overlay = { kind: "manage", tab })}
                    />
                  {/if}
                </div>
              </div>
            {/if}

            <!-- Edge-Anchored DeedCard (opens RIGHT NEXT to the clicked property tile!) -->
            {#if overlay.kind === "deed"}
              {#key `deed-${overlay.position}`}
                <div
                  data-gm-popup="true"
                  class="gm-card-enter pointer-events-auto absolute z-30 flex max-h-[calc(100%-0.75rem)] w-[17.25rem] max-w-[calc(100%-0.75rem)] {deedAnchorClass}"
                >
                  <DeedCard
                    space={getSpaceByPos(overlay.position, layout)}
                    edition={activeEdition}
                    properties={gs.properties}
                    players={gs.players}
                    rules={gs.rules}
                    {viewerId}
                    {seatColorIndexById}
                    {isSpectator}
                    canBuild={projected.eligibility.upgradablePositions.includes(overlay.position)}
                    canSell={projected.eligibility.sellablePositions.includes(overlay.position)}
                    canMortgage={projected.eligibility.mortgageablePositions.includes(overlay.position)}
                    canUnmortgage={projected.eligibility.unmortgageablePositions.includes(overlay.position)}
                    {onAction}
                    onTradeProperty={tradeFromDeed}
                    onClose={closeOverlay}
                  />
                </div>
              {/key}
            {:else if overlay.kind !== "none" && overlay.kind !== "trade"}
              <!-- Compact Centered Utility Popups (leave unified feed visible around them!) -->
              <div class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-2.5">
                {#if overlay.kind === "properties"}
                  <div data-gm-popup="true" class="gm-card-enter pointer-events-auto flex max-h-[92%] w-full max-w-[28rem] flex-col">
                    <PropertiesPanel
                      {viewerId}
                      properties={gs.properties}
                      {layout}
                      onInspect={(pos) => (overlay = { kind: "deed", position: pos })}
                      onClose={closeOverlay}
                    />
                  </div>
                {:else if overlay.kind === "manage"}
                  <div data-gm-popup="true" class="gm-card-enter pointer-events-auto flex max-h-[92%] w-full max-w-[28rem] flex-col">
                    <ManagePanel
                      initialTab={overlay.tab}
                      {viewerId}
                      properties={gs.properties}
                      rules={gs.rules}
                      upgradablePositions={projected.eligibility.upgradablePositions}
                      sellablePositions={projected.eligibility.sellablePositions}
                      mortgageablePositions={projected.eligibility.mortgageablePositions}
                      unmortgageablePositions={projected.eligibility.unmortgageablePositions}
                      debt={myDebtInfo}
                      {onAction}
                      onClose={closeOverlay}
                    />
                  </div>
                {:else if overlay.kind === "surrender"}
                  <div data-gm-popup="true" class="gm-card-enter retro-shadow pointer-events-auto flex w-full max-w-sm flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-center text-paper-ink">
                    <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-loss">Forfeit</div>
                    <h3 class="font-display text-xl font-bold text-loss">Surrender Match?</h3>
                    <p class="text-xs opacity-80">You'll go bankrupt immediately and forfeit remaining turns.</p>
                    <div class="flex gap-2">
                      <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss px-4 text-xs font-bold text-white" onclick={() => { onAction({ kind: "surrender" }); closeOverlay(); }}>Confirm Surrender</button>
                      <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-4 text-xs font-bold" onclick={closeOverlay}>Cancel</button>
                    </div>
                  </div>
                {:else if overlay.kind === "rules"}
                  <div data-gm-popup="true" class="gm-card-enter pointer-events-auto flex max-h-[92%] w-full max-w-[28rem] flex-col">
                    <RulesPanel rules={gs.rules} onClose={closeOverlay} />
                  </div>
                {:else if overlay.kind === "log"}
                  <div
                    data-gm-popup="true"
                    class="gm-card-enter retro-shadow pointer-events-auto flex max-h-[92%] w-full max-w-[28.5rem] flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink"
                  >
                    <div class="flex shrink-0 items-center justify-between gap-3 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
                      <div>
                        <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">Match Feed</div>
                        <h3 class="font-display text-lg font-bold leading-tight">Full History</h3>
                      </div>
                      <button
                        type="button"
                        aria-label="Close history"
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-xs font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
                        onclick={closeOverlay}
                      >
                        ✕
                      </button>
                    </div>
                    <div class="flex-1 space-y-1.5 overflow-y-auto p-3 text-[12.5px]">
                      {#each visibleEvents.slice(-60).reverse() as ev (ev.seq)}
                        <div class="border-b border-paper-rule/50 pb-1">{ev.message}</div>
                      {/each}
                    </div>
                  </div>
                {:else if overlay.kind === "sandbox" && room.isDevSandbox}
                  <div
                    data-gm-popup="true"
                    class="gm-card-enter retro-shadow pointer-events-auto flex max-h-[92%] w-full max-w-[27.5rem] flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink"
                  >
                    <div class="flex items-center justify-between border-b-2 border-paper-ink bg-paper px-4 py-2.5">
                      <div>
                        <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-loss">Developer Tools</div>
                        <h3 class="font-display text-base font-bold text-paper-ink">Sandbox God-Controls</h3>
                      </div>
                      <button
                        type="button"
                        aria-label="Close sandbox controls"
                        class="flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-xs font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
                        onclick={closeOverlay}
                      >
                        ✕
                      </button>
                    </div>
                    <div class="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
                      <div class="flex gap-1.5">
                        <div class="min-w-0 flex-1">
                          <CustomSelect
                            label="Mystery Card"
                            fullWidth
                            compact
                            bind:value={sbCardId}
                            options={Object.values(CHANCE_CARDS).map((c) => ({ value: c.id, label: c.title }))}
                          />
                        </div>
                        <button type="button" class="min-h-8 shrink-0 rounded border border-paper-ink bg-paper-ink px-2.5 font-bold text-paper" onclick={() => onSandboxAction({ cmd: "force_mystery", cardId: sbCardId })}>Stack Top</button>
                      </div>
                      <div class="flex gap-1.5">
                        <input type="number" bind:value={sbCash} class="min-h-8 flex-1 rounded border border-paper-ink bg-white px-2 font-mono text-xs" />
                        <button type="button" class="min-h-8 rounded border border-paper-ink bg-gain px-2.5 font-bold text-white" onclick={() => onSandboxAction({ cmd: "set_cash", playerId: projected.currentPlayerId, cash: Number(sbCash) })}>Set Cash</button>
                      </div>
                      <div class="flex gap-1.5">
                        <input type="number" min="0" max={isMobius ? 63 : 39} bind:value={sbTile} class="min-h-8 w-16 rounded border border-paper-ink bg-white px-2 font-mono text-xs" />
                        <button type="button" class="min-h-8 flex-1 rounded border border-paper-ink bg-accent px-2.5 font-bold text-accent-ink" onclick={() => onSandboxAction({ cmd: "teleport", playerId: projected.currentPlayerId, position: Number(sbTile) })}>Teleport Current</button>
                      </div>
                      <div class="grid grid-cols-2 gap-1.5">
                        <button type="button" class="min-h-8 rounded border border-paper-ink bg-amber-300 font-bold" onclick={() => onSandboxAction({ cmd: "grant_reroll", playerId: projected.currentPlayerId })}>Give ⚡ Reroll</button>
                        <button type="button" class="min-h-8 rounded border border-paper-ink bg-white font-bold" onclick={() => onSandboxAction({ cmd: "end_go_salary" })}>End GO Salary</button>
                      </div>
                    </div>
                  </div>
                {/if}
              </div>
            {/if}
          </div>

          <!-- Pause vote alert bar (slim, above chat bar) -->
          {#if gs.pauseVote}
            <div class="flex shrink-0 items-center justify-between gap-2 border-t border-amber-400/60 bg-amber-100 px-3 py-1.5 text-xs font-bold text-paper-ink">
              <span>Pause vote ({gs.pauseVote.approvals.length} approved)</span>
              {#if !isSpectator && !gs.pauseVote.approvals.includes(viewerId)}
                <div class="flex gap-1.5">
                  <button type="button" class="rounded bg-gain px-2 py-0.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: true })}>Yes</button>
                  <button type="button" class="rounded bg-loss px-2 py-0.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: false })}>No</button>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Bottom anchored chat input bar (NEVER covered!) -->
          <form class="relative z-30 flex shrink-0 gap-2 border-t border-white/10 bg-[#0b0e16] px-2.5 py-2" onsubmit={submitChat}>
            <input
              type="text"
              maxlength="300"
              placeholder="Type a message..."
              bind:value={chatInput}
              class="min-h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-white/20 bg-[#141824] px-3 text-sm text-white placeholder:text-white/45 focus-visible:border-accent focus-visible:outline-none"
            />
            <button
              type="submit"
              class="min-h-10 shrink-0 rounded-[var(--radius-control)] border border-white/20 bg-paper px-4 text-sm font-bold text-paper-ink transition-opacity hover:opacity-90"
            >
              Send
            </button>
          </form>
        </div>

        <!-- Mobile interactive board cavity (live compact PhaseCard!) -->
        <div class="relative flex h-full w-full flex-col items-center justify-center p-1.5 lg:hidden">
          {#if motion.revealPending}
            <div class="flex flex-col items-center gap-1.5 rounded-[var(--radius-control)] border border-white/15 bg-black/65 px-4 py-2.5 text-center text-white/95">
              <div class="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                {motion.activeThrow && !motion.activeThrow.settled ? "Rolling…" : "Moving…"}
              </div>
              {#if gs.lastRoll && (!motion.activeThrow || motion.activeThrow.settled)}
                <div class="font-mono text-xs font-bold opacity-85">Rolled {gs.lastRoll.total}</div>
              {/if}
            </div>
          {:else if shouldShowPhaseCard}
            <div class="flex max-h-full w-full flex-col items-center justify-center gap-1.5">
              {#if gs.lastRoll && (gs.phase.kind === "pre_roll" || gs.phase.kind === "post_roll" || gs.phase.kind === "jail_turn") && !motion.activeThrow}
                <div class="flex items-center justify-center gap-1.5">
                  <Dice3D value={gs.lastRoll.die1} size={24} rolling={false} variant={0} />
                  <Dice3D value={gs.lastRoll.die2} size={24} rolling={false} variant={1} />
                  {#if gs.lastRoll.extraDice?.length}
                    {#each gs.lastRoll.extraDice as extraDie, eIdx (`m-ex-${eIdx}`)}
                      <Dice3D value={extraDie} size={24} rolling={false} variant={eIdx + 2} />
                    {/each}
                  {/if}
                  {#if gs.lastRoll.speedDie}
                    <Dice3D value={gs.lastRoll.speedDie} speed size={24} rolling={false} variant={2} />
                  {/if}
                </div>
              {/if}
              <PhaseCard
                state={gs}
                {viewerId}
                {isSpectator}
                {isHost}
                {nowMs}
                lastRevealedCard={projected.lastRevealedCard}
                publicAuctionView={projected.auctionView}
                publicSealedAuctionView={projected.sealedAuctionView}
                diceRolling={motion.diceRolling}
                diceSettleKey={motion.diceSettleKey}
                compact={true}
                {onAction}
                {onLobbyAction}
                onOpenManage={(tab) => {
                  overlay = { kind: "manage", tab };
                  mobileSheetOpen = true;
                }}
              />
            </div>
          {:else}
            <div class="flex flex-col items-center justify-center gap-2">
              {#if gs.lastRoll && !motion.activeThrow}
                <div class="flex items-center justify-center gap-1.5">
                  <Dice3D value={gs.lastRoll.die1} size={26} rolling={false} variant={0} />
                  <Dice3D value={gs.lastRoll.die2} size={26} rolling={false} variant={1} />
                  {#if gs.lastRoll.extraDice?.length}
                    {#each gs.lastRoll.extraDice as extraDie, eIdx (`mw-ex-${eIdx}`)}
                      <Dice3D value={extraDie} size={26} rolling={false} variant={eIdx + 2} />
                    {/each}
                  {/if}
                  {#if gs.lastRoll.speedDie}
                    <Dice3D value={gs.lastRoll.speedDie} speed size={26} rolling={false} variant={2} />
                  {/if}
                </div>
              {/if}
              <div class="rounded-full border border-white/15 bg-black/55 px-3 py-1 font-mono text-[10px] font-bold text-white/85">
                {gs.players[gs.currentPlayerIndex]?.name ?? "Opponent"}'s turn
              </div>
            </div>
          {/if}
        </div>
    {/snippet}

    {#if isMobius}
      <MobiusBoard
        players={gs.players}
        properties={gs.properties}
        currentPlayerId={projected.currentPlayerId}
        unlockedRings={gs.unlockedRings ?? 1}
        diceEra={gs.diceEra ?? 1}
        bind:peekRing={mobiusPeekRing}
        {seatColorIndexById}
        {highlightedPositions}
        selectedPositions={[...offerProps, ...requestProps]}
        visualPositions={motion.visualPositions}
        moveStepMs={motion.moveStepMs}
        hopTicks={motion.hopTicks}
        tileFx={motion.tileFx}
        shaking={motion.boardShaking}
        onTileClick={handleTileClick}
        center={boardCenter}
      />
    {:else}
      <MonopolyBoard
        players={gs.players}
        properties={gs.properties}
        currentPlayerId={projected.currentPlayerId}
        edition={activeEdition}
        {seatColorIndexById}
        {highlightedPositions}
        selectedPositions={[...offerProps, ...requestProps]}
        visualPositions={motion.visualPositions}
        moveStepMs={motion.moveStepMs}
        hopTicks={motion.hopTicks}
        tileFx={motion.tileFx}
        shaking={motion.boardShaking}
        onTileClick={handleTileClick}
        center={boardCenter}
      />
    {/if}
  </section>

  <!-- MOBILE FULL-HEIGHT UNIFIED CHAT + GAME EVENTS FEED (sized so header + messages + input fit cleanly on 360×660!) -->
  <div class="relative flex min-h-[9.5rem] w-full flex-1 flex-col overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface lg:hidden">
    <!-- Slim header bar keeps toggle button from overlapping messages -->
    <div class="flex shrink-0 items-center justify-between border-b border-line bg-surface-2/50 px-2 py-0.5">
      <span class="font-mono text-[9px] font-bold uppercase tracking-wider text-muted">
        {chatOnly ? "Chat only" : "Chat & Events"}
      </span>
      <button
        type="button"
        class="flex items-center gap-1 rounded-[var(--radius-control)] border px-1.5 py-0.5 font-mono text-[9px] font-bold transition-colors {chatOnly
          ? 'border-accent bg-accent text-accent-ink'
          : 'border-line-strong bg-surface text-foreground'}"
        onclick={() => (chatOnly = !chatOnly)}
      >
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>{chatOnly ? "All feed" : "Chat only"}</span>
      </button>
    </div>

    <div
      bind:this={mobileFeedEl}
      class="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 py-1.5 text-[12.5px] leading-[1.35]"
    >
      {#if unifiedFeed.length === 0}
        <div class="flex h-full items-center justify-center text-[13px] text-muted">
          {chatOnly ? "No chat messages yet — say hi below!" : "Game events & chat will appear here"}
        </div>
      {:else}
        {#each unifiedFeed as item (item.key)}
          {#if item.kind === "event"}
            <div
              class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words rounded-[5px] px-1.5 py-0.5"
              style={item.playerName
                ? `background: color-mix(in srgb, ${item.playerColor} 8%, transparent);`
                : ""}
            >
              {#if item.playerName}
                <span
                  class="inline-flex shrink-0 items-center rounded-[4px] px-1.5 py-[1px] text-[12px] font-extrabold leading-tight"
                  style="background: color-mix(in srgb, {item.playerColor} 22%, transparent); color: {item.playerColor}; border: 1px solid color-mix(in srgb, {item.playerColor} 40%, transparent);"
                >
                  {item.playerName}
                </span>
              {/if}
              <span
                class={item.eventType === "set_bonus_awarded" || item.eventType === "chance_drawn"
                  ? "font-semibold text-amber-500"
                  : item.playerName
                    ? "text-foreground/95"
                    : "text-muted"}
              >
                {item.rest.trimStart()}
              </span>
            </div>
          {:else if item.system}
            <div class="rounded-[5px] bg-surface-2 px-2 py-1 text-[12px] italic text-muted">
              {item.text}
            </div>
          {:else}
            <div
              class="flex items-start gap-2 rounded-[6px] border border-line border-l-[3px] px-2 py-1.5 text-foreground"
              style="border-left-color: {item.senderColor}; background: color-mix(in srgb, {item.senderColor} 10%, var(--color-surface-2, rgba(128,128,128,0.08)));"
            >
              <span
                class="mt-[1px] flex h-5.5 w-5.5 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong text-[10px] font-bold"
                style="background: {item.senderColor}; color: {item.senderInk};"
                aria-hidden="true"
              >
                {#if item.senderAvatarUrl}
                  <img src={item.senderAvatarUrl} alt="" class="h-full w-full object-cover" />
                {:else}
                  {item.senderGlyph}
                {/if}
              </span>
              <div class="min-w-0 flex-1 break-words">
                <span
                  class="mr-1 inline-flex shrink-0 items-center rounded-[4px] px-1.5 py-[1px] text-[12px] font-extrabold leading-tight"
                  style="background: {item.senderColor}; color: {item.senderInk};"
                >
                  {item.senderName}
                </span>
                <span class="mr-1 font-bold text-muted">:</span>
                <span class="text-[13.5px] font-medium">{item.text}</span>
              </div>
            </div>
          {/if}
        {/each}
      {/if}
    </div>

    <!-- Always-visible mobile chat input bar -->
    <form class="flex shrink-0 gap-1 border-t border-line bg-surface-2/60 p-1" onsubmit={submitChat}>
      <input
        type="text"
        maxlength="300"
        placeholder="Type a message..."
        bind:value={chatInput}
        class="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-base text-foreground placeholder:text-muted focus-visible:border-accent focus-visible:outline-none sm:text-[13px]"
      />
      <button
        type="submit"
        class="flex h-9 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-paper-ink bg-paper-ink text-paper active:scale-95"
        aria-label="Send message"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m22 2-7 20-4-9-9-4Z" />
          <path d="M22 2 11 13" />
        </svg>
      </button>
    </form>
  </div>
  </div>

  <!-- RIGHT ACTION RAIL (Desktop): Equal width with left rail for dead-center board! -->
  <aside data-gm-keep-popup="true" class="hidden w-52 shrink-0 flex-col gap-2 lg:flex xl:w-56">
    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'properties'
        ? 'border-accent bg-accent text-accent-ink'
        : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "properties" })}
    >
      <span>Properties</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">{myOwnedCount}</span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'manage' && overlay.tab === 'build'
        ? 'border-accent bg-accent text-accent-ink'
        : projected.eligibility.upgradablePositions.length > 0
          ? 'border-gain bg-gain/15 text-foreground hover:bg-gain/25'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "manage", tab: "build" })}
    >
      <span>Build / Sell</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {projected.eligibility.upgradablePositions.length}
      </span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'manage' && overlay.tab === 'mortgage'
        ? 'border-accent bg-accent text-accent-ink'
        : hasUrgentMortgage
          ? 'border-loss bg-loss/20 text-foreground animate-pulse'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "manage", tab: "mortgage" })}
    >
      <span>Mortgage</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {myMortgages.length}
      </span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'trade'
        ? 'border-accent bg-accent text-accent-ink'
        : incomingTradesCount > 0
          ? 'border-amber-400 bg-amber-400/20 text-foreground'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => {
        tradeInitialTab = incomingTradesCount > 0 ? "offers" : "build";
        openOverlay({ kind: "trade" });
      }}
    >
      <span>⇄ Trade</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {incomingTradesCount}
      </span>
    </button>

    {#if isMobius}
      <div class="mt-2">
        <MobiusRadarCard
          players={gs.players}
          currentPlayerId={projected.currentPlayerId}
          unlockedRings={gs.unlockedRings ?? 1}
          activeRing={activePlayerRing}
          bind:peekRing={mobiusPeekRing}
          {seatColorIndexById}
          visualPositions={motion.visualPositions}
        />
      </div>
    {/if}

    {#if gs.phase.kind === "game_over"}
      <button
        type="button"
        class="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-3 text-xs font-bold text-paper-ink"
        onclick={() => (winDismissed = false)}
      >
        Match Results
      </button>
    {/if}
  </aside>

  <!-- MOBILE BAND 3 (Pinned In-Flow Bottom Action Bar: Tools button + Primary Action — zero floating tabs overlapping board!) -->
  <div class="flex shrink-0 items-center gap-1.5 border-t border-line-strong bg-surface px-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
    <button
      type="button"
      aria-label="Open properties, build, mortgage, and trade menu"
      class="relative flex h-10 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-2.5 text-xs font-bold text-foreground active:scale-95"
      onclick={() => (mobileToolsOpen = true)}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true">
        <path d="M4 6h16M4 12h16M4 18h16" />
      </svg>
      <span>Tools</span>
      {#if hasUrgentMortgage}
        <span class="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-surface bg-loss animate-pulse" aria-hidden="true"></span>
      {:else if incomingTradesCount > 0}
        <span class="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-surface bg-amber-400" aria-hidden="true"></span>
      {:else if projected.eligibility.upgradablePositions.length > 0}
        <span class="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-surface bg-gain" aria-hidden="true"></span>
      {/if}
    </button>
    <div class="min-w-0 flex-1">
    {#if motion.revealPending}
      <button
        type="button"
        class="h-10 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 text-xs font-bold text-foreground"
        onclick={() => motion.skipReveal()}
      >
        Rolling… (tap to skip)
      </button>
    {:else if gs.phase.kind === "game_over"}
      <button
        type="button"
        class="h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 text-xs font-bold text-paper-ink"
        onclick={() => (winDismissed = false)}
      >
        View Match Results
      </button>
    {:else if gs.paused}
      {#if !isSpectator && !gs.resumeConfirmations.includes(viewerId)}
        <button
          type="button"
          class="h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white active:scale-[0.99]"
          onclick={() => onAction({ kind: "confirm_resume" })}
        >
          Paused · Ready to Resume
        </button>
      {:else}
        <button
          type="button"
          disabled
          class="h-10 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 text-xs font-bold text-foreground opacity-80"
        >
          Game Paused · Waiting…
        </button>
      {/if}
    {:else if isMyTurn && (gs.phase.kind === "pre_roll" || gs.phase.kind === "jail_turn")}
      <button
        type="button"
        class="flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink text-sm font-bold text-paper active:scale-[0.99]"
        onclick={() => onAction({ kind: "roll" })}
      >
        <span>🎲</span>
        <span>Roll Dice</span>
      </button>
    {:else if isMyTurn && gs.phase.kind === "post_roll"}
      <button
        type="button"
        class="h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-sm font-bold text-white active:scale-[0.99]"
        onclick={() => onAction({ kind: "end_turn" })}
      >
        {gs.extraTurnGranted ? "Roll Again (Doubles)" : "End Turn"}
      </button>
    {:else if !isSpectator && gs.phase.kind === "buy_decision" && gs.phase.playerId === viewerId}
      <div class="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          class="h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper text-xs font-bold text-paper-ink active:scale-[0.99]"
          onclick={() => onAction({ kind: "decline" })}
        >
          Decline (Auction)
        </button>
        <button
          type="button"
          disabled={(me?.cash ?? 0) < gs.phase.price}
          class="h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white active:scale-[0.99] disabled:opacity-40"
          onclick={() => onAction({ kind: "buy" })}
        >
          Buy {fmtCash(gs.phase.price)}
        </button>
      </div>
    {:else}
      <button
        type="button"
        class="h-10 w-full truncate rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-2 text-xs font-bold text-foreground"
        onclick={() => {
          overlay = { kind: "none" };
          mobileSheetOpen = true;
        }}
      >
        {gs.phase.kind === "auction"
          ? "🔨 Open Live Auction"
          : gs.phase.kind === "sealed_auction"
            ? "🤫 Surprise Auction"
            : !isSpectator && gs.phase.kind === "reroll_decision" && gs.phase.playerId === viewerId
              ? "⚡ Keep or Reroll!"
              : !isSpectator && gs.phase.kind === "mystery_choice" && gs.phase.playerId === viewerId
                ? "? Pick Mystery Target"
                : gs.phase.kind === "debt"
                  ? !isSpectator && gs.phase.debtorId === viewerId
                    ? "Resolve Debt"
                    : `${gs.players.find((p) => p.id === (gs.phase.kind === "debt" ? gs.phase.debtorId : ""))?.name ?? "Player"} is in debt…`
                  : isMyTurn
                    ? "Turn Options"
                    : `${gs.players[gs.currentPlayerIndex]?.name ?? "Opponent"}'s turn…`}
      </button>
    {/if}
    </div>
  </div>
</div>

<!-- MOBILE FLOATING DEED CARD (shows full rent table + Mortgage + Trade without hiding the outer board, chat, or action bar!) -->
{#if overlay.kind === "deed" && !motion.revealPending}
  <div
    class="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 lg:hidden"
  >
    {#key `m-deed-${overlay.position}`}
      <div
        data-gm-popup="true"
        class="gm-card-enter pointer-events-auto flex max-h-[84dvh] w-full max-w-[17.5rem] justify-center"
      >
        <DeedCard
          space={getSpaceByPos(overlay.position, layout)}
          edition={activeEdition}
          properties={gs.properties}
          players={gs.players}
          rules={gs.rules}
          {viewerId}
          {seatColorIndexById}
          {isSpectator}
          canBuild={projected.eligibility.upgradablePositions.includes(overlay.position)}
          canSell={projected.eligibility.sellablePositions.includes(overlay.position)}
          canMortgage={projected.eligibility.mortgageablePositions.includes(overlay.position)}
          canUnmortgage={projected.eligibility.unmortgageablePositions.includes(overlay.position)}
          {onAction}
          onTradeProperty={tradeFromDeed}
          onClose={closeOverlay}
        />
      </div>
    {/key}
  </div>
{/if}

<!-- Desktop Full-Size Trade Modal (escapes the center board square for roomy comparisons) -->
{#if overlay.kind === "trade"}
  <div
    class="gm-backdrop-in fixed inset-0 z-[58] hidden items-center justify-center bg-black/55 p-5 lg:flex"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeOverlay();
    }}
  >
    <div class="gm-card-enter flex max-h-[88dvh] w-full max-w-[54rem] flex-col">
      <TradePanel
        {viewerId}
        players={gs.players}
        properties={gs.properties}
        rules={gs.rules}
        pendingTrades={gs.pendingTrades}
        initialTab={tradeInitialTab}
        bind:offerProps
        bind:requestProps
        bind:targetId={tradeTargetId}
        {onAction}
        onClose={closeOverlay}
      />
    </div>
  </div>
{/if}

<!-- MOBILE BOTTOM SHEET (for utility panels: Props/Build/Mort/Trade/Rules/Log; deeds float cleanly over the board!) -->
{#if mobileSheetOpen && !motion.revealPending && overlay.kind !== "deed"}
  <div
    class="gm-backdrop-in fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-2 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:hidden"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeOverlay();
    }}
  >
    {#if overlay.kind === "none"}
      <div class="gm-sheet-up flex max-h-[72dvh] w-full flex-col overflow-hidden rounded-[6px] bg-paper shadow-2xl">
        <button
          type="button"
          aria-label="Close sheet"
          class="flex shrink-0 items-center justify-center bg-paper py-2"
          onclick={closeOverlay}
        >
          <span class="h-1.5 w-11 rounded-full bg-paper-ink/30"></span>
        </button>
        <div class="overflow-y-auto px-2 pb-2">
          <PhaseCard
            state={gs}
            {viewerId}
            {isSpectator}
            {isHost}
            {nowMs}
            lastRevealedCard={projected.lastRevealedCard}
            publicAuctionView={projected.auctionView}
            publicSealedAuctionView={projected.sealedAuctionView}
            diceRolling={motion.diceRolling}
            diceSettleKey={motion.diceSettleKey}
            {onAction}
            {onLobbyAction}
            onOpenManage={(tab) => (overlay = { kind: "manage", tab })}
          />
        </div>
      </div>
    {:else}
    <div class="gm-sheet-up flex w-full flex-col overflow-hidden rounded-[6px] bg-paper shadow-2xl {overlay.kind === 'trade' ? 'h-[82dvh]' : 'h-[64dvh]'}">
      <button
        type="button"
        aria-label="Close sheet"
        class="flex shrink-0 items-center justify-center bg-paper py-2"
        onclick={closeOverlay}
      >
        <span class="h-1.5 w-11 rounded-full bg-paper-ink/30"></span>
      </button>
      <div class="min-h-0 flex-1 overflow-y-auto">
        {#if overlay.kind === "properties"}
          <PropertiesPanel
            {viewerId}
            properties={gs.properties}
            {layout}
            onInspect={(pos) => (overlay = { kind: "deed", position: pos })}
            onClose={closeOverlay}
          />
        {:else if overlay.kind === "manage"}
          <ManagePanel
            initialTab={overlay.tab}
            {viewerId}
            properties={gs.properties}
            rules={gs.rules}
            upgradablePositions={projected.eligibility.upgradablePositions}
            sellablePositions={projected.eligibility.sellablePositions}
            mortgageablePositions={projected.eligibility.mortgageablePositions}
            unmortgageablePositions={projected.eligibility.unmortgageablePositions}
            debt={myDebtInfo}
            {onAction}
            onClose={closeOverlay}
          />
        {:else if overlay.kind === "trade"}
          <TradePanel
            {viewerId}
            players={gs.players}
            properties={gs.properties}
            rules={gs.rules}
            pendingTrades={gs.pendingTrades}
            initialTab={tradeInitialTab}
            bind:offerProps
            bind:requestProps
            bind:targetId={tradeTargetId}
            {onAction}
            onClose={closeOverlay}
          />
        {:else if overlay.kind === "surrender"}
          <div class="flex h-full flex-col items-center justify-center gap-3 p-5 text-center text-paper-ink">
            <h3 class="font-display text-xl font-bold text-loss">Surrender Match?</h3>
            <p class="text-xs opacity-80">You'll go bankrupt immediately and forfeit remaining turns.</p>
            <div class="flex gap-2">
              <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-loss px-4 text-xs font-bold text-white" onclick={() => { onAction({ kind: "surrender" }); closeOverlay(); }}>Confirm Surrender</button>
              <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-white px-4 text-xs font-bold" onclick={closeOverlay}>Cancel</button>
            </div>
          </div>
        {:else if overlay.kind === "rules"}
          <RulesPanel rules={gs.rules} onClose={closeOverlay} />
        {:else if overlay.kind === "log"}
          <div class="flex h-full flex-col overflow-hidden bg-[#10131d] text-slate-200">
            <div class="flex items-center justify-between border-b border-white/15 px-3.5 py-2">
              <h3 class="font-display text-base font-bold text-white">Chat &amp; Events</h3>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="rounded border px-2 py-1 font-mono text-[10px] font-bold {chatOnly ? 'border-accent bg-accent text-accent-ink' : 'border-white/25 text-white/80'}"
                  onclick={() => (chatOnly = !chatOnly)}
                >
                  {chatOnly ? "All feed" : "Chat only"}
                </button>
                <button type="button" class="h-8 w-8 rounded border border-white/25 text-xs font-bold text-white" onclick={closeOverlay}>✕</button>
              </div>
            </div>
            <div class="flex-1 space-y-2 overflow-y-auto p-3 text-[13.5px] leading-[1.4]">
              {#if unifiedFeed.length === 0}
                <div class="text-white/45">No messages yet.</div>
              {:else}
                {#each unifiedFeed as item (item.key)}
                  {#if item.kind === "event"}
                    <div
                      class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words rounded-[5px] px-1.5 py-0.5"
                      style={item.playerName
                        ? `background: color-mix(in srgb, ${item.playerColor} 8%, transparent);`
                        : ""}
                    >
                      {#if item.playerName}
                        <span
                          class="inline-flex shrink-0 items-center rounded-[5px] px-2 py-[1px] text-[12px] font-extrabold leading-tight"
                          style="background: color-mix(in srgb, {item.playerColor} 26%, #181d2b); color: color-mix(in srgb, {item.playerColor} 78%, white); border: 1px solid color-mix(in srgb, {item.playerColor} 42%, transparent);"
                        >
                          {item.playerName}
                        </span>
                      {/if}
                      <span class={item.eventType === "set_bonus_awarded" || item.eventType === "chance_drawn" ? "font-semibold text-amber-200" : "text-slate-200"}>
                        {item.rest.trimStart()}
                      </span>
                    </div>
                  {:else if item.system}
                    <div class="rounded-[5px] bg-white/[0.06] px-2 py-1 text-[12.5px] italic text-slate-300">{item.text}</div>
                  {:else}
                    <div
                      class="flex items-start gap-2 rounded-[6px] border border-white/10 border-l-[3px] px-2.5 py-1.5 text-white"
                      style="border-left-color: {item.senderColor}; background: color-mix(in srgb, {item.senderColor} 11%, rgba(255,255,255,0.05));"
                    >
                      <span
                        class="mt-[1px] flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/40 text-[11px] font-bold"
                        style="background: {item.senderColor}; color: {item.senderInk};"
                        aria-hidden="true"
                      >
                        {#if item.senderAvatarUrl}
                          <img src={item.senderAvatarUrl} alt="" class="h-full w-full object-cover" />
                        {:else}
                          {item.senderGlyph}
                        {/if}
                      </span>
                      <div class="min-w-0 flex-1 break-words">
                        <span
                          class="mr-1.5 inline-flex shrink-0 items-center rounded-[5px] px-2 py-[1px] text-[12.5px] font-extrabold leading-tight"
                          style="background: color-mix(in srgb, {item.senderColor} 32%, #181d2b); color: color-mix(in srgb, {item.senderColor} 82%, white); border: 1px solid color-mix(in srgb, {item.senderColor} 50%, transparent);"
                        >
                          {item.senderName}
                        </span>
                        <span class="mr-1 font-bold text-white/60">:</span>
                        <span class="text-[13.5px] font-medium text-white/95">{item.text}</span>
                      </div>
                    </div>
                  {/if}
                {/each}
              {/if}
            </div>
            <form class="flex gap-2 border-t border-white/15 bg-[#0b0e16] p-2.5" onsubmit={submitChat}>
              <input type="text" maxlength="300" placeholder="Type a message..." bind:value={chatInput} class="min-h-10 flex-1 rounded border border-white/20 bg-[#141824] px-3 text-sm text-white placeholder:text-white/45" />
              <button type="submit" class="min-h-10 rounded border border-white/20 bg-paper px-3.5 text-sm font-bold text-paper-ink">Send</button>
            </form>
          </div>
        {:else}
          <PhaseCard
            state={gs}
            {viewerId}
            {isSpectator}
            {isHost}
            {nowMs}
            lastRevealedCard={projected.lastRevealedCard}
            publicAuctionView={projected.auctionView}
            publicSealedAuctionView={projected.sealedAuctionView}
            diceRolling={motion.diceRolling}
            diceSettleKey={motion.diceSettleKey}
            {onAction}
            {onLobbyAction}
            onOpenManage={(tab) => (overlay = { kind: "manage", tab })}
          />
        {/if}
      </div>
    </div>
    {/if}
  </div>
{/if}

<!-- Mobile Spectators drawer (opened via top bar Eye button; swipe left to close) -->

{#if mobileSpectatorsOpen}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex justify-start bg-black/50 lg:hidden"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) mobileSpectatorsOpen = false;
    }}
    ontouchstart={onSpecPanelTouchStart}
    ontouchend={onSpecPanelTouchEnd}
  >
    <div class="gm-card-enter flex h-full w-64 max-w-[78vw] flex-col border-r-2 border-line-strong bg-surface p-4 shadow-2xl">
      <div class="flex items-center justify-between border-b border-line pb-2.5">
        <div class="font-mono text-xs font-extrabold uppercase tracking-wider text-muted">
          Spectators ({room.spectators?.length ?? room.spectatorCount})
        </div>
        <button type="button" class="flex h-8 w-8 items-center justify-center rounded border border-line-strong text-xs font-bold" onclick={() => (mobileSpectatorsOpen = false)}>
          ✕
        </button>
      </div>
      <div class="mt-3 flex-1 space-y-2 overflow-y-auto">
        {#if !room.spectators || room.spectators.length === 0}
          <div class="text-xs text-muted">No spectators watching right now.</div>
        {:else}
          {#each room.spectators as spec (spec.id)}
            <div class="flex items-center gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2/70 px-2.5 py-2 text-xs font-bold">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface text-[10px]">
                {#if spec.avatarUrl}
                  <img src={spec.avatarUrl} alt={spec.name} class="h-full w-full object-cover" />
                {:else}
                  {spec.name.slice(0, 1).toUpperCase()}
                {/if}
              </span>
              <span class="truncate">{spec.name}</span>
              {#if spec.id === viewerId}
                <span class="ml-auto font-mono text-[9px] uppercase text-muted">You</span>
              {/if}
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}

<!-- Mobile Tools drawer (opened via bottom bar Tools button; swipe right to close) -->

<!-- MOBILE RIGHT-EDGE SLIDE-OUT TOOLS DRAWER (desktop-grade tactile buttons!) -->
{#if mobileToolsOpen}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex justify-end bg-black/45 lg:hidden"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) mobileToolsOpen = false;
    }}
  >
    <aside
      aria-label="Game tools"
      class="gm-drawer-in flex h-full w-64 max-w-[78vw] flex-col justify-center gap-2.5 border-l-2 border-line-strong bg-surface p-4 shadow-2xl"
      ontouchstart={onDrawerPanelTouchStart}
      ontouchend={onDrawerPanelTouchEnd}
    >
      <div class="mb-1 flex items-center justify-between border-b border-line pb-2.5">
        <span class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-muted">Table Menu</span>
        <button
          type="button"
          aria-label="Close table menu"
          class="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 text-foreground active:scale-95"
          onclick={() => (mobileToolsOpen = false)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        class="flex min-h-13 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold shadow-sm transition-colors active:scale-[0.98] {overlay.kind === 'properties' && mobileSheetOpen
          ? 'border-accent bg-accent text-accent-ink'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
        onclick={() => openMobileTool({ kind: "properties" })}
      >
        <span>Properties</span>
        <span class="rounded bg-black/15 px-2 py-0.5 font-mono text-xs tabular-nums">{myOwnedCount}</span>
      </button>

      <button
        type="button"
        class="flex min-h-13 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold shadow-sm transition-colors active:scale-[0.98] {overlay.kind === 'manage' && mobileSheetOpen && overlay.tab === 'build'
          ? 'border-accent bg-accent text-accent-ink'
          : projected.eligibility.upgradablePositions.length > 0
            ? 'border-gain bg-gain/15 text-foreground hover:bg-gain/25'
            : 'border-line-strong bg-surface hover:bg-surface-2'}"
        onclick={() => openMobileTool({ kind: "manage", tab: "build" })}
      >
        <span>Build / Sell</span>
        <span class="rounded bg-black/15 px-2 py-0.5 font-mono text-xs tabular-nums">
          {projected.eligibility.upgradablePositions.length}
        </span>
      </button>

      <button
        type="button"
        class="flex min-h-13 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold shadow-sm transition-colors active:scale-[0.98] {overlay.kind === 'manage' && mobileSheetOpen && overlay.tab === 'mortgage'
          ? 'border-accent bg-accent text-accent-ink'
          : hasUrgentMortgage
            ? 'border-loss bg-loss/20 text-foreground animate-pulse'
            : 'border-line-strong bg-surface hover:bg-surface-2'}"
        onclick={() => openMobileTool({ kind: "manage", tab: "mortgage" })}
      >
        <span>Mortgage</span>
        <span class="rounded bg-black/15 px-2 py-0.5 font-mono text-xs tabular-nums">
          {myMortgages.length}
        </span>
      </button>

      <button
        type="button"
        class="flex min-h-13 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold shadow-sm transition-colors active:scale-[0.98] {overlay.kind === 'trade' && mobileSheetOpen
          ? 'border-accent bg-accent text-accent-ink'
          : incomingTradesCount > 0
            ? 'border-amber-400 bg-amber-400/20 text-foreground'
            : 'border-line-strong bg-surface hover:bg-surface-2'}"
        onclick={() => {
          tradeInitialTab = incomingTradesCount > 0 ? "offers" : "build";
          openMobileTool({ kind: "trade" });
        }}
      >
        <span>⇄ Trade</span>
        <span class="rounded bg-black/15 px-2 py-0.5 font-mono text-xs tabular-nums">
          {incomingTradesCount}
        </span>
      </button>

      <p class="mt-2 text-center font-mono text-[10px] text-muted">Swipe right or tap outside to close</p>
    </aside>
  </div>
{/if}

<!-- Player Action Menu (View Profile + Surrender for self / Add Friend for others) -->
{#if playerMenuTarget}
  <div
    class="gm-backdrop-in fixed inset-0 z-[65] flex items-center justify-center bg-black/55 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) playerMenuTarget = null;
    }}
  >
    <div class="gm-card-enter retro-shadow w-full max-w-[17rem] space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-4 text-paper-ink">
      <div class="flex items-center justify-between gap-2 border-b border-paper-rule pb-2">
        <div class="flex min-w-0 items-center gap-2">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-paper-ink text-xs font-black"
            style="background: {playerMenuTarget.color}; color: white;"
          >
            {playerMenuTarget.glyph}
          </span>
          <span class="truncate font-display text-base font-bold">{playerMenuTarget.name}</span>
        </div>
        <button
          type="button"
          class="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-paper-rule text-xs font-bold"
          onclick={() => (playerMenuTarget = null)}
        >
          ✕
        </button>
      </div>

      <div class="space-y-2">
        <button
          type="button"
          class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-white text-sm font-bold hover:bg-paper-rule/25"
          onclick={() => {
            const target = playerMenuTarget;
            playerMenuTarget = null;
            if (target) {
              previewTarget = {
                id: target.id,
                role: target.isSelf ? "You" : "Player",
                color: target.color,
                glyph: target.glyph,
              };
            }
          }}
        >
          View Profile
        </button>

        {#if playerMenuTarget.isSelf && !isSpectator && me && !me.bankrupt && gs.phase.kind !== "game_over"}
          <button
            type="button"
            class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 text-sm font-bold text-loss hover:bg-loss/20"
            onclick={() => {
              playerMenuTarget = null;
              openOverlay({ kind: "surrender" });
            }}
          >
            Surrender
          </button>
        {:else if !playerMenuTarget.isSelf && auth.user?.provider === "discord" && friendBtnStatus[playerMenuTarget.id] !== "unavailable"}
          <button
            type="button"
            disabled={friendBtnStatus[playerMenuTarget.id] === "busy" || friendBtnStatus[playerMenuTarget.id] === "sent" || friendBtnStatus[playerMenuTarget.id] === "friends"}
            class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink text-sm font-bold disabled:opacity-70 {friendBtnStatus[playerMenuTarget.id] === 'friends'
              ? 'bg-gain/15 text-gain border-gain'
              : friendBtnStatus[playerMenuTarget.id] === 'sent'
                ? 'bg-paper-rule/30 text-paper-ink'
                : 'bg-[#5865F2] text-white'}"
            onclick={() => playerMenuTarget && quickAddFriend(playerMenuTarget.id)}
          >
            {#if friendBtnStatus[playerMenuTarget.id] === "busy"}
              Sending…
            {:else if friendBtnStatus[playerMenuTarget.id] === "friends"}
              Already Friends ✓
            {:else if friendBtnStatus[playerMenuTarget.id] === "sent"}
              Friend Request Sent ✓
            {:else}
              + Add Friend
            {/if}
          </button>
          {#if friendBtnError}
            <p class="text-center text-xs font-bold text-loss">{friendBtnError}</p>
          {/if}
        {/if}
      </div>
    </div>
  </div>
{/if}

{#if previewTarget}
  <PlayerPreviewModal
    playerId={previewTarget.id}
    role={previewTarget.role}
    color={previewTarget.color}
    glyph={previewTarget.glyph}
    onClose={() => (previewTarget = null)}
  />
{/if}

<!-- 3D OLED Black Tarot Mystery Card Reveal (shown to EVERYONE!) -->
{#if motion.mysteryReveal}
  {#key motion.mysteryReveal.id}
    <TarotRevealModal
      cardId={motion.mysteryReveal.cardId}
      title={motion.mysteryReveal.title}
      description={motion.mysteryReveal.description}
      drawerName={motion.mysteryReveal.drawerName}
      onDismiss={() => motion.dismissMysteryReveal()}
    />
  {/key}
{/if}

<!-- 3D Vintage Brass & Burgundy Casino Machine Reveal (shown to EVERYONE!) -->
{#if motion.casinoReveal}
  {#key motion.casinoReveal.id}
    <CasinoRevealModal
      playerName={motion.casinoReveal.playerName}
      betAmount={motion.casinoReveal.betAmount}
      picks={motion.casinoReveal.picks}
      rolled={motion.casinoReveal.rolled}
      wonDie={motion.casinoReveal.wonDie}
      diePayout={motion.casinoReveal.diePayout}
      wonJackpot={motion.casinoReveal.wonJackpot}
      jackpotPayout={motion.casinoReveal.jackpotPayout}
      onDismiss={() => motion.dismissCasinoReveal()}
    />
  {/key}
{/if}

<!-- 3-Beat Lloyd Frontera Bankruptcy Animation (shown to EVERYONE!) -->
{#if motion.bankruptReveal}
  {#key motion.bankruptReveal.id}
    <BankruptRevealModal
      playerName={motion.bankruptReveal.playerName}
      creditorName={motion.bankruptReveal.creditorName}
      inherited={motion.bankruptReveal.inherited}
      cashTransferred={motion.bankruptReveal.cashTransferred}
      propCount={motion.bankruptReveal.propCount}
      onDismiss={() => motion.dismissBankruptReveal()}
    />
  {/key}
{/if}

<!-- Comprehensive Post-Match Win/Results Modal -->
{#if gs.phase.kind === "game_over" && !winDismissed}
  <WinReportModal
    players={gs.players}
    properties={gs.properties}
    winnerIds={gs.phase.winnerIds}
    {viewerId}
    {seatColorIndexById}
    {isHost}
    {layout}
    {matchReport}
    onRematch={() => onLobbyAction({ kind: "rematch" })}
    onClose={() => (winDismissed = true)}
  />
{/if}
