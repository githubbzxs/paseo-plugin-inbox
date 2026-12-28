// Contract between the client and the plugin server. Inbox state lives on the server in the plugin's own data file; pin/unpin mirror Paseo's workspace pin and "purge" archives workspaces in Paseo.
import { defineRpc, defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const updateSchema = z.object({
  turnId: z.string(),
  status: z.enum(["pending", "ai", "fallback", "error"]),
  /** Clipped first-paragraph fallback, kept after the AI recap arrives for Show message mode. */
  fallback: z.string().optional(),
  /** AI recap, or the error message for failed turns. */
  recap: z.string().optional(),
  nextSteps: z.array(z.string()).default([]),
  generatedAt: z.number(),
  model: z.string().optional(),
});
export type InboxUpdate = z.infer<typeof updateSchema>;

export const entrySchema = z.object({
  /** Last time the agent needed attention (turn finished, failed, waiting for approval, snooze expired). */
  unreadAt: z.number().optional(),
  /** Last time it was marked read; unread when unreadAt is later than this. */
  readAt: z.number().optional(),
  /** When it returned to the inbox; the inbox is sorted by this, newest first. */
  returnedAt: z.number().optional(),
  snoozedUntil: z.number().optional(),
  snoozedAt: z.number().optional(),
  woke: z.boolean().optional(),
  settledAt: z.number().optional(),
  pinned: z.boolean().optional(),
  update: updateSchema.optional(),
});
export type InboxEntry = z.infer<typeof entrySchema>;

export const stateSchema = z.record(z.string(), entrySchema);
export type InboxStateMap = z.infer<typeof stateSchema>;

export const stateSubscription = defineSubscription({
  name: "inbox.state",
  input: z.object({}),
  event: z.object({ state: stateSchema }),
});

/** "purge" archives the workspaces in Paseo; the workspace.archive.after hook then removes their inbox entries. "pin"/"unpin" mirror Paseo's workspace pin flag. */
export const opSchema = z.enum(["read", "unread", "ack", "snooze", "unsnooze", "settle", "unsettle", "purge", "pin", "unpin"]);
export type InboxOp = z.infer<typeof opSchema>;

export const actionRpc = defineRpc({
  name: "inbox.action",
  input: z.object({
    workspaceIds: z.array(z.string()).min(1),
    op: opSchema,
    /** For snooze: wake-up time (epoch milliseconds). */
    until: z.number().optional(),
  }),
  output: z.object({ ok: z.boolean() }),
});

export const updateModeSchema = z
  .enum(["none", "fallback", "recap", "recap-next"])
  .transform((mode) => (mode === "recap-next" ? "recap" : mode));
export type UpdateMode = z.infer<typeof updateModeSchema>;

/** Per-device sidebar preferences, like the default sidebar's Display sheet. `hostId` null means all hosts; omitted `updateMode` means the default message view. Device scope is client-owned: registered by the sidebar's useSettings(), not on the server. */
export const prefsSchema = z.object({
  /** Defaulted so a fresh device reads as ready prefs and can persist its first selection. */
  hostId: z.string().nullable().default(null),
  updateMode: updateModeSchema.optional(),
});
export type Prefs = z.infer<typeof prefsSchema>;
export const prefsSettings = defineSettings({ id: "preferences", scope: "device", version: 1, schema: prefsSchema });
