import { RENDERED_AGENTIC_TYPES } from '../constants';
import {
  Agentic,
  AgenticChip,
  AgenticPlan,
  AgenticPlanLine,
  AgenticPlans,
  Item,
  RecommendationPageParameters,
  RecommendationPagePodOverride,
  RecommendationsParameters,
} from '../types';

/**
 * Sends the library's own `fmt_options[agentic_types]`. An integrator-set value is replaced: the
 * library must render every type it lists.
 */
export function withAgenticOptIn(
  parameters?: RecommendationsParameters,
): RecommendationsParameters {
  return {
    ...parameters,
    fmtOptions: { ...parameters?.fmtOptions, agentic_types: [...RENDERED_AGENTIC_TYPES] },
  };
}

/**
 * Same as `withAgenticOptIn` for a page, repeated into every pod override that replaces
 * `fmt_options` (an override with `fmtOptions` or `hiddenFields`), since overrides aren't merged.
 */
export function withPageAgenticOptIn(
  parameters?: RecommendationPageParameters,
): RecommendationPageParameters {
  const page = withAgenticOptIn(parameters) as RecommendationPageParameters;
  const podOverrides = parameters?.podOverrides;

  if (!podOverrides) return page;

  const overrides: Record<string, RecommendationPagePodOverride> = {};
  Object.entries(podOverrides).forEach(([podId, override]) => {
    overrides[podId] =
      override && (override.fmtOptions || override.hiddenFields)
        ? {
            ...override,
            fmtOptions: { ...override.fmtOptions, agentic_types: [...RENDERED_AGENTIC_TYPES] },
          }
        : override;
  });

  return { ...page, podOverrides: overrides };
}

export function isSponsored(item: Item): boolean {
  return !!item.slCampaignId;
}

/**
 * The tiles a selected chip shows: every tile carrying each of the chip's ids, in chip order, from
 * `results` then `agentic.results`. Tiles are never collapsed by id, so variations that share an
 * id all show. Sponsored tiles in `results` that aren't in the chip keep their index (RFC Open
 * question 8, implemented as proposed).
 */
export function getChipItems(
  results: Array<Item>,
  agentic: Agentic | undefined,
  chip: AgenticChip | undefined,
): Array<Item> {
  if (!agentic || !chip || agentic.type !== 'intent_groups') return results;

  const tilesById = new Map<string, Array<Item>>();
  [...results, ...agentic.results].forEach((item) => {
    tilesById.set(item.id, [...(tilesById.get(item.id) ?? []), item]);
  });

  const chipItems = chip.itemIds.flatMap((id) => tilesById.get(id) ?? []);
  const chipIds = new Set(chip.itemIds);

  results.forEach((item, index) => {
    if (isSponsored(item) && !chipIds.has(item.id)) {
      chipItems.splice(Math.min(index, chipItems.length), 0, item);
    }
  });

  return chipItems;
}

/** Shows each item's note as the card's description, wherever the item is shown */
export function applyItemNotes(items: Array<Item>, agentic: Agentic | undefined): Array<Item> {
  if (!agentic) return items;

  return items.map((item) => {
    const note = agentic.itemNotes[item.id];

    return note ? { ...item, description: note, agenticNote: note } : item;
  });
}

/**
 * The lines "add all" sends: every line except those already in the cart. The seed line is
 * included with its quantity; the vision's mockups disagree on this (one leaves the seed out,
 * another adds it twice).
 */
export function addAllLines(plan: AgenticPlan): Array<AgenticPlanLine> {
  return plan.lines.filter(({ state }) => state !== 'in_cart');
}

/** A plan type has no "nothing selected" state: the selected plan, the default, or the first */
export function getShownPlan(
  agentic: AgenticPlans | undefined,
  selectedId: string | undefined,
): AgenticPlan | undefined {
  if (!agentic) return undefined;

  return (
    agentic.plans.find(({ id }) => id === selectedId) ||
    agentic.plans.find(({ id }) => id === agentic.defaultPlanId) ||
    agentic.plans[0]
  );
}

/** The tiles a plan shows: its lines that resolve to an item */
export function planItems(plan: AgenticPlan | undefined): Array<Item> {
  return (plan?.lines ?? []).flatMap(({ item }) => (item ? [item] : []));
}
