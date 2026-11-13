/**
 * SPIKE (u7): the RFC's reserved parts, built on the wire format.
 * - chip actions (`refine`, `ask`, `open_agent`, `expand`) and the opt-in values that gate them;
 * - the "Ask anything" hand-off to ASA and its `ai_agent_button_click`;
 * - late content: the RFC's five merge rules, literally, plus the guards the RFC defers to "the
 *   RFC that first sends promises";
 * - search's `agentic_promises` entry shape, fired as is.
 * Everything here works on raw API objects, so the merge is the RFC's text and nothing else.
 */
import { RENDERED_AGENTIC_TYPES } from '../constants';

// ---------- opt-in values ----------

/**
 * The RFC: "the RFC that first sends an action adds the opt-in value a client must list". New
 * `fmt_options` keys are a 400 on servers that don't know them, unknown values are ignored, so a
 * capability can only ride as a value of `agentic_types`. Spike scheme: `<type>.<capability>`.
 */
export const CAPABILITY_SEPARATOR = '.';
export const INTENT_GROUPS_CAPABILITIES = [
  'refine',
  'ask',
  'open_agent',
  'expand',
  'default_chip',
] as const;
export type Capability = (typeof INTENT_GROUPS_CAPABILITIES)[number];

export function optInValues(
  types: ReadonlyArray<string>,
  capabilities: Partial<Record<string, ReadonlyArray<string>>>,
): Array<string> {
  return types.flatMap((type) => [
    type,
    ...(capabilities[type] ?? []).map((cap) => `${type}${CAPABILITY_SEPARATOR}${cap}`),
  ]);
}

/** The RFC's limit on `fmt_options[agentic_types]` */
export const MAX_AGENTIC_TYPES_VALUES = 10;

// ---------- chip actions ----------

export type ChipActionType = 'items' | 'refine' | 'ask' | 'open_agent' | 'expand' | 'unknown';

export function chipActionType(rawChip: any): ChipActionType {
  const type = rawChip?.action?.type;
  if (type === undefined) return 'items';
  if (['refine', 'ask', 'open_agent', 'expand'].includes(type)) return type;

  return 'unknown';
}

/**
 * `refine`: the RFC gives only `filter` "in the same schema as ASA's
 * `AgentInsightsRefinementChoice.filter`". ASA's rule for applying one is "replace the
 * `page_context.filters` entry with the same name, or add it". On a pod, the nearest thing is
 * the pod's own `filters` parameter, so the spike re-requests the pod with it.
 */
export function refinedPodParameters(
  parameters: Record<string, any>,
  rawChip: any,
): Record<string, any> {
  const { filter } = rawChip.action;

  return {
    ...parameters,
    filters: { ...(parameters.filters ?? {}), [filter.name]: filter.value },
  };
}

// ---------- hand-off to ASA ----------

export interface HandoffContext {
  podId: string;
  resultId: string;
  /** the chip selected when the entry point was tapped */
  selectedCtaId?: string;
  seedItemId: string;
  /** the `cta_id` of the entry point itself, when it is a chip (`ask`, `open_agent`) */
  entryCtaId?: string;
}

/**
 * ASA's chat call as the RFC's context would need it. ASA's public schema has nowhere to put the
 * context (`ChatRequestBody`, `AgentInsightsPageContext` are `additionalProperties: false`), so
 * the spike puts it under `page_context.recommendations_context`; the validator shows ASA rejects
 * it. `shopper_input` is required (minLength 1): "Ask anything" with nothing typed has no body.
 */
export function buildAsaChatRequest(
  ctx: HandoffContext,
  options: { domain: string; shopperInput?: string; includeContext: boolean },
) {
  const pageContext: Record<string, any> = { page_type: 'pdp', item_id: ctx.seedItemId };
  if (options.includeContext) {
    pageContext.recommendations_context = {
      pod_id: ctx.podId,
      result_id: ctx.resultId,
      ...(ctx.selectedCtaId ? { cta_id: ctx.selectedCtaId } : {}),
    };
  }

  return {
    method: 'POST',
    path: '/v1/agent_insights/chat',
    body: {
      ...(options.shopperInput !== undefined ? { shopper_input: options.shopperInput } : {}),
      page_context: pageContext,
      parameters: { domain: options.domain },
    },
  };
}

/**
 * `ai_agent_button_click` as the RFC's Tracking table proposes it (wire field names). `seedAs`:
 * the RFC says `item_id`; recommendation events call the seed `seed_item_ids`.
 */
export function buildAgentButtonClick(
  ctx: HandoffContext,
  agentDomain: string,
  seedAs: 'item_id' | 'seed_item_ids' = 'item_id',
) {
  return {
    mode: 'chat',
    agent_domain: agentDomain,
    page_type: 'pdp',
    position_on_page: 'recommendations_pod',
    pod_id: ctx.podId,
    result_id: ctx.resultId,
    ...(ctx.selectedCtaId ? { cta_id: ctx.selectedCtaId } : {}),
    ...(seedAs === 'item_id' ? { item_id: ctx.seedItemId } : { seed_item_ids: [ctx.seedItemId] }),
  };
}

// ---------- late content: the five merge rules, literally ----------

export interface MergeResult {
  agentic: any | undefined;
  /** what the rules did, for the report */
  effects: Array<string>;
}

function isCompleteBlock(fragment: any): boolean {
  if (!fragment?.type || !fragment.title || !fragment.text) return false;
  if (fragment.type === 'intent_groups')
    return Array.isArray(fragment.chips) && fragment.chips.length > 0;

  return true;
}

/**
 * Rules from "Reserved: `agentic_promises`":
 * 1. No `agentic` yet: the fragment must be a complete block, rendered as new.
 * 2. A fragment with a different `type` replaces the block.
 * 3. Same `type`: `title` and `text` replace; `chips` merge by `id` (known id replaces, new id
 *    appends); `agentic.results` appends items whose `data.id` isn't already in `results` or
 *    `agentic.results`; `item_notes` merge by `item_id`.
 * 4. `results` never changes (it isn't an input here).
 * 5. The server guarantees chips resolve; clients ignore what they can't resolve.
 */
export function mergeAgenticFragment(
  current: any | undefined,
  fragment: any,
  results: ReadonlyArray<any>,
): MergeResult {
  const effects: Array<string> = [];
  if (!current) {
    if (!isCompleteBlock(fragment)) {
      effects.push('rule1:incomplete_fragment_dropped');

      return { agentic: undefined, effects };
    }
    effects.push('rule1:rendered_as_new');

    return { agentic: fragment, effects };
  }
  if (fragment.type !== current.type) {
    effects.push(`rule2:type_${current.type}_replaced_by_${fragment.type}`);

    return { agentic: fragment, effects };
  }

  const merged: any = { ...current };
  // "replace": a field the fragment omits (optional fields are omitted, never null) is kept
  ['title', 'text'].forEach((key) => {
    if (fragment[key] !== undefined) {
      if (fragment[key] !== current[key]) effects.push(`rule3:${key}_replaced`);
      merged[key] = fragment[key];
    }
  });

  if (Array.isArray(fragment.chips)) {
    const chips = [...(current.chips ?? [])];
    fragment.chips.forEach((chip: any) => {
      const at = chips.findIndex((c) => c.id === chip.id);
      if (at >= 0) {
        chips[at] = chip;
        effects.push(`rule3:chip_${chip.id}_replaced`);
      } else {
        chips.push(chip);
        effects.push(`rule3:chip_${chip.id}_appended`);
      }
    });
    merged.chips = chips;
  }

  if (Array.isArray(fragment.results)) {
    const known = new Set([...results, ...(current.results ?? [])].map((r: any) => r?.data?.id));
    const appended = [...(current.results ?? [])];
    fragment.results.forEach((r: any) => {
      if (known.has(r?.data?.id)) {
        effects.push(`rule3:result_${r?.data?.id}_skipped_known_id`);

        return;
      }
      known.add(r?.data?.id);
      appended.push(r);
    });
    if (appended.length) merged.results = appended;
  }

  if (Array.isArray(fragment.item_notes)) {
    const notes = [...(current.item_notes ?? [])];
    fragment.item_notes.forEach((note: any) => {
      const at = notes.findIndex((n) => n.item_id === note.item_id);
      if (at >= 0) notes[at] = note;
      else notes.push(note);
    });
    merged.item_notes = notes;
  }

  // anything else the fragment carries (default_chip_id, a later type's fields) isn't covered
  Object.keys(fragment)
    .filter((key) => !['type', 'title', 'text', 'chips', 'results', 'item_notes'].includes(key))
    .forEach((key) => effects.push(`unruled_field:${key}`));

  return { agentic: merged, effects };
}

/** After a merge: does the selected chip still exist, and did what it shows change? */
export function reconcileSelection(
  before: any | undefined,
  after: any | undefined,
  selectedChipId: string | null,
): { selectedChipId: string | null; effect: string } {
  if (!selectedChipId) return { selectedChipId, effect: 'none_selected' };
  const prev = before?.chips?.find((c: any) => c.id === selectedChipId);
  const next = after?.chips?.find((c: any) => c.id === selectedChipId);
  if (!next) return { selectedChipId: null, effect: 'selected_chip_vanished' };
  if (JSON.stringify(prev) !== JSON.stringify(next)) {
    return { selectedChipId, effect: 'selected_chip_changed_under_shopper' };
  }

  return { selectedChipId, effect: 'unchanged' };
}

// ---------- the guards the RFC defers to a later RFC ----------

export interface PromiseFireContext {
  /** the parent pod response's `result_id` */
  parentResultId: string;
  /** a token the host bumps on navigation (SPA route change, new seed) */
  navigationToken: number;
  firedAt: number;
  deadlineMs: number;
}

export interface GuardState {
  navigationToken: number;
  now: number;
  /** result_ids of fragments already merged into this pod's block */
  mergedFragmentIds: Set<string>;
  currentParentResultId: string;
}

/** Spike guard: everything the RFC lists under "that RFC must also cover" that a client can check */
export function shouldMerge(
  fire: PromiseFireContext,
  fragmentResultId: string,
  state: GuardState,
): { merge: boolean; reason: string } {
  if (fire.navigationToken !== state.navigationToken) return { merge: false, reason: 'navigated' };
  if (fire.parentResultId !== state.currentParentResultId) {
    return { merge: false, reason: 'parent_replaced' };
  }
  if (state.now - fire.firedAt > fire.deadlineMs) return { merge: false, reason: 'past_deadline' };
  if (state.mergedFragmentIds.has(fragmentResultId)) return { merge: false, reason: 'duplicate' };

  return { merge: true, reason: 'ok' };
}

/** A fragment of a type the client doesn't render: per "Unknown `type`: ignore `agentic`" */
export function rendersType(agentic: any | undefined): boolean {
  return !!agentic && RENDERED_AGENTIC_TYPES.includes(agentic.type);
}

// ---------- search's promise shape ----------

export interface SearchShapePromise {
  pod: { id: string; display_name: string };
  mode: string;
  method: string;
  callback_url: string;
  body: Record<string, any>;
}

/** Search's contract: fire `callback_url` with `body` as is; no merge, no shared state */
export function fireSearchShapePromise(
  promise: SearchShapePromise,
  fetchImpl: (url: string, init: Record<string, any>) => Promise<any>,
) {
  return fetchImpl(promise.callback_url, {
    method: promise.method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(promise.body),
  });
}

/**
 * What a client can render from ASA's `AgentInsightsResponse` next to the pod: the first
 * `item_results` set with its own title/text, and `follow_up_refinement.choices` as chips.
 * Every set carries ASA's `result_id` for the underlying Constructor call, not the pod's.
 */
export function asaResponseToModule(asa: any) {
  const set = asa?.item_results?.[0];

  return {
    asaResultId: asa?.result_id,
    itemsResultId: set?.result_id,
    title: set?.title,
    text: set?.text ?? asa?.message,
    itemIds: (set?.response?.results ?? []).map((r: any) => r?.data?.id),
    choices: (asa?.follow_up_refinement?.choices ?? []).map((c: any) => ({
      label: c.label,
      filter: c.filter,
    })),
  };
}
