/**
 * Generates demo/inbox-panel-demo.html and demo/catalogue.html from one fixture.
 *
 * The fixture workspaces and inbox entries are typed against the real Paseo
 * snapshot and contract types, and the pages compute sections, ordering,
 * statuses, PR badges, wake labels and relative times with the real shared
 * helpers from shared/inbox. Layout and CSS are a parallel HTML rendering of
 * the React Native sidebar (host theme tokens are not defined in this repo);
 * test/demo.test.ts guards the visible labels against client/sidebar.tsx and
 * shared/inbox.ts.
 *
 * Run: npx tsx demo/render.ts   (rewrites both HTML files)
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import type { InboxEntry, InboxStateMap, UpdateMode } from "../shared/contract";
import { firstParagraph, resolveUpdateDisplay, showsRunningPanel, showsUpdatePanel, type UpdateDisplay } from "../shared/update";
import {
  SECTION_ORDER,
  activityTime,
  applyOp,
  onAttention,
  onSnoozeTick,
  pullRequestBadge,
  recedes,
  relativeTime,
  resolveSnoozePresets,
  rowStatus,
  sectionOf,
  snoozeWakeLabel,
  sortKey,
  type PullRequestBadge,
  type PullRequestInfo,
  type Section,
} from "../shared/inbox";

/** Fixed "now" so generated pages and PNG renders are deterministic. */
export const NOW = Date.parse("2026-12-23T12:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const HOSTS = [
  { serverId: "local", label: "Laptop", status: "online" as const },
  { serverId: "studio", label: "Studio", status: "online" as const },
];

const SHELVES = ["working", "snoozed", "settled"] as const;
type Shelf = (typeof SHELVES)[number];
const SECTION_TITLE: Record<Shelf, string> = {
  working: "Running",
  snoozed: "Snoozed",
  settled: "Settled",
};
function isShelf(section: Section): section is Shelf {
  return (SHELVES as readonly Section[]).includes(section);
}

function makeWs(
  id: string,
  title: string,
  project: string,
  hostId: string,
  over: Partial<PluginWorkspaceSnapshot> = {},
) {
  const base: PluginWorkspaceSnapshot = {
    ref: { kind: "workspace", key: `workspace:${id}`, hostId, id },
    hostId,
    project: { kind: "project", key: `project:${project}`, hostId, id: project },
    pinnedAt: null,
    labels: [],
    background: false,
    branch: "main",
    createdAt: ago(3 * DAY),
    lastPromptAt: ago(2 * HOUR),
    parentAgent: null,
    indicator: "done",
    indicatorLabel: null,
    id,
    projectId: project,
    projectDisplayName: project,
    projectRootPath: `/home/user/projects/${project}`,
    directory: `/home/user/projects/${project}`,
    projectKind: "git",
    kind: "checkout",
    name: id,
    title,
    status: "done",
    statusEnteredAt: ago(2 * HOUR),
    archivingAt: null,
    diffStat: null,
  };
  return { ...base, ...over };
}

interface Fixture {
  workspaces: readonly PluginWorkspaceSnapshot[];
  state: InboxStateMap;
  badges: Readonly<Record<string, PullRequestBadge | null>>;
  hosts: typeof HOSTS;
  prompts: Readonly<Record<string, string>>;
}

const workspaces: PluginWorkspaceSnapshot[] = [];
const state: InboxStateMap = {};
const badges: Record<string, PullRequestBadge | null> = {};

function add(
  ws: PluginWorkspaceSnapshot,
  entry?: InboxEntry,
  pr?: PullRequestInfo | null,
) {
  workspaces.push(ws);
  if (entry) state[ws.id] = entry;
  badges[ws.id] = pullRequestBadge(pr);
}

// Pinned: read and pinned long ago, so it shows a relative time instead of a status.
add(
  makeWs("release-checklist", "Release checklist for v2.4", "web-app", "local", {
    lastPromptAt: ago(2 * HOUR),
    statusEnteredAt: ago(2 * HOUR),
  }),
  applyOp(applyOp(onAttention({}, "finished", NOW - 2 * HOUR), "read", NOW - HOUR), "pin", NOW - DAY),
);

// Inbox: one of every status, sorted by the shared sortKey (newest activity first).
add(
  makeWs("rate-limit", "Add rate limiting to the upload endpoint", "api-server", "local", {
    statusEnteredAt: ago(12 * MINUTE),
    lastPromptAt: ago(25 * MINUTE),
  }),
  onAttention({}, "finished", NOW - 12 * MINUTE),
  {
    number: 128,
    url: "https://github.com/acme/api-server/pull/128",
    state: "OPEN",
    isMerged: false,
    checksStatus: "success",
  },
);
add(
  makeWs("orders-migration", "Approve migration for the orders table", "api-server", "local", {
    status: "needs_input",
    statusEnteredAt: ago(20 * MINUTE),
    lastPromptAt: ago(28 * MINUTE),
  }),
  onAttention({}, "permission", NOW - 20 * MINUTE),
);
add(
  makeWs("login-test", "Fix flaky login test on Android", "mobile", "studio", {
    status: "failed",
    statusEnteredAt: ago(45 * MINUTE),
    lastPromptAt: ago(45 * MINUTE),
  }),
  onAttention({}, "failed", NOW - 45 * MINUTE),
  {
    number: 57,
    url: "https://github.com/acme/mobile/pull/57",
    state: "OPEN",
    isMerged: false,
    checksStatus: "failure",
  },
);
// A snoozed agent that woke back into the inbox: status "Woke", from the real snooze tick.
const wokeEntry = onSnoozeTick(
  applyOp({}, "snooze", NOW - 10 * HOUR, NOW - 2 * HOUR),
  NOW - 2 * HOUR,
);
if (wokeEntry) {
  add(
    makeWs("getting-started", "Rewrite the getting-started guide", "docs", "studio", {
      statusEnteredAt: ago(2 * HOUR),
      lastPromptAt: ago(9 * HOUR),
    }),
    wokeEntry,
  );
}
add(
  makeWs("rate-limit-docs", "Document rate-limit behavior in the API guide", "api-server", "local", {
    statusEnteredAt: ago(6 * HOUR),
    lastPromptAt: ago(6 * HOUR),
  }),
  applyOp(onAttention({}, "finished", NOW - 6 * HOUR), "read", NOW - 5 * HOUR),
  {
    number: 119,
    url: "https://github.com/acme/api-server/pull/119",
    state: "MERGED",
    isMerged: true,
  },
);

const UPDATE_FIXTURES: readonly [string, NonNullable<InboxEntry["update"]>][] = [
  [
    "rate-limit",
    {
      turnId: "turn-rate-limit",
      status: "ai",
      fallback: "Added a token-bucket rate limiter to uploads.",
      recap: "Added per-IP rate limiting and tests.",
      nextSteps: ["Open the pull request", "Review config defaults", "Merge after CI"],
      generatedAt: NOW - 11 * MINUTE,
      model: "omp/opencode-go/iceman-contributor-free",
    },
  ],
  [
    "release-checklist",
    {
      turnId: "turn-release",
      status: "ai",
      fallback: "Refreshed the checklist for the v2.4 release.",
      recap: "Checklist updated for the v2.4 release candidate.",
      nextSteps: ["Review the checklist", "Approve the release"],
      generatedAt: NOW - 90 * MINUTE,
    },
  ],
  [
    "orders-migration",
    {
      turnId: "turn-orders",
      status: "pending",
      fallback: "Approval requested to migrate the orders table.",
      nextSteps: [],
      generatedAt: NOW - 19 * MINUTE,
    },
  ],
  [
    "login-test",
    {
      turnId: "turn-login",
      status: "error",
      fallback: "Failed: missing migration file.",
      recap: "Failed: missing migration file.",
      nextSteps: [],
      generatedAt: NOW - 44 * MINUTE,
    },
  ],
  [
    "rate-limit-docs",
    {
      turnId: "turn-docs",
      status: "fallback",
      fallback: "Documented rate-limit behavior in the API guide.",
      nextSteps: [],
      generatedAt: NOW - 5 * HOUR,
    },
  ],
];
for (const [id, update] of UPDATE_FIXTURES) {
  const entry = state[id];
  if (entry) state[id] = { ...entry, update };
}

// Running: the spinner and elapsed time come from rowStatus().
add(
  makeWs("dark-mode", "Dark mode for the settings page", "web-app", "local", {
    status: "running",
    statusEnteredAt: ago(42_000),
    lastPromptAt: ago(60_000),
  }),
);
add(
  makeWs("postgres-17", "Upgrade Postgres to 17 in staging", "infra", "studio", {
    status: "running",
    statusEnteredAt: ago(6 * MINUTE),
    lastPromptAt: ago(8 * MINUTE),
  }),
);

// Snoozed: wake times from the real presets, ordered earliest first.
const presets = resolveSnoozePresets(NOW);
const tomorrowPreset = presets.find((p) => p.id === "at-tomorrow") ?? presets[presets.length - 1];
const mondayPreset = presets.find((p) => p.id === "at-monday") ?? presets[presets.length - 1];
if (tomorrowPreset && mondayPreset) {
  add(
    makeWs("broken-links", "Audit broken links in the handbook", "docs", "studio", {
      lastPromptAt: ago(4 * HOUR),
      statusEnteredAt: ago(4 * HOUR),
    }),
    applyOp({}, "snooze", NOW - 3 * HOUR, tomorrowPreset.until),
  );
  add(
    makeWs("billing-webhooks", "Refactor billing webhooks", "api-server", "local", {
      lastPromptAt: ago(7 * HOUR),
      statusEnteredAt: ago(7 * HOUR),
    }),
    applyOp({}, "snooze", NOW - 5 * HOUR, mondayPreset.until),
  );
}

// Settled: settle from oldest to newest so the drawer's settledAt ordering is exercised.
const SETTLED = [
  ["settled-release-notes", "Summarize weekly release notes", "web-app", 1],
  ["settled-flags", "Clean up unused feature flags", "api-server", 3],
  ["settled-error-docs", "Update API error docs", "docs", 5],
  ["settled-ci-keys", "Migrate CI cache keys", "infra", 8],
  ["settled-snapshots", "Trim old staging snapshots", "infra", 12],
  ["settled-timeout", "Investigate intermittent timeout", "api-server", 18],
  ["settled-node", "Bump Node to 24 in tooling", "web-app", 24],
  ["settled-rollback", "Document deploy rollback steps", "docs", 30],
  ["settled-auth", "Remove legacy auth adapter", "api-server", 38],
  ["settled-lockfile", "Refresh dependency lockfile", "web-app", 48],
  ["settled-billing-smoke", "Add smoke test for billing", "api-server", 60],
  ["settled-status-page", "Retire the old status page", "docs", 72],
] as const;

for (const [id, title, project, hours] of SETTLED) {
  const settled = NOW - hours * HOUR;
  add(
    makeWs(id, title, project, hours % 2 === 0 ? "local" : "studio", {
      lastPromptAt: new Date(settled - 10 * MINUTE).toISOString(),
      statusEnteredAt: new Date(settled).toISOString(),
    }),
    applyOp(onAttention({}, "finished", settled), "settle", settled),
  );
}

const LATE_UPDATE_FIXTURES: readonly [string, NonNullable<InboxEntry["update"]>][] = [
  [
    "broken-links",
    {
      turnId: "turn-links",
      status: "ai",
      fallback: "Audited the handbook for broken links.",
      recap: "Found 12 broken links in the handbook.",
      nextSteps: ["Review link fixes"],
      generatedAt: NOW - 3 * HOUR,
    },
  ],
  [
    "settled-release-notes",
    {
      turnId: "turn-release-notes",
      status: "fallback",
      fallback: "Summarized this week's release notes.",
      nextSteps: [],
      generatedAt: NOW - 1 * HOUR,
    },
  ],
];
for (const [id, update] of LATE_UPDATE_FIXTURES) {
  const entry = state[id];
  if (entry) state[id] = { ...entry, update };
}

const PROMPTS: Readonly<Record<string, string>> = {
  "dark-mode": "Add a dark mode to the settings page and remember the choice on the next visit.",
  "postgres-17": "Upgrade staging to Postgres 17, run the database migration, confirm the app boots cleanly, and check the logs for warnings.",
};

export const fixture: Fixture = { workspaces, state, badges, hosts: HOSTS, prompts: PROMPTS };

export interface SectionRow {
  ws: PluginWorkspaceSnapshot;
  entry: InboxEntry | undefined;
}

export type OrderedSections = Record<Section, SectionRow[]>;

/** Group fixture workspaces with the real sectionOf/sortKey rules. */
export function orderedSections(fx: Fixture, now = NOW) {
  const out: OrderedSections = { pinned: [], inbox: [], working: [], snoozed: [], settled: [] };
  for (const ws of fx.workspaces) {
    const entry = fx.state[ws.id];
    const section = sectionOf(ws, entry, undefined, now);
    out[section].push({ ws, entry });
  }
  for (const section of SECTION_ORDER) {
    out[section].sort((a, b) => sortKey(b.ws, b.entry, section) - sortKey(a.ws, a.entry, section));
  }
  return out;
}

export interface RowFlags {
  hovered?: boolean;
  active?: boolean;
  snoozeOpen?: boolean;
  /** Fade the row so the frame's focus stands out (catalogue frames only). */
  dim?: boolean;
}

export interface SectionSpec {
  /** Workspace ids to show in order; undefined means every row in the section. */
  shown?: readonly string[];
  /** Section header count; 0 hides the section (except the always-visible Inbox). Defaults to the real count. */
  total?: number;
  /** Drawer sections only (Running, Snoozed, Settled): Snoozed and Settled start collapsed; Running and the plain Pinned/Inbox lists never collapse. */
  collapsed?: boolean;
  flags?: Readonly<Record<string, RowFlags>>;
}

export interface PanelSpec {
  pinned?: SectionSpec;
  inbox?: SectionSpec;
  working?: SectionSpec;
  snoozed?: SectionSpec;
  settled?: SectionSpec;
  /** Update summary display mode; omitted means none. */
  updateMode?: UpdateMode;
  /** Show each row's host name under the project (All hosts mode). */
  hostLabels?: boolean;
}

const esc = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PATHS: Record<string, string> = {
  Inbox:
    '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  ChevronDown: '<path d="m6 9 6 6 6-6"/>',
  ChevronsDown: '<path d="m7 6 5 5 5-5"/><path d="m7 13 5 5 5-5"/>',
  Check: '<path d="M20 6 9 17l-5-5"/>',
  Trash2:
    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  MoreHorizontal:
    '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  Pin: '<path d="M12 17v5"/><path d="M9 10.6a2 2 0 0 1-1 1.7V15h8v-2.7a2 2 0 0 1-1-1.7L14 5h1V3H9v2h1z"/>',
  Folder:
    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  Server:
    '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  Clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  AlarmClock:
    '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/><path d="M6.38 18.7 4 21"/><path d="M17.64 18.67 20 21"/>',
  AlarmClockOff:
    '<path d="M6.87 6.87a8 8 0 1 0 11.26 11.26"/><path d="M19.9 14.25a8 8 0 0 0-9.15-9.15"/><path d="m22 6-3-3"/><path d="M6.26 18.67 4 21"/><path d="m2 2 20 20"/><path d="M4 4 2 6"/><path d="m5 5 1 1"/>',
  Undo2:
    '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  MessageCircleQuestion:
    '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  CircleAlert:
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  LoaderCircle: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  CircleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  CircleDot: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/>',
  CircleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  GitPullRequest:
    '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  GitPullRequestDraft:
    '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21" stroke-dasharray="2 3"/>',
  GitPullRequestClosed:
    '<circle cx="6" cy="6" r="3"/><path d="M6 9v12"/><path d="m21 3-6 6"/><path d="m21 9-6-6"/><path d="M18 9v1.5"/><path d="M18 15v3"/>',
  GitMerge:
    '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  SlidersHorizontal:
    '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  MessageSquare: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  User: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  Quote:
    '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
  CornerDownRight: '<polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
};

function icon(name: string, size: number, strokeWidth = 2) {
  const body = PATHS[name];
  if (!body) return "";
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function renderPrChip(badge: PullRequestBadge) {
  const number = badge.number != null ? `<span>${badge.number}</span>` : "";
  const check =
    badge.checks?.tone === "failure"
      ? `<span class="pr-check tone-${badge.checks.tone}">${icon(badge.checks.icon, 13)}</span>`
      : "";
  const label = `Pull request ${badge.number ?? ""}`.trim();
  return `<span class="pr-chip tone-${badge.tone}" role="link" title="${esc(label)}" aria-label="${esc(label)}">${icon(badge.icon, 13)}${number}${check}</span>`;
}

function renderSnoozeChips(now: number) {
  const chips: string[] = [];
  for (const preset of resolveSnoozePresets(now)) {
    chips.push(
      `<button class="chip" type="button" aria-label="Snooze: ${esc(preset.label)}"><span>${esc(preset.label)}</span><span class="when">${esc(preset.when)}</span></button>`,
    );
  }
  chips.push(
    `<button class="chip wide" type="button" aria-label="Snooze: Custom">${icon("SlidersHorizontal", 13)}<span>Custom</span></button>`,
  );
  return `<div class="snooze-chips">${chips.join("")}</div>`;
}

function renderRunningPanel(promptText: string | undefined, metaHtml: string) {
  const body = promptText
    ? `<div class="update-body">
            <div class="update-recap"><span class="update-ic muted" aria-hidden="true">${icon("User", 12)}</span><span class="update-text">${esc(promptText)}</span></div>
          </div>`
    : "";
  return `<div class="update-inline">
          ${body}
          <div class="update-meta">${metaHtml}</div>
        </div>`;
}

function renderUpdatePanel(display: UpdateDisplay, metaHtml: string) {
  const iconHtml = display.pending
    ? `<span class="update-ic spin accent" aria-hidden="true">${icon("LoaderCircle", 12)}</span>`
    : `<span class="update-ic muted" aria-hidden="true">${icon(display.fallback ? "Quote" : "MessageSquare", 12)}</span>`;
  const steps = display.nextSteps.length
    ? `<div class="update-steps"><span class="update-ic accent" aria-hidden="true">${icon("CornerDownRight", 12)}</span><span class="update-text">${display.nextSteps
        .map((step, index) => `${index > 0 ? '<span class="update-muted"> · </span>' : ""}${esc(step)}`)
        .join("")}${display.moreCount > 0 ? `<span class="update-muted"> +${display.moreCount} more</span>` : ""}</span></div>`
    : "";
  return `<div class="update-inline">
          <div class="update-body">
            <div class="update-recap">${iconHtml}<span class="update-text">${esc(display.text)}</span></div>
            ${steps}
          </div>
          <div class="update-meta">${metaHtml}</div>
        </div>`;
}

function renderRow(
  fx: Fixture,
  section: Section,
  row: SectionRow,
  flags: RowFlags,
  hostLabel: string | null,
  now: number,
  updateMode: UpdateMode,
) {
  const { ws, entry } = row;
  const status = rowStatus(ws, entry, section, now);
  const faded = recedes(ws, entry, section);
  const title = ws.title?.trim() || ws.name || "Untitled";
  const badge = fx.badges[ws.id];

  let slot = "";
  if (status) {
    const spin = status.spin ? " spin" : "";
    const main = status.dot
      ? `<span class="status-dot" aria-hidden="true"></span>`
      : `<span class="status-ic${spin}">${status.icon ? icon(status.icon, 13) : ""}</span>`;
    const extra = status.extraIcon
      ? `<span class="status-ic tone-${status.extraTone ?? status.tone}">${icon(status.extraIcon, 13)}</span>`
      : "";
    slot = `<span class="status tone-${status.tone}">${main}${extra}<span>${esc(status.text)}</span></span>`;
  } else if (section === "snoozed" && entry?.snoozedUntil != null) {
    slot = `<span class="status tone-muted"><span class="status-ic">${icon("AlarmClock", 13)}</span><span>${esc(snoozeWakeLabel(entry.snoozedUntil, now))}</span></span>`;
  } else {
    slot = `<span class="time">${esc(relativeTime(activityTime(ws, entry), now))}</span>`;
  }

  const pinned = section === "pinned" || entry?.pinned === true || ws.pinnedAt != null;
  const pin = pinned ? `<span class="row-pin" title="Unpin" aria-label="Unpin">${icon("Pin", 12)}</span>` : "";
  const project = ws.projectDisplayName || ws.name;
  const hasHost = hostLabel != null;
  const hostInlineHtml = hasHost
    ? `<span class="meta-host">${icon("Server", 12)}<span class="name">${esc(hostLabel)}</span></span>`
    : "";
  const prHtml = badge ? renderPrChip(badge) : "";
  const chips = flags.snoozeOpen ? renderSnoozeChips(now) : "";
  const updateDisplay = showsUpdatePanel(section, updateMode) ? resolveUpdateDisplay(entry?.update, updateMode) : null;
  const projectMeta = `<div class="row-meta">
            <div class="meta-line project">${icon("Folder", 12)}<span class="name">${esc(project)}</span>${hostInlineHtml}</div>
          </div>`;
  const isMinimal = updateMode === "none";
  const menuButton = `<button class="row-menu${isMinimal ? " absolute" : ""}" type="button" title="More actions for ${esc(title)}" aria-label="More actions for ${esc(title)}">${icon("MoreHorizontal", 15)}</button>`;
  const isRunning = showsRunningPanel(section, updateMode);
  const inPanel = updateDisplay != null || isRunning;
  const rawPrompt = isRunning ? fx.prompts[ws.id] : undefined;
  const promptText = rawPrompt ? firstParagraph(rawPrompt) : undefined;
  const bottomHtml = inPanel
    ? ""
    : `<div class="row-bottom${hasHost ? " has-host" : ""}">
          ${projectMeta}
          ${prHtml}
        </div>`;
  const panelHtml = updateDisplay
    ? renderUpdatePanel(updateDisplay, `${projectMeta}${prHtml}`)
    : isRunning
      ? renderRunningPanel(promptText, `${projectMeta}${prHtml}`)
      : "";
  const rowClasses = ["row"];
  if (faded) rowClasses.push("recede");
  if (section === "working") rowClasses.push("working");
  if (isMinimal) rowClasses.push("minimal");
  if (flags.dim) rowClasses.push("dim");
  const mainClasses = ["row-main"];
  if (flags.active) mainClasses.push("active");
  if (flags.hovered) mainClasses.push("hovered");

  return `<div class="${rowClasses.join(" ")}">
      <div class="${mainClasses.join(" ")}">
        <div class="row-top">
          <span class="row-title">${esc(title)}</span>
          <div class="row-top-meta">${pin}<div class="row-slot">${slot}</div>${isMinimal ? "" : menuButton}</div>
        </div>
        ${bottomHtml}
        ${panelHtml}
        ${isMinimal ? menuButton : ""}
      </div>
      ${chips}
    </div>`;
}

export function renderPanel(fx: Fixture, spec: PanelSpec, now = NOW) {
  const ordered = orderedSections(fx, now);
  const chunks: string[] = [];
  const updateMode = spec.updateMode ?? "fallback";

  let shelfStarted = false;
  for (const section of SECTION_ORDER) {
    const orderedRows = ordered[section];
    const secSpec: SectionSpec = spec[section] ?? {};
    const total = secSpec.total ?? orderedRows.length;
    if (total === 0 && section !== "inbox") continue;

    const shelf = isShelf(section);
    const collapsed = shelf && (secSpec.collapsed ?? (section === "snoozed" || section === "settled"));
    const rows: SectionRow[] = [];
    if (secSpec.shown) {
      for (const id of secSpec.shown) {
        const row = orderedRows.find((r) => r.ws.id === id);
        if (row) rows.push(row);
      }
    } else {
      for (const row of orderedRows) rows.push(row);
    }

    let shelfStart = false;
    if (shelf && !shelfStarted && total > 0) {
      shelfStart = true;
      shelfStarted = true;
    }

    let trailing = "";
    if (section === "settled" && total > 0) {
      const label = `Archive all ${total} in Paseo`;
      trailing = `<button class="icon-btn" type="button" title="${esc(label)}" aria-label="${esc(label)}">${icon("Trash2", 16)}</button>`;
    }

    const header = shelf
      ? `<div class="section-head">
        <button class="section-toggle" type="button" aria-label="${collapsed ? "Expand" : "Collapse"} ${SECTION_TITLE[section]}">
          <span class="chevron">${icon("ChevronDown", 14)}</span>
          <span class="section-title">${SECTION_TITLE[section]}</span>
          <span class="section-count">${total}</span>
        </button>
        ${trailing}
      </div>`
      : "";

    let body = "";
    if (!collapsed) {
      const items: string[] = [];
      if (section === "inbox" && total === 0) {
        items.push(`<div class="empty-inbox"><span class="empty-ic">${icon("CircleCheck", 16)}</span><span>Inbox zero</span></div>`);
      }
      const flagsById = secSpec.flags ?? {};
      for (const row of rows) {
        const flags = flagsById[row.ws.id] ?? {};
        const hostLabel = spec.hostLabels
          ? (fx.hosts.find((h) => h.serverId === row.ws.hostId)?.label ?? row.ws.hostId)
          : null;
        items.push(renderRow(fx, section, row, flags, hostLabel, now, updateMode));
      }
      if (section === "settled" && total > rows.length) {
        const label = `Show more (${total - rows.length} left)`;
        items.push(
          `<div class="show-more"><button class="icon-btn" type="button" title="${esc(label)}" aria-label="${esc(label)}">${icon("ChevronsDown", 16)}</button></div>`,
        );
      }
      body = `<div class="section-body">${items.join("\n")}</div>`;
    }

    const classes = ["section"];
    if (shelfStart) classes.push("shelf-start");
    if (collapsed) classes.push("collapsed");
    chunks.push(
      `<section class="${classes.join(" ")}">${header}${body}</section>`,
    );
  }

  const hostButton =
    fx.hosts.length > 1
      ? `<button class="top-host" type="button" aria-label="Host filter: All hosts"><span>All hosts</span>${icon("ChevronDown", 14)}</button>`
      : `<span class="top-spacer"></span>`;
  const optionsButton = `<button class="top-options${updateMode !== "none" ? " active" : ""}" type="button" title="Update details" aria-label="Update details">${icon("SlidersHorizontal", 15)}</button>`;
  return `<aside class="sidebar" role="img" aria-label="Inbox Panel sidebar with pinned, inbox, running, snoozed and settled agents">
    <div class="top-bar">${hostButton}${optionsButton}</div>
    <div class="sidebar-scroll">
      ${chunks.join("\n")}
    </div>
  </aside>`;
}

const PANEL_CSS = `
  :root {
    color-scheme: dark;
    --panel: #111114;
    --border: #2a2a30;
    --fg: #f2f2f3;
    --body: rgba(242, 242, 243, .82);
    --muted: #9c9ca3;
    --hover: rgba(255, 255, 255, .06);
    --active: rgba(255, 255, 255, .10);
    --accent: #7aa2f7;
    --green: #3fb68b;
    --purple: #a371f7;
    --amber: #e3a008;
    --red: #f85149;
    --blue: #38bdf8;
  }
  * { box-sizing: border-box; }
  .demo-shot { transform: scale(0.8); transform-origin: center; }
  .sidebar {
    width: 420px; max-width: 100%; min-height: 760px;
    background: var(--panel); border: 1px solid var(--border); border-radius: 16px;
    color: var(--fg); display: flex; flex-direction: column; overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .top-bar { height: 38px; flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; padding: 4px 10px 0; }
  .top-host {
    display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px;
    border: 1px solid var(--border); border-radius: 8px; background: transparent; color: var(--fg);
    font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1; cursor: pointer;
  }
  .top-host svg { color: var(--muted); }
  .top-options {
    display: grid; place-items: center; width: 28px; height: 28px; padding: 0;
    border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer;
  }
  .top-options.active { color: var(--accent); }
  .top-spacer { flex: 1; }
  .sidebar-scroll { flex: 1; display: flex; flex-direction: column; padding-top: 4px; padding-bottom: 12px; }
  .section { margin-top: 8px; }
  .section.shelf-start { margin-top: auto; padding-top: 8px; }
  .section-head { display: flex; align-items: center; margin: 0 6px; padding-right: 4px; min-height: 28px; }
  .section-toggle {
    flex: 1; display: flex; align-items: center; gap: 6px; padding: 5px 4px;
    background: transparent; border: 0; border-radius: 6px; color: var(--muted);
    font-family: inherit; cursor: pointer; text-align: left;
  }
  .section-title { font-size: 13px; font-weight: 600; line-height: 18px; }
  .section-count { font-size: 13px; line-height: 18px; }
  .chevron { display: grid; place-items: center; transition: transform .16s; }
  .section.collapsed .chevron { transform: rotate(-90deg); }
  .icon-btn {
    width: 28px; height: 28px; border-radius: 6px; display: grid; place-items: center;
    color: var(--muted); background: transparent; border: 0; padding: 0; cursor: pointer;
  }
  .section-body {}
  .row { margin: 0 6px; }
  .row:not(.minimal) + .row { margin-top: 6px; }
  .row-main { position: relative; min-height: 58px; border-radius: 8px; padding: 2px 0 6px; }
  .row-main.active { background: var(--active); }
  .row-main.hovered:not(.active) { background: var(--hover); }
  .row-top { display: flex; align-items: center; height: 28px; padding: 2px 4px 0 10px; }
  .row.minimal .row-top { padding-right: 6.5px; }
  .row-top-meta { display: flex; align-items: center; height: 28px; flex: 0 0 auto; }
  .row-pin { width: 20px; height: 20px; display: grid; place-items: center; color: var(--accent); flex: 0 0 auto; }
  .row-title {
    flex: 1; min-width: 0; font-size: 14px; line-height: 20px; font-weight: 500;
    color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .row.recede .row-title { font-weight: 400; }
  .row-slot { display: flex; align-items: center; height: 28px; flex: 0 0 auto; }
  .status { display: flex; align-items: center; gap: 4px; padding: 0 4px; font-size: 12px; font-weight: 500; line-height: 18px; }
  .status-ic { display: grid; place-items: center; flex: 0 0 auto; }
  .status-ic.spin { animation: spin 1.1s linear infinite; }
  .status-dot { width: 13px; height: 13px; display: grid; place-items: center; flex: 0 0 auto; }
  .status-dot::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .status.tone-muted { color: var(--muted); }
  .time { padding: 0 4px; font-size: 12px; line-height: 18px; color: var(--muted); }
  .row-bottom { display: flex; align-items: center; padding-left: 10px; padding-right: 8px; padding-top: 2px; }
  .row.minimal .row-bottom { padding-right: 31px; }
  .row-bottom.has-host { align-items: flex-start; }
  .row-meta { flex: 1; min-width: 0; }
  .meta-line { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; line-height: 18px; min-width: 0; }
  .meta-line svg { flex: 0 0 auto; }
  .meta-line .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1; }
  .meta-host { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .row-menu {
    flex: 0 0 auto; width: 28px; height: 28px; border-radius: 6px;
    display: grid; place-items: center; color: var(--muted);
    background: transparent; border: 0; padding: 0; cursor: pointer;
  }
  .row-menu.absolute { position: absolute; right: 4px; top: 28px; }
  .row-main.hovered .row-menu, .row-main.menu-open .row-menu { color: var(--fg); }
  .update-inline { display: block; }
  .update-body { padding: 2px 10px 0 10px; }
  .update-meta { display: flex; align-items: center; gap: 6px; padding: 6px 8px 2px 10px; }
  .update-meta .row-meta { flex: 1; min-width: 0; }
  .update-recap, .update-steps { display: flex; align-items: flex-start; gap: 6px; }
  .update-steps { margin-top: 3px; }
  .update-ic { display: grid; place-items: center; height: 17px; width: 12px; flex: 0 0 auto; }
  .update-ic.accent { color: var(--accent); }
  .update-ic.muted { color: var(--muted); }
  .update-ic.spin { animation: spin 1.1s linear infinite; }
  .update-text {
    flex: 1; min-width: 0; color: var(--body); font-size: 12px; line-height: 17px;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .update-muted { color: var(--muted); }
  .pr-chip { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; padding: 2px 0 2px 8px; font-size: 12px; line-height: 16px; }
  .pr-chip .pr-check { display: inline-flex; align-items: center; flex: 0 0 auto; }
  .tone-success { color: var(--green); }
  .tone-pending { color: var(--amber); }
  .tone-failure { color: var(--red); }
  .tone-merged { color: var(--purple); }
  .tone-muted { color: var(--muted); }
  .tone-approval { color: var(--amber); }
  .tone-working { color: var(--blue); }
  .tone-failed { color: var(--red); }
  .tone-finished { color: var(--green); }
  .tone-woke { color: var(--accent); }
  .snooze-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 8px 8px; }
  .chip {
    flex: 1 1 40%; height: 30px; display: flex; align-items: center; justify-content: space-between;
    gap: 6px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--border);
    background: transparent; color: var(--muted); font-family: inherit; font-size: 12px;
    white-space: nowrap; overflow: hidden; cursor: pointer;
  }
  .chip.wide { flex-basis: 100%; justify-content: center; }
  .chip .when { opacity: .8; }
  .chip svg { flex: 0 0 auto; }
  .show-more { display: flex; align-items: center; justify-content: center; padding: 2px 0; }
  .empty-inbox { display: flex; align-items: center; gap: 8px; padding: 10px 32px; color: var(--muted); font-size: 12px; }
  .empty-inbox .empty-ic { display: grid; place-items: center; color: var(--green); }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

export function renderDemoPage(fx: Fixture = fixture, now = NOW) {
  const spec: PanelSpec = {
    updateMode: "recap",
    inbox: { flags: { "rate-limit": { active: true } } },
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Inbox Panel — demo UI</title>
<style>
  html, body { margin: 0; }
  body {
    width: 1080px; height: 1080px;
    background: #080809; color: var(--fg);
    display: grid; place-items: center;
  }
${PANEL_CSS}
</style>
</head>
<body>
  <div class="demo-shot">${renderPanel(fx, spec, now)}</div>
</body>
</html>
`;
}

const FRAME_CSS = `
  body { margin: 0; width: 1600px; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  .frame {
    width: 1600px; height: 1200px; position: relative; overflow: hidden;
    background-color: #0a0b0d;
    background-image:
      radial-gradient(circle, rgba(255, 255, 255, .05) 1px, transparent 1.4px),
      radial-gradient(1050px 820px at 76% 50%, #22262f 0%, #14161a 52%, #0a0b0d 100%);
    background-size: 26px 26px, auto;
    color: #f5f6f8;
  }
  .frame .copy { position: absolute; left: 96px; top: 50%; transform: translateY(-50%); width: 620px; }
  .eyebrow { display: flex; align-items: center; gap: 12px; font-size: 20px; }
  .eyebrow .tile-ic { width: 42px; height: 42px; border-radius: 12px; background: #22262f; border: 1px solid #333845; display: grid; place-items: center; color: #fff; flex: 0 0 auto; }
  .eyebrow strong { font-weight: 700; color: #ffffff; }
  .frame h2 { font-size: 60px; font-weight: 700; letter-spacing: -.025em; line-height: 1.12; margin: 24px 0 0; text-wrap: balance; color: #f7f8fa; }
  .frame .lede { margin: 20px 0 0; font-size: 22px; line-height: 1.5; color: #9aa1ad; max-width: 560px; text-wrap: pretty; }
  .frame .shot { position: absolute; right: 72px; top: 50%; transform: translateY(-50%) scale(var(--shot-scale, 1.02)); transform-origin: center right; }
  .frame .sidebar { min-height: 0; }
  .frame .row.dim { opacity: .35; }
  .frame .sidebar { border-radius: 18px; box-shadow: 0 40px 90px rgba(0, 0, 0, .55), 0 8px 24px rgba(0, 0, 0, .45); }
`;

export function renderCataloguePage(fx: Fixture = fixture, now = NOW) {
  const ordered = orderedSections(fx, now);
  const hidden: SectionSpec = { shown: [], total: 0 };
  const settledIds = ordered.settled.map((r) => r.ws.id);

  const frames: { id: string; headline: string; sub: string; scale: number; spec: PanelSpec }[] = [
    {
      id: "overview",
      headline: "Your agents, sorted like email",
      sub: "What needs you stays in the inbox. Settle it when you're finished, snooze or pin the rest.",
      scale: 0.94,
      spec: { updateMode: "recap" },
    },
    {
      id: "hosts",
      headline: "Every host, one inbox",
      sub: "Filter by host or show them all. Status stays in sync across every connected client.",
      scale: 1.13,
      spec: {
        updateMode: "recap",
        hostLabels: true,
        pinned: hidden,
        inbox: {
          shown: ["rate-limit", "orders-migration", "login-test", "getting-started"],
          total: 4,
        },
      },
    },
    {
      id: "updates",
      headline: "Updates stay with the row",
      sub: "In recap mode, the update leads as a compact subtitle, with project, host and PR status below. Minimal keeps the compact row.",
      scale: 1.23,
      spec: {
        updateMode: "recap",
        hostLabels: true,
        pinned: hidden,
        inbox: {
          shown: ["rate-limit", "orders-migration", "login-test"],
          total: 4,
        },
      },
    },
    {
      id: "snooze",
      headline: "Snooze it. Wake to it later",
      sub: "One hour, three hours, tomorrow morning, next Monday, or any custom number of hours or days.",
      scale: 1.13,
      spec: {
        pinned: hidden,
        working: hidden,
        inbox: {
          flags: {
            "rate-limit": { dim: true },
            "orders-migration": { snoozeOpen: true },
            "login-test": { dim: true },
            "getting-started": { dim: true },
            "rate-limit-docs": { dim: true },
          },
        },
        snoozed: { collapsed: false },
      },
    },
    {
      id: "settled",
      headline: "Finished? Settle\u00a0it. Pin the rest",
      sub: "Settled agents return when they start running again or need you. Undo any row back to the inbox.",
      scale: 1.7,
      spec: {
        pinned: hidden,
        inbox: { shown: [], total: 0 },
        working: hidden,
        snoozed: hidden,
        settled: {
          collapsed: false,
          shown: settledIds.slice(0, 6),
          total: settledIds.length,
        },
      },
    },
  ];

  const eyebrow = `<p class="eyebrow"><span class="tile-ic">${icon("Inbox", 24)}</span><strong>Inbox Panel</strong></p>`;

  const rendered = frames.map(
    (frame) => `  <!-- Frame: ${frame.id} -->
  <section class="frame" id="${frame.id}">
    <div class="copy">
      ${eyebrow}
      <h2>${esc(frame.headline)}</h2>
      <p class="lede">${esc(frame.sub)}</p>
    </div>
    <div class="shot" style="--shot-scale: ${frame.scale}">
      ${renderPanel(fx, frame.spec, now)}
    </div>
  </section>`,
  );

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Inbox Panel — catalogue frames</title>
<style>
${PANEL_CSS}
${FRAME_CSS}
</style>
</head>
<body>
${rendered.join("\n\n")}
</body>
</html>
`;
}

async function main() {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  await writeFile(path.join(dir, "inbox-panel-demo.html"), renderDemoPage());
  await writeFile(path.join(dir, "catalogue.html"), renderCataloguePage());
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
