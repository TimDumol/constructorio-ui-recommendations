import {
  Nullable,
  Item,
  Variation,
  Pod,
  RecommendationsData,
  ApiItem,
  ApiVariation,
  ApiPod,
  ApiRecommendationsResponse,
  ApiRecommendationPagePod,
  ApiRecommendationPageResponse,
  ItemFieldGetters,
  Agentic,
  AgenticChip,
  AgenticConstraint,
  AgenticPlan,
  AgenticPlanLine,
  AgenticPlans,
  RecommendationPageData,
} from '../types';
import { RENDERED_AGENTIC_TYPES } from '../constants';

export function transformPodData(podData: ApiPod): Pod {
  // Explicitly extract known properties to ensure correct mapping
  // eslint-disable-next-line @typescript-eslint/naming-convention
  const { id, display_name, channels } = podData;

  return {
    id,
    displayName: display_name,
    channels,
    ...podData,
  };
}

export function transformResultVariation(
  variation: ApiVariation,
  options: { itemFieldGetters?: Partial<ItemFieldGetters> } = {},
): Variation {
  const {
    url,
    image_url: imageUrl,
    group_ids: groupIds,
    description,
    facets,
    variation_id: variationId,
    ...otherMetadataFields
  }: any = variation.data;
  const { itemFieldGetters } = options;

  return {
    name: variation.value,

    // Flatten the data object
    variationId,
    url,
    imageUrl,
    description,

    // itemFieldGetters
    price: itemFieldGetters?.getPrice?.(variation),
    salePrice: itemFieldGetters?.getSalePrice?.(variation),

    // Remaining unmapped metadata fields
    data: otherMetadataFields,
  };
}

export function transformResultItem(
  resultItem: ApiItem,
  options: { itemFieldGetters?: Partial<ItemFieldGetters> } = {},
): Item {
  const {
    id: itemId,
    image_url: imageUrl,
    group_ids: groupIds,
    variation_id: variationId,
    url,
    description,
    facets,
    groups,
    ...otherMetadataFields
  }: any = resultItem.data;
  const { itemFieldGetters } = options;

  return {
    name: resultItem.value,
    matchedTerms: resultItem.matched_terms,
    isSlotted: resultItem.is_slotted,
    labels: resultItem.labels,
    variations: resultItem.variations?.map((variation: ApiVariation) =>
      transformResultVariation(variation, options),
    ),
    strategy: resultItem.strategy,

    // Flatten the data object
    id: itemId,
    variationId,
    url,
    imageUrl,
    description,
    groupIds,

    // Flatten the labels object
    slCampaignId: resultItem.labels?.sl_campaign_id as string | undefined,
    slCampaignOwner: resultItem.labels?.sl_campaign_owner as string | undefined,

    // Flatten the strategy object
    strategyId: resultItem.strategy?.id,

    // itemFieldGetters
    price: itemFieldGetters?.getPrice?.(resultItem),
    salePrice: itemFieldGetters?.getSalePrice?.(resultItem),

    // Remaining unmapped metadata fields
    data: otherMetadataFields,
  };
}

const isString = (value: unknown): value is string => typeof value === 'string';

/**
 * Chips this library can show. A chip with any `action` is dropped: v1 implements no action, and
 * the RFC says a client doesn't render a chip whose `action.type` it doesn't know.
 */
function transformAgenticChip(chip: any, resolvableIds: Set<string>): AgenticChip | null {
  if (!isString(chip?.id) || !isString(chip?.label) || !Array.isArray(chip?.item_ids)) {
    return null;
  }

  if (chip.action !== undefined) return null;

  // Skip ids the client can't resolve; keep the first occurrence of a repeated id
  const itemIds = [...new Set<string>(chip.item_ids.filter(isString))].filter((id) =>
    resolvableIds.has(id),
  );
  if (!itemIds.length) return null;

  return {
    id: chip.id,
    label: chip.label,
    text: isString(chip.text) ? chip.text : undefined,
    itemIds,
  };
}

function transformItemNotes(notes: any): Record<string, string> {
  const itemNotes: Record<string, string> = {};
  (Array.isArray(notes) ? notes : []).forEach((note: any) => {
    if (isString(note?.item_id) && isString(note?.text) && !(note.item_id in itemNotes)) {
      itemNotes[note.item_id] = note.text;
    }
  });

  return itemNotes;
}

const isNumber = (value: unknown): value is number => typeof value === 'number';

/**
 * A plan this library can show, or null. A line with no `state` must resolve to a tile: "add all"
 * can't add an item it has no data for, so a plan with an unresolvable required line is dropped
 * (the server only sends whole plans; this guards a client that lost a tile). `seed` and
 * `in_cart` lines aren't in the response and resolve to no tile.
 */
const optionalString = (value: unknown) => (isString(value) ? value : undefined);
const optionalNumber = (value: unknown) => (isNumber(value) ? value : undefined);

/** A line, or null when it has no tile to add; `seed` and `in_cart` lines need none */
function transformAgenticPlanLine(line: any, tiles: Map<string, Item>): AgenticPlanLine | null {
  const item = line.state ? undefined : tiles.get(line.item_id);
  if (!line.state && !item) return null;

  return {
    itemId: line.item_id,
    variationId: optionalString(line.variation_id),
    qty: line.qty,
    unit: optionalString(line.unit),
    role: optionalString(line.role),
    step: optionalNumber(line.step),
    slot: optionalString(line.slot),
    optional: line.optional === true || undefined,
    note: optionalString(line.note),
    state: optionalString(line.state),
    item,
  };
}

/**
 * A plan this library can show, or null. "Add all" can't add an item it has no data for, so a
 * plan with an unresolvable required line is dropped (the server only sends whole plans; this
 * guards a client that lost a tile).
 */
function transformAgenticPlan(plan: any, tiles: Map<string, Item>): AgenticPlan | null {
  if (!isString(plan?.id) || !isString(plan?.label) || !Array.isArray(plan?.lines)) return null;
  if (!isString(plan.add_all?.id)) return null;
  if (!plan.lines.every((line: any) => isString(line?.item_id) && isNumber(line?.qty))) {
    return null;
  }

  const resolved = plan.lines.map((line: any) => transformAgenticPlanLine(line, tiles));
  if (resolved.some((line: any, n: number) => line === null && !plan.lines[n].optional)) {
    return null;
  }

  return {
    id: plan.id,
    label: plan.label,
    title: optionalString(plan.title),
    text: optionalString(plan.text),
    servings: optionalNumber(plan.servings),
    prepTimeMinutes: optionalNumber(plan.prep_time_minutes),
    cookTimeMinutes: optionalNumber(plan.cook_time_minutes),
    steps: Array.isArray(plan.steps) ? plan.steps.filter(isString) : [],
    lines: resolved.filter((line: AgenticPlanLine | null): line is AgenticPlanLine => !!line),
    addAllId: plan.add_all.id,
  };
}

function transformAgenticPlans(
  agentic: any,
  shown: Array<Item>,
  agenticResults: Array<Item>,
  itemNotes: Record<string, string>,
): AgenticPlans | undefined {
  // first tile per id: a plan line names an item, and "add all" adds the line's variation
  const tiles = new Map<string, Item>();
  shown.forEach((tile) => {
    if (!tiles.has(tile.id)) tiles.set(tile.id, tile);
  });
  const plans = (Array.isArray(agentic.plans) ? agentic.plans : [])
    .map((plan: any) => transformAgenticPlan(plan, tiles))
    .filter((plan: AgenticPlan | null): plan is AgenticPlan => plan !== null);
  if (!plans.length) return undefined;

  const constraints: Array<AgenticConstraint> = (
    Array.isArray(agentic.constraints) ? agentic.constraints : []
  )
    .filter((c: any) => isString(c?.type) && isString(c?.text) && Array.isArray(c?.item_ids))
    .map((c: any) => ({
      id: isString(c.id) ? c.id : undefined,
      type: c.type,
      itemIds: c.item_ids.filter(isString),
      text: c.text,
    }));
  const defaultPlanId = plans.some(({ id }: AgenticPlan) => id === agentic.default_plan_id)
    ? agentic.default_plan_id
    : undefined;

  return {
    type: agentic.type,
    title: isString(agentic.title) ? agentic.title : undefined,
    text: isString(agentic.text) ? agentic.text : undefined,
    plans,
    defaultPlanId,
    constraints,
    itemNotes,
    results: agenticResults,
  };
}

/**
 * Reads `response.agentic`. Returns undefined, so the pod renders classic, when the block is
 * missing, its `type` isn't one this library renders, or no chip survives.
 * Reserved fields (`default_chip_id`, `chips[].action`) and unknown fields are ignored.
 */
export function transformAgentic(
  agentic: any,
  results: Array<Item>,
  options: { itemFieldGetters?: Partial<ItemFieldGetters> } = {},
): Agentic | undefined {
  if (!agentic || typeof agentic !== 'object' || !isString(agentic.type)) return undefined;
  if (!RENDERED_AGENTIC_TYPES.includes(agentic.type)) return undefined;

  const agenticResults: Array<Item> = (Array.isArray(agentic.results) ? agentic.results : [])
    .filter((result: any) => result?.data && isString(result.data.id))
    .map((result: ApiItem) => transformResultItem(result, options));

  const resolvableIds = new Set([...results, ...agenticResults].map(({ id }) => id));
  const itemNotes = transformItemNotes(agentic.item_notes);

  if (agentic.type === 'recipe' || agentic.type === 'routine') {
    return transformAgenticPlans(
      agentic,
      [...results, ...agenticResults],
      agenticResults,
      itemNotes,
    );
  }

  const chips = (Array.isArray(agentic.chips) ? agentic.chips : [])
    .map((chip: any) => transformAgenticChip(chip, resolvableIds))
    .filter((chip: AgenticChip | null): chip is AgenticChip => chip !== null);
  if (!chips.length) return undefined;

  return {
    type: 'intent_groups',
    title: isString(agentic.title) ? agentic.title : undefined,
    text: isString(agentic.text) ? agentic.text : undefined,
    chips,
    itemNotes,
    results: agenticResults,
  };
}

export function transformRecommendationResponse(
  res: ApiRecommendationsResponse,
  options?: { itemFieldGetters: Partial<ItemFieldGetters> },
): Nullable<RecommendationsData> {
  const { response, request, result_id: resultId } = res;

  if (!response || !request) return null;

  const results = (response.results as ApiItem[]).map((result) =>
    transformResultItem(result, options),
  );

  return {
    resultId,
    request,
    response: {
      results,
      totalNumResults: response.total_num_results,
      pod: response.pod && transformPodData(response.pod),
      agentic: transformAgentic(response.agentic, results, options),
    },
    rawApiResponse: res,
  } as RecommendationsData; // Type override due to partials in client-js
}

/**
 * Convert one pod of a page response into the single-pod response shape, so it can be rendered
 * and tracked like a `getRecommendations` response. The pod's own `result_id` is used, never the
 * page's.
 */
export function toPodRecommendationsResponse(
  pod: ApiRecommendationPagePod,
): ApiRecommendationsResponse {
  const response = pod.response || { results: [], total_num_results: 0 };

  return {
    request: { ...pod.request, pod_id: pod.pod_id },
    response: {
      ...response,
      results: response.results || [],
      pod: response.pod || { id: pod.pod_id, display_name: pod.pod_id },
    },
    result_id: pod.result_id,
  } as ApiRecommendationsResponse;
}

export function transformRecommendationPageResponse(
  res: ApiRecommendationPageResponse,
  options?: { itemFieldGetters: Partial<ItemFieldGetters> },
): Nullable<RecommendationPageData> {
  const { response, result_id: resultId } = res;

  if (!response || !Array.isArray(response.pods)) return null;

  return {
    resultId,
    pageId: response.page_id,
    displayName: response.display_name,
    pageType: response.page_type,
    pods: response.pods
      .map((pod) => transformRecommendationResponse(toPodRecommendationsResponse(pod), options))
      .filter((pod): pod is RecommendationsData => pod !== null),
    rawApiResponse: res,
  };
}
