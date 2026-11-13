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
  AgenticLook,
  AgenticOutfit,
  AgenticSlot,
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

/**
 * `outfit`: a look per chip. A slot keeps its resolvable ids, shown one first; a look with an empty
 * slot is dropped with its chip, since a look missing a piece isn't a look.
 */
function transformOutfit(
  agentic: any,
  parsed: {
    chips: Array<AgenticChip>;
    itemNotes: Record<string, string>;
    results: Array<Item>;
    resolvableIds: Set<string>;
  },
): AgenticOutfit | undefined {
  const { chips, itemNotes, results, resolvableIds } = parsed;
  const looks: Array<AgenticLook> = [];
  (Array.isArray(agentic.looks) ? agentic.looks : []).forEach((look: any) => {
    if (!isString(look?.chip_id) || !isString(look?.add_id) || !Array.isArray(look?.slots)) return;
    if (!chips.some(({ id }) => id === look.chip_id)) return;
    const slots: Array<AgenticSlot> = look.slots
      .filter(
        (slot: any) => isString(slot?.id) && isString(slot?.label) && Array.isArray(slot?.item_ids),
      )
      .map((slot: any) => ({
        id: slot.id,
        label: slot.label,
        itemIds: [...new Set<string>(slot.item_ids.filter(isString))].filter((id) =>
          resolvableIds.has(id),
        ),
      }));
    if (!slots.length || slots.some(({ itemIds }) => !itemIds.length)) return;
    looks.push({ chipId: look.chip_id, addId: look.add_id, slots });
  });
  const lookChips = chips.filter(({ id }) => looks.some(({ chipId }) => chipId === id));
  if (!lookChips.length) return undefined;

  const defaultChipId = lookChips.some(({ id }) => id === agentic.default_chip_id)
    ? agentic.default_chip_id
    : lookChips[0].id;

  return {
    type: 'outfit',
    title: isString(agentic.title) ? agentic.title : undefined,
    text: isString(agentic.text) ? agentic.text : undefined,
    chips: lookChips,
    looks,
    defaultChipId,
    ownedItemIds: (Array.isArray(agentic.owned_item_ids) ? agentic.owned_item_ids : []).filter(
      (id: unknown) => isString(id) && resolvableIds.has(id),
    ),
    itemNotes,
    results,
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
  const chips = (Array.isArray(agentic.chips) ? agentic.chips : [])
    .map((chip: any) => transformAgenticChip(chip, resolvableIds))
    .filter((chip: AgenticChip | null): chip is AgenticChip => chip !== null);
  if (!chips.length) return undefined;

  const itemNotes: Record<string, string> = {};
  (Array.isArray(agentic.item_notes) ? agentic.item_notes : []).forEach((note: any) => {
    if (isString(note?.item_id) && isString(note?.text) && !(note.item_id in itemNotes)) {
      itemNotes[note.item_id] = note.text;
    }
  });

  if (agentic.type === 'outfit') {
    return transformOutfit(agentic, { chips, itemNotes, results: agenticResults, resolvableIds });
  }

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
