export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  kind: "major" | "minor" | "patch";
  highlights: string[];
  commits: string[];
}

/** Single source of truth for the current Gamermon release version. */
export const APP_VERSION = "0.1.14";

/**
 * Full release & patch notes history (newest first), covering every commit
 * in the 0.1.x series. Update this list and bump `APP_VERSION` on new releases.
 */
export const RELEASES: readonly ReleaseEntry[] = [
  {
    version: "0.1.14",
    date: "2027-01-02",
    title: "Full-Stack Bug Audit, Idle Auto-Close & Reliability Fixes",
    summary:
      "Fixed idle room auto-close plus 30+ verified bugs uncovered by a full audit across the Monopoly engine, Durable Objects, stats/friends APIs, and Svelte 5 frontend.",
    kind: "patch",
    highlights: [
      "Idle auto-close: WebSocket reconnects/refreshes no longer reset the 15m timer or wipe the 3m warning, missing alarms self-recover on wakeup, overdue rooms close immediately, and invalid lobby actions don't touch the clock.",
      "Durable Objects & Server: serialized cold-start loads, guarded stale version.json flaps & player-paused live updates, fixed 2v2 winning teammates counted as losses, blocked stale seat-swap host theft & ghost ended-room sockets, atomic match claim before XP/stats increments, validated room invites, safe cookie parsing, and bot pause-vote/alarm-spin guards.",
      "Monopoly Engine: prevented executeBankruptcy from wiping another player's active debt/queued auctions, excluded 2v2 teammates from pay_each/collect_from_each & bot blocking/bidding, preserved Speed Die M1 moves after Surprise Auction, threaded CSPRNG RNG into all auction mask shuffles, handled surrender during sealed auctions, and fixed Logic 1 mortgaged-count consistency & bot trade valuation.",
      "Frontend & UI: fixed mobile Spectators header ejecting seated players, overlapping dice throws dropping FX/stranding tokens, skipReveal token snapping, mobile paused action bar, logout clearing active room, TradePanel bankrupt targets / phantom properties / float cash, reload trade hijacking, DeedCard full-set bare highlight, WinReportModal custom seat colors, bankrupt Surrender menu guard, and stale Mystery deck count copy.",
    ],
    commits: ["bcf20f7", "d308896", "0acc086"],
  },
  {
    version: "0.1.13",
    date: "2027-01-02",
    title: "Lobby Self-Switching, Dropdown Fix & Lobby Cleanup",
    summary:
      "Added direct spectator/player seat switching in waiting rooms, removed redundant lobby copy and snapshot cards, and fixed the clipped bot-difficulty dropdown.",
    kind: "patch",
    highlights: [
      "Spectators can click any open seat to join it directly (take_seat), and seated players can click the Spectators tab to move to Spectators (become_spectator).",
      "Removed the waiting room subtitle line and the 3-pillar Table Snapshot cards to keep the lobby cleaner.",
      "Removed overflow-hidden from the waiting room card so the Bot difficulty CustomSelect dropdown no longer clips at the bottom edge.",
    ],
    commits: ["bd067ee"],
  },
  {
    version: "0.1.12",
    date: "2027-01-02",
    title: "Rich Waiting Room, Live Rent Strips & Version Control",
    summary:
      "Upgraded the room lobby experience, brought live rent readouts to the board, expanded Trade outside the board square, and added host room disbanding plus in-site release notes.",
    kind: "minor",
    highlights: [
      "Moved desktop Trade into a roomy viewport-level modal with tighter fonts and expanded mobile sheet height (82dvh).",
      "Owned unmortgaged property color strips now show live current rent (including 2× sets, levels, and ×100/×250 for Industry).",
      "Added click-outside and Escape closing for in-table desktop popups and the Win Results modal.",
      "Added Navbar, footer, 3-pillar live table snapshot, and invite/ready strip strictly to the waiting room lobby view.",
      "Matched Trade, Build & Mortgage, Properties, Rules, History, Surrender, and Sandbox popups to the homepage cream-paper editorial aesthetic.",
      "Added host-only Close / Disband Room control in both the waiting room toolbar and active match settings gear menu.",
      "Introduced v0.1.x version control with CHANGELOG.md, git release tags, and this Release / Patch Notes section.",
    ],
    commits: ["7b709c8", "f1ddb9d", "ffcd8a4", "2fc67f4", "e7160d0", "35c40e5"],
  },
  {
    version: "0.1.11",
    date: "2027-01-02",
    title: "Live Deploy Sync, Custom Bid Fix & 7s Reroll Window",
    summary:
      "Fixed custom numeric auction bids, gave players a full ~7s reroll window after the dice reveal, and added seamless 5-second live-update syncing across ongoing games.",
    kind: "patch",
    highlights: [
      "Fixed numeric <input> crash in both regular and Surprise Sealed-Bid auctions and merged into one dynamic Bid button.",
      "Raised rerollDecisionSeconds to 10.5s so the reroll card stays visible for ~7 full seconds after the 3.4–3.5s dice reveal.",
      "Added CF_VERSION_METADATA + dist/version.json deploy tracking, idempotent ongoing-game migrations, a 5-second timer-safe sync pause, and one-shot client auto-reload.",
    ],
    commits: ["e157e3b", "d902bc8", "4b8222e"],
  },
  {
    version: "0.1.10",
    date: "2027-01-02",
    title: "Sandbox Fuzzing, -72% Initial JS & Idle Room Controls",
    summary:
      "Added exhaustive trade and cross-mode fuzz suites, slashed initial JS bundle size by 72%, and added room return/idle-close safeguards.",
    kind: "minor",
    highlights: [
      "Added 17-test trade permutation suite and fixed ghost pending trades, 2v2/custom submit gating, and paused decline/cancel guards.",
      "Added 7-config cross-mode fuzz suite, extended invariants, and fixed friend auto-accept UI state mismatch.",
      "Route-level code splitting cut initial JS from 533 KB to 149 KB (-72%), removed remaining backdrop-blurs, deduped RoomPage, and trimmed dead CSS.",
      "Added floating Return to Room/Game bar and 15-minute idle room auto-close with a 3-minute countdown warning.",
    ],
    commits: ["8d7c531", "4aa7a51", "825dcef", "182823e"],
  },
  {
    version: "0.1.9",
    date: "2027-01-02",
    title: "3D Tarot Mystery Reveals, Bankruptcy Art & Trade Rework",
    summary:
      "Major playtest UX overhaul introducing OLED black 3D Tarot Mystery reveals, original manhwa bankruptcy/debt art, grouped trading, and smarter debt liquidation.",
    kind: "minor",
    highlights: [
      "Scoped PhaseCard popups so other players' turns stay inside the unified chat feed, added 5s reroll destination preview, and added slide-in Discord friend request toasts.",
      "Reworked Trade with sector grouping, company logos, red set-completion warnings, upgraded-property trading (auto-refunds buildings), and auto-open for incoming offers.",
      "Added 3D OLED black Tarot Mystery reveals shown to everyone and custom-generated 4:3 crying bankruptcy/debt frames.",
      "Fixed friendly auction minIncrement for the duration of each auction and added a dynamic RECOMMENDED liquidation queue for debt resolution.",
      "Removed the despair frame to tighten the bankruptcy animation to 2 crisp beats.",
    ],
    commits: ["55b7cfd", "15b9621", "c997164", "393e50c", "71061e2", "51c064e"],
  },
  {
    version: "0.1.8",
    date: "2027-01-02",
    title: "Creator Info Page, Host Controls & Spectator Swaps",
    summary:
      "Added the Info page with GitHub/Discord links, Kick/Ban host controls, 20-second Ready Check, capped scrollable lobby chat, and spectator seat swapping.",
    kind: "minor",
    highlights: [
      "Added GitHub & Info buttons in the navbar, creator Info page (/info), and updated footer attribution to Independent project.",
      "Added Kick/Ban host controls, clickable player profile preview with friend requests, 20s Ready Check, and launch loading animation.",
      "Capped waiting room chat height with auto-scroll and added separate Spectators lists in both lobby and active match.",
      "Added spectator-to-player/bot seat swaps with spectator-only consent popup, expiry guards, and host-reclaim hardening.",
    ],
    commits: ["56fde3c", "54aa6af", "b0d3a87", "35363e3", "7187c04", "c2d0f9a", "a898075", "cf6c7b9", "aae1eed"],
  },
  {
    version: "0.1.7",
    date: "2027-01-01",
    title: "Economy-Aware Anonymous Auctions & Surprise Auction",
    summary:
      "Introduced intelligent economy-scaled anonymous auctions with mythological masks, a dynamic reserve floor engine, Surprise Auction sealed bids, and smooth 60fps glides.",
    kind: "minor",
    highlights: [
      "Built economy-aware anonymous auctions (opening price & dynamic reserve floor scale with liquidity, scarcity, set heat, and rent tax; $150 absolute floor).",
      "Added freshly shuffled mythological masks (teammates stay visible in 2v2) and enlarged Trade, Auction, Properties, and Manage panels.",
      "Added Surprise Auction mystery card (one hidden sealed bid per player; highest wins).",
      "Switched to compositor-only 60fps bead gliding, 1.7s settled dice hold, bigger chat fonts with player avatars, and full Custom rules builder.",
    ],
    commits: [
      "52e63e4",
      "fa996aa",
      "43e3ed7",
      "c8966aa",
      "3d5f6b8",
      "da2e5a4",
      "ae6f74c",
      "e032af1",
      "2c51e3c",
      "49b4c4b",
    ],
  },
  {
    version: "0.1.6",
    date: "2027-01-01",
    title: "Production Cloudflare Deployment & Wrangler v4",
    summary:
      "Configured production D1 bindings, Workers observability logs, CI build ordering, and upgraded Wrangler to v4.177.0.",
    kind: "patch",
    highlights: [
      "Added production D1 database ID and enabled Workers observability invocation logs.",
      "Fixed web asset build order ahead of server wrangler dry-run.",
      "Upgraded Wrangler CLI to v4.177.0.",
    ],
    commits: ["df40a32", "e986936", "7fb0741", "b2bcb00"],
  },
  {
    version: "0.1.5",
    date: "2027-01-01",
    title: "Friends System, List Waiting Room & Unbiased Dice",
    summary:
      "Redesigned the waiting room as a list with colour picking, launched Discord-linked friends & room invites, and moved to pure unbiased multi-factor dice.",
    kind: "minor",
    highlights: [
      "Redesigned waiting room with stacked player list, colour picker (0..4), post-creation Change setup modal, and Open/Private toggling.",
      "Added canonical friendships and 2-hour room invites with Discord avatars shown across navbar, profile, friends, room, and table.",
      "Hardened Discord OAuth2 token/profile fetches and canonical HMAC session verification.",
      "Replaced dice bag cushions with pure unbiased 2d6 (CSPRNG XOR SHA-256 live table entropy + exact rejection sampling) and updated brand mark/favicon.",
    ],
    commits: ["c68ae58", "8c2788d", "2e6880d", "e50b1cb", "d4f2320"],
  },
  {
    version: "0.1.4",
    date: "2027-01-01",
    title: "Mobile-First Table, CustomSelect & Swipe Drawer",
    summary:
      "Rebuilt mobile gameplay with live cavity cards, custom styled dropdowns, a right-edge swipe tools drawer, and larger shining price bands.",
    kind: "minor",
    highlights: [
      "Overhauled mobile layout with live board cavity cards and full-height unified chat.",
      "Added 1s settled 3D dice hold after roll animations complete.",
      "Replaced every native <select> with custom Gamermon CustomSelect (desktop popover + mobile bottom sheet).",
      "Added mobile right-edge swipe-out drawer for Properties/Build/Mortgage/Trade and enlarged glossy tile price bands.",
    ],
    commits: ["cf748e5", "4e0b217", "1f49c66", "c073e97"],
  },
  {
    version: "0.1.3",
    date: "2027-01-01",
    title: "3D Dice, Real Company Logos & Motion Controller",
    summary:
      "Added dedicated 60fps Monopoly animations, thrown 3D dice, 28 real company SVG logos, a bigger navbar-free board, edge-anchored deeds, and the win report modal.",
    kind: "minor",
    highlights: [
      "Built MonopolyMotion controller for smooth 60fps animations and reveal-gated dice throws.",
      "Bundled 28 real-company board SVGs with smart logo orientation and overflow containment.",
      "Redesigned board with full-screen gameplay, corner gear menu, comprehensive WinReportModal, and edge-anchored glowing DeedCard with Trade button.",
      "Merged game events into one unified embedded center chat/event feed.",
    ],
    commits: ["725cbcd", "e5112d2", "f9665a4", "db6f05a", "45f79de", "8cb75e1"],
  },
  {
    version: "0.1.2",
    date: "2026-12-31",
    title: "Stats, Achievements, Leaderboards & Polish",
    summary:
      "Wired atomic D1 match finalization, 12 achievements, live profile and leaderboard pages, eventLog replay, and Svelte 5 optimizations.",
    kind: "minor",
    highlights: [
      "Added D1 match finalization, 12 Monopoly achievements, itemized XP breakdowns, live /profile, and /leaderboard.",
      "Made D1 stat writes atomic, fixed SQLite leaderboard ordering, added eventLog replay on reconnect, and improved bot debt handling.",
      "Removed Svelte 5 @const warnings and optimized derived board/table views.",
    ],
    commits: ["da13833", "4c8366b", "9c54eb1"],
  },
  {
    version: "0.1.1",
    date: "2026-12-31",
    title: "Auth, Durable Objects & First Playable Table",
    summary:
      "Built D1 auth, HMAC sessions, LobbyDirectoryDO, GameRoomDO, the first live Monopoly lobby and table, and the server-gated /dev sandbox.",
    kind: "minor",
    highlights: [
      "Added D1 schema, HMAC session cookies, guest nickname auth, and Discord OAuth2 API routes.",
      "Implemented LobbyDirectoryDO, GameRoomDO (WebSocket Hibernation + SQLite + alarms), monopolyAdapter, and stealth 404 /dev gate.",
      "Built Gamermon SPA shell, auth modal, hub, mobile-first lobby, 3-column Monopoly table, and sandbox console.",
      "Fixed urgent-overlay trapping, trade tile auto-targeting, CSRF checks, mode-rule preservation, and WS cleanup.",
    ],
    commits: ["f71c6f9", "5c2c2f0", "25a0e00", "4c633fb", "5599084", "c4e9efb", "fb9d72b"],
  },
  {
    version: "0.1.0",
    date: "2026-12-31",
    title: "Initial Monorepo Scaffold & Monopoly Engine",
    summary:
      "Scaffolded the Gamermon Bun workspace monorepo and ported the pure TypeScript Monopoly engine with custom Gamermon defaults.",
    kind: "minor",
    highlights: [
      "Created monorepo workspaces: @gamermon/monopoly-engine, @gamermon/shared, @gamermon/server, and @gamermon/web.",
      "Implemented Logic 1 sector-scaled building, 3-way Rent Tax, Reroll Charges, trimmed Mystery deck, and isolated selling rules.",
      "Added hardened one-time +1 level color-set completion bonus and timeout reroll guards.",
    ],
    commits: ["44ab7c1", "80c9e40", "715fe56"],
  },
];
