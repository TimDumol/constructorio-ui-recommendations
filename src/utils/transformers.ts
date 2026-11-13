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
  RecommendationPageData,
} from '../types';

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

function transformAgenticChip(choice: any): AgenticChip | null {
  if (!isString(choice?.id) || !isString(choice?.label) || !Array.isArray(choice?.item_ids)) {
    return null;
  }

  return { id: choice.id, label: choice.label, itemIds: choice.item_ids.filter(isString) };
}

export function transformAgentic(
  agentic: any,
  options: { itemFieldGetters?: Partial<ItemFieldGetters> } = {},
): Agentic | undefined {
  if (!agentic || !isString(agentic.type)) return undefined;

  const choices = agentic.follow_up_refinement?.choices;
  const chips = (Array.isArray(choices) ? choices : [])
    .map(transformAgenticChip)
    .filter((chip): chip is AgenticChip => chip !== null);
  if (!chips.length) return undefined;

  const results = (Array.isArray(agentic.results) ? agentic.results : [])
    .filter((result: any) => result?.data && isString(result.data.id))
    .map((result: ApiItem) => transformResultItem(result, options));

  return {
    type: agentic.type,
    title: isString(agentic.title) ? agentic.title : undefined,
    message: isString(agentic.message) ? agentic.message : undefined,
    chips,
    results,
  };
}

export function transformRecommendationResponse(
  res: ApiRecommendationsResponse,
  options?: { itemFieldGetters: Partial<ItemFieldGetters> },
): Nullable<RecommendationsData> {
  const { response, request, result_id: resultId } = res;

  if (!response || !request) return null;

  return {
    resultId,
    request,
    response: {
      results: (response.results as ApiItem[]).map((result) =>
        transformResultItem(result, options),
      ),
      totalNumResults: response.total_num_results,
      pod: response.pod && transformPodData(response.pod),
      agentic: transformAgentic(response.agentic, options),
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
