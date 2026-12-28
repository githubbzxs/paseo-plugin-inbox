// Builds and runs the small-model summary for finished inbox turns, using a hidden background helper agent.
import type { PluginHookContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  SUMMARY_OUTPUT_SCHEMA,
  SUMMARY_TIMEOUT_MS,
  buildSummaryPrompt,
  parseSummaryResponse,
  type SummaryResponse,
} from "../shared/update";

type Paseo = PluginHookContext["paseo"];

const candidateSchema = z.object({
  provider: z.string().trim().min(1),
  model: z.string().trim().min(1).optional(),
  thinkingOptionId: z.string().trim().min(1).optional(),
});
const metadataSectionSchema = z.object({
  providers: z.array(candidateSchema).optional(),
});
export const candidateConfigSchema = z.object({
  metadataGeneration: metadataSectionSchema.optional().nullable(),
  agents: z
    .object({
      metadataGeneration: metadataSectionSchema.optional().nullable(),
    })
    .optional()
    .nullable(),
});
export type CandidateConfig = z.infer<typeof candidateConfigSchema>;

const providerModelSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  isDefault: z.boolean().optional(),
  isSelectable: z.boolean().optional(),
});
const providerSnapshotEntrySchema = z.object({
  provider: z.string().trim().min(1),
  status: z.string(),
  enabled: z.boolean().optional(),
  models: z.array(providerModelSchema).optional(),
});
export const providerSnapshotEntriesSchema = z.array(providerSnapshotEntrySchema);
export type ProviderSnapshotEntry = z.infer<typeof providerSnapshotEntrySchema>;

export interface SummaryCandidate {
  provider: string;
  model?: string;
  thinkingOptionId?: string;
}

interface AvailableModel {
  id: string;
  aliases: string[];
  label: string;
  isDefault: boolean;
}

interface AvailableProvider {
  provider: string;
  models: AvailableModel[];
}

interface WaitOutcome {
  status: "idle" | "error" | "permission" | "timeout";
  lastMessage: string | null;
}

interface AgentHelper {
  waitForFinish(timeoutMs?: number): Promise<WaitOutcome>;
  archive(): Promise<{ archivedAt: string }>;
  detach(): Promise<void>;
}

const DEFAULT_MODEL_MATCHES: readonly { match: string; thinkingOptionId?: string }[] = [
  { match: "haiku" },
  { match: "gpt-5.4-mini", thinkingOptionId: "low" },
  { match: "minimax-m3" },
  { match: "nemotron-3-super" },
];

/** Manual metadataGeneration.providers entries from parsed daemon config, tolerating the legacy nested agents shape. */
export function metadataGenerationCandidates(config: CandidateConfig | undefined) {
  if (!config) return [];
  const section = config.metadataGeneration ?? config.agents?.metadataGeneration;
  const out: SummaryCandidate[] = [];
  const seen = new Set<string>();
  for (const raw of section?.providers ?? []) {
    const candidate: SummaryCandidate = { provider: raw.provider };
    if (raw.model) candidate.model = raw.model;
    if (raw.thinkingOptionId) candidate.thinkingOptionId = raw.thinkingOptionId;
    const key = `${candidate.provider}/${candidate.model ?? ""}/${candidate.thinkingOptionId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

function selectableModels(entry: ProviderSnapshotEntry) {
  if (entry.enabled === false || entry.status !== "ready" || !entry.models?.length) return [];
  return entry.models.flatMap((model) =>
    model.isSelectable === false
      ? []
      : [
          {
            id: model.id,
            aliases: model.aliases ?? [],
            label: model.label ?? "",
            isDefault: model.isDefault === true,
          },
        ],
  );
}

function matchesConfiguredModel(models: readonly AvailableModel[], requested: string) {
  const needle = requested.toLowerCase();
  return models.some(
    (model) => model.id.toLowerCase() === needle || model.aliases.some((alias) => alias.toLowerCase() === needle),
  );
}

function resolveManualCandidate(candidate: SummaryCandidate, entries: readonly ProviderSnapshotEntry[]) {
  const provider = entries.find((entry) => entry.provider.toLowerCase() === candidate.provider.toLowerCase());
  if (!provider) return undefined;
  if (provider.enabled === false || provider.status !== "ready") return undefined;
  const models = selectableModels(provider);
  if (candidate.model) return matchesConfiguredModel(models, candidate.model) ? candidate : undefined;
  const model = models.find((entryModel) => entryModel.isDefault) ?? models[0];
  return model ? { ...candidate, model: model.id } : undefined;
}

function filterManualCandidates(
  candidates: readonly SummaryCandidate[],
  entries: readonly ProviderSnapshotEntry[],
) {
  return candidates.flatMap((candidate) => {
    const resolved = resolveManualCandidate(candidate, entries);
    return resolved ? [resolved] : [];
  });
}

/** Automatic metadata model candidates: Paseo defaults first, then the source agent's provider default/available model. */
export function automaticCandidates(
  entries: readonly ProviderSnapshotEntry[] | null | undefined,
  sourceProvider?: string | null,
) {
  if (!entries?.length) return [];
  const available: AvailableProvider[] = [];
  for (const entry of entries) {
    const models = selectableModels(entry);
    if (models.length) available.push({ provider: entry.provider, models });
  }
  const out: SummaryCandidate[] = [];
  const seen = new Set<string>();
  for (const spec of DEFAULT_MODEL_MATCHES) {
    const needle = spec.match.toLowerCase();
    for (const providerEntry of available) {
      const model = providerEntry.models.find((candidate) => {
        const fields = [candidate.id, candidate.label, ...candidate.aliases];
        return fields.some((value) => value.toLowerCase().includes(needle));
      });
      if (!model) continue;
      const candidate: SummaryCandidate = { provider: providerEntry.provider, model: model.id };
      if (spec.thinkingOptionId) candidate.thinkingOptionId = spec.thinkingOptionId;
      const key = `${candidate.provider}/${candidate.model ?? ""}/${candidate.thinkingOptionId ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(candidate);
      }
      break;
    }
  }
  if (sourceProvider) {
    const source = available.find(
      (provider) => provider.provider.toLowerCase() === sourceProvider.toLowerCase(),
    );
    const model = source ? (source.models.find((candidate) => candidate.isDefault) ?? source.models[0]) : undefined;
    if (
      source &&
      model &&
      !out.some(
        (candidate) =>
          candidate.provider.toLowerCase() === source.provider.toLowerCase() &&
          candidate.model?.toLowerCase() === model.id.toLowerCase(),
      )
    ) {
      out.push({ provider: source.provider, model: model.id });
    }
  }
  return out;
}

/** Manual config candidates are tried first when available; an empty list uses defaults then the source provider. */
export function resolveModelCandidates(
  config: CandidateConfig | undefined,
  snapshotEntries: readonly ProviderSnapshotEntry[] | null | undefined,
  sourceProvider?: string | null,
) {
  const manual = metadataGenerationCandidates(config);
  if (manual.length) {
    return snapshotEntries ? filterManualCandidates(manual, snapshotEntries) : manual;
  }
  return automaticCandidates(snapshotEntries, sourceProvider);
}

async function candidateList(paseo: Paseo, cwd: string, sourceProvider?: string | null) {
  let config: CandidateConfig | undefined;
  try {
    const parsed = candidateConfigSchema.safeParse((await paseo.config.get()).config);
    if (parsed.success) config = parsed.data;
  } catch {
    config = undefined;
  }
  let entries: ProviderSnapshotEntry[] | undefined;
  try {
    const snapshot = await paseo.providers.snapshot({ cwd });
    const parsed = providerSnapshotEntriesSchema.safeParse(snapshot.entries);
    if (parsed.success) entries = parsed.data;
  } catch {
    entries = undefined;
  }
  return resolveModelCandidates(config, entries, sourceProvider);
}

async function waitFor<T>(promise: Promise<T>, signal?: AbortSignal) {
  if (!signal) return promise;
  if (signal.aborted) throw new Error("Summary aborted");
  const { promise: aborted, reject } = Promise.withResolvers<never>();
  const onAbort = () => reject(new Error("Summary aborted"));
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function archiveHelper(helper: AgentHelper) {
  try {
    await helper.archive();
  } catch {
    try {
      await helper.detach();
    } catch {
      // The helper may already be archived or unreachable.
    }
  }
}

export interface SummaryRunOptions {
  paseo: Paseo;
  cwd: string;
  text: string;
  sourceProvider?: string | null;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Try each candidate model within the shared deadline; returns undefined when no model succeeds. */
export async function runSummary(options: SummaryRunOptions) {
  const { paseo, cwd, text, signal } = options;
  const deadline = Date.now() + (options.timeoutMs ?? SUMMARY_TIMEOUT_MS);
  const candidates = await candidateList(paseo, cwd, options.sourceProvider);
  if (!candidates.length) return undefined;
  const prompt = buildSummaryPrompt(text);
  for (const candidate of candidates) {
    if (signal?.aborted || Date.now() >= deadline) return undefined;
    if (!candidate.model) continue;
    const label = `${candidate.provider}/${candidate.model}`;
    const config: { provider: string; thinkingOptionId?: string } = { provider: label };
    if (candidate.thinkingOptionId) config.thinkingOptionId = candidate.thinkingOptionId;
    let helper: AgentHelper | undefined;
    try {
      helper = await paseo.agents.create({
        config,
        cwd,
        prompt,
        outputSchema: SUMMARY_OUTPUT_SCHEMA,
        background: true,
        metadata: { "paseo-inbox-panel.helper": true },
      });
      if (signal?.aborted) return undefined;
      const remaining = Math.max(1, deadline - Date.now());
      const result = await waitFor(helper.waitForFinish(remaining), signal);
      if (result.status === "idle" && result.lastMessage) {
        const response = parseSummaryResponse(result.lastMessage);
        if (response) return { response, model: label };
      }
    } catch (err) {
      if (!signal?.aborted) {
        console.error(
          "[paseo-inbox-panel] update summary attempt failed",
          label,
          err instanceof Error ? err.name : "Error",
        );
      }
    } finally {
      if (helper) await archiveHelper(helper);
    }
  }
  return undefined;
}

export interface SummaryJob {
  paseo: Paseo;
  workspaceId: string;
  turnId: string;
  cwd: string;
  sourceProvider?: string | null;
  text: string;
  onResult: (response: SummaryResponse | undefined, model: string | undefined) => void;
}

/** Coalesces work per workspace and limits concurrent summaries; dispose aborts in-flight helpers. */
export class SummaryCoordinator {
  private readonly pending = new Map<string, SummaryJob>();
  private readonly active = new Map<string, AbortController>();
  private activeCount = 0;
  private disposed = false;
  private readonly maxConcurrent: number;
  private readonly timeoutMs: number | undefined;

  constructor(options: { maxConcurrent?: number; timeoutMs?: number } = {}) {
    this.maxConcurrent = options.maxConcurrent ?? 2;
    this.timeoutMs = options.timeoutMs;
  }

  enqueue(job: SummaryJob) {
    if (this.disposed) return;
    this.pending.set(job.workspaceId, job);
    this.drain();
  }

  private drain() {
    if (this.disposed) return;
    while (this.activeCount < this.maxConcurrent) {
      let next: SummaryJob | undefined;
      for (const [workspaceId, job] of this.pending) {
        if (!this.active.has(workspaceId)) {
          next = job;
          break;
        }
      }
      if (!next) break;
      const workspaceId = next.workspaceId;
      this.pending.delete(workspaceId);
      const controller = new AbortController();
      this.active.set(workspaceId, controller);
      this.activeCount++;
      void this.run(next, controller).catch((err) => {
        console.error(
          "[paseo-inbox-panel] update summary failed",
          err instanceof Error ? err.name : "Error",
        );
      });
    }
  }

  private async run(job: SummaryJob, controller: AbortController) {
    let response: SummaryResponse | undefined;
    let model: string | undefined;
    try {
      const result = await runSummary({
        paseo: job.paseo,
        cwd: job.cwd,
        text: job.text,
        sourceProvider: job.sourceProvider,
        signal: controller.signal,
        timeoutMs: this.timeoutMs,
      });
      response = result?.response;
      model = result?.model;
    } catch (err) {
      if (!controller.signal.aborted) {
        console.error(
          "[paseo-inbox-panel] update summary failed",
          err instanceof Error ? err.name : "Error",
        );
      }
    }
    try {
      if (!this.disposed && !controller.signal.aborted) job.onResult(response, model);
    } finally {
      if (this.active.get(job.workspaceId) === controller) {
        this.active.delete(job.workspaceId);
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.drain();
      }
    }
  }

  dispose() {
    this.disposed = true;
    this.pending.clear();
    for (const controller of this.active.values()) controller.abort();
    this.active.clear();
    this.activeCount = 0;
  }
}
