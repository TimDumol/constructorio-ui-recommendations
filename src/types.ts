import ConstructorIOClient, {
  Nullable,
  Item as ApiItem,
  ConstructorClientOptions,
  RecommendationsResponse as ApiRecommendationsResponse,
  RecommendationsRequestType as RecommendationsRequestModel,
  RecommendationsParameters,
} from '@constructor-io/constructorio-client-javascript';
import type {
  ProductCardEventDetail,
  CarouselNavEventDetail,
} from '@constructor-io/constructorio-ui-components';

export interface Item {
  name: string;
  matchedTerms: Array<string>;
  isSlotted: boolean;
  variations?: Array<Variation>;
  labels: Record<string, any>;
  strategy?: { id: string };

  // Flattened Data Object
  id: string;
  variationId?: string;
  url?: string;
  imageUrl?: string;
  description?: string;
  groupIds?: Array<string>;

  // Flattened labels
  slCampaignId?: string;
  slCampaignOwner?: string;

  // Flattened strategy
  strategyId?: string;

  // ItemFieldGetter Fields
  price?: number;
  salePrice?: number;

  // Remaining unmapped metadata fields
  data: Record<string, any>;

  /** The item's `agentic.item_notes` text, when the pod sent one */
  agenticNote?: string;
}

export interface Variation
  extends Omit<
    Item,
    'variations' | 'matchedTerms' | 'isSlotted' | 'id' | 'groupIds' | 'strategy' | 'labels'
  > {}

export interface ApiVariation
  extends Omit<ApiItem, 'variations' | 'matched_terms' | 'is_slotted'> {}

export interface Pod {
  id: string;
  displayName: string;
  channels?: Array<string>;
  [key: string]: any;
}

export interface ApiPod extends Omit<Pod, 'displayName'> {
  display_name: string;
}

export interface AgenticChip {
  id: string;
  label: string;
  /** Replaces `agentic.text` while the chip is selected */
  text?: string;
  /** Distinct ids in chip order. Unresolvable ids are already dropped */
  itemIds: Array<string>;
}

/** Fields every `agentic.type` carries */
export interface AgenticBase {
  type: string;
  title?: string;
  text?: string;
  /** Chip items that are not in `results` */
  results: Array<Item>;
}

export interface AgenticIntentGroups extends AgenticBase {
  type: 'intent_groups';
  chips: Array<AgenticChip>;
  /** Plain-text reason per item id */
  itemNotes: Record<string, string>;
}

/**
 * One line of a plan (`recipe`, `routine`): per-item data that can differ between plans, so it
 * lives here and never on the result item.
 */
export interface AgenticPlanLine {
  itemId: string;
  variationId?: string;
  qty: number;
  unit?: string;
  role?: string;
  step?: number;
  slot?: string;
  optional?: boolean;
  /** Plain-text badge for this item in this plan */
  note?: string;
  /** `seed`: the page's own item; `in_cart`: already in the shopper's cart. Unknown: render as is */
  state?: string;
  /** The tile, for lines whose id resolves in `results` or `agentic.results`; never for `seed`
   * or `in_cart` lines, which aren't in the response */
  item?: Item;
}

export interface AgenticPlan {
  id: string;
  label: string;
  title?: string;
  text?: string;
  servings?: number;
  prepTimeMinutes?: number;
  cookTimeMinutes?: number;
  steps: Array<string>;
  lines: Array<AgenticPlanLine>;
  /** The "add all" CTA id */
  addAllId: string;
}

export interface AgenticConstraint {
  id?: string;
  type: string;
  itemIds: Array<string>;
  text: string;
}

export interface AgenticPlans extends AgenticBase {
  type: 'recipe' | 'routine';
  plans: Array<AgenticPlan>;
  defaultPlanId?: string;
  constraints: Array<AgenticConstraint>;
  itemNotes: Record<string, string>;
}

/** The `agentic` block, narrowed to a type this library renders */
export type Agentic = AgenticIntentGroups | AgenticPlans;

export const isPlanBlock = (agentic: Agentic | undefined): agentic is AgenticPlans =>
  agentic?.type === 'recipe' || agentic?.type === 'routine';

/** What "add all" hands the integrator, who owns the cart */
export interface AddAllDetail {
  podId: string;
  resultId: string;
  planId: string;
  ctaId: string;
  lines: Array<{ itemId: string; variationId?: string; qty: number; item?: Item }>;
}

/** An event the library emits for the pod's `agentic` module */
export type AgenticTrackingMode = 'beacon' | 'client';

export interface RecommendationsResponseModel extends Record<string, any> {
  results: Array<Item>;
  totalNumResults: number;
  pod: Pod;
  agentic?: Agentic;
}

export interface RecommendationsData {
  resultId: string;
  request: RecommendationsRequestModel;
  response: RecommendationsResponseModel;
  rawApiResponse: ApiRecommendationsResponse;
}

/**
 * Parameters that can be set per pod on a page request. Each replaces the page-wide value for that pod.
 */
export interface RecommendationPagePodOverride {
  numResults?: number;
  filters?: Record<string, any>;
  filterMatchTypes?: Record<string, 'all' | 'any' | 'none'>;
  preFilterExpression?: RecommendationsParameters['preFilterExpression'];
  fmtOptions?: RecommendationsParameters['fmtOptions'];
  hiddenFields?: string[];
  variationsMap?: RecommendationsParameters['variationsMap'];
}

/**
 * Parameters for `recommendations.getRecommendationPage` in the Constructor JS client.
 * `podOverrides` is keyed by pod id.
 */
export interface RecommendationPageParameters extends RecommendationPagePodOverride {
  itemIds?: string | string[];
  variationId?: string;
  section?: string;
  term?: string;
  podOverrides?: Record<string, RecommendationPagePodOverride>;
}

/**
 * One pod of a page response, as returned by the API
 */
export interface ApiRecommendationPagePod extends Record<string, any> {
  pod_id: string;
  request: Record<string, any>;
  response: ApiRecommendationsResponse['response'];
  /** The id to send with this pod's tracking events */
  result_id: string;
}

/**
 * A page response, as returned by the API
 */
export interface ApiRecommendationPageResponse extends Record<string, any> {
  request: Record<string, any>;
  response: {
    page_id: string;
    display_name?: string;
    page_type?: string;
    pods: Array<ApiRecommendationPagePod>;
    [key: string]: any;
  };
  /** Identifies the page request. Not a tracking id: each pod carries its own `result_id`. */
  result_id: string;
}

export interface RecommendationPageData {
  /** Identifies the page request. Not a tracking id. */
  resultId: string;
  pageId: string;
  displayName?: string;
  pageType?: string;
  /** One entry per pod, in the page's configured order */
  pods: Array<RecommendationsData>;
  rawApiResponse: ApiRecommendationPageResponse;
}

export enum RequestStatus {
  IDLE = 'idle',
  FETCHING = 'fetching',
  SUCCESS = 'success',
  ERROR = 'error',
}

export interface CioClientOptions extends Omit<ConstructorClientOptions, 'apiKey' | 'version'> {}

export interface RecommendationsContextValue {
  podId: string;
  podSubheader?: string;
  cioClient: Nullable<ConstructorIOClient>;
  cioClientOptions: CioClientOptions;
  setCioClientOptions: (options: CioClientOptions) => void;
  parameters?: RecommendationsParameters;
  itemFieldGetters: ItemFieldGetters;
  callbacks?: Callbacks;
  agenticTracking?: AgenticTrackingMode;
}

/**
 * Callback functions for recommendation component interactions.
 */
export interface Callbacks {
  /** Called when a product card is clicked (excluding add-to-cart/wishlist buttons) */
  onProductClick?: (e: CustomEvent<ProductCardEventDetail>) => void;
  /** Called when the add-to-cart button is clicked */
  onAddToCart?: (e: CustomEvent<ProductCardEventDetail>) => void;
  /** Called when the wishlist button is clicked */
  onAddToWishlist?: (e: CustomEvent<ProductCardEventDetail>) => void;
  /** Called when mouse enters a product card image */
  onProductImageEnter?: (e: CustomEvent<ProductCardEventDetail>) => void;
  /** Called when mouse leaves a product card image */
  onProductImageLeave?: (e: CustomEvent<ProductCardEventDetail>) => void;
  /** Called when the carousel next button is clicked */
  onCarouselNext?: (e: CustomEvent<CarouselNavEventDetail>) => void;
  /** Called when the carousel previous button is clicked */
  onCarouselPrevious?: (e: CustomEvent<CarouselNavEventDetail>) => void;
  /** Called when a plan's "add all" button is clicked, with every line still to add */
  onAddAll?: (detail: AddAllDetail) => void;
  /** Whether to allow event propagation past the container. Defaults to false. */
  allowPropagation?: boolean;
}

export interface CioRecommendationsProviderProps {
  apiKey: string;
  podId: string;
  podSubheader?: string;
  cioClient?: Nullable<ConstructorIOClient>;
  cioClientOptions?: CioClientOptions;
  parameters?: RecommendationsParameters;
  itemFieldGetters?: Partial<ItemFieldGetters>;
  callbacks?: Callbacks;
  /**
   * Who sends the recommendation events that carry `cta_id`.
   * - `beacon` (default): the library only sets `data-cnstrc-cta-id` on the pod container while a
   *   chip is selected, for a beacon that reads it.
   * - `client`: the library sends every recommendation view and click for its pods, and the CTA
   *   click event, through `cioClient.tracker`. Pass a `cioClient` created with
   *   `sendTrackingEvents: true`, and don't also track these pods with the beacon.
   */
  agenticTracking?: AgenticTrackingMode;
}

export interface SwatchItem {
  variationId?: string;
  url?: string;
  itemName?: string;
  imageUrl?: string;
  rolloverImage?: string;
  price?: number;
  salePrice?: number;
  swatchPreview?: string;
}

export interface ItemFieldGetters {
  getPrice: (item: ApiItem | ApiVariation) => number | undefined;
  getSalePrice: (item: ApiItem | ApiVariation) => number | undefined;
  getRolloverImage: (item: ApiItem | ApiVariation) => string | undefined;
  getSwatchPreview: (variation: ApiVariation) => string | undefined;
  getSwatches: (
    item: ApiItem,
    retrievePrice: ItemFieldGetters['getPrice'],
    retrieveSalePrice: ItemFieldGetters['getSalePrice'],
    retrieveRolloverImage: ItemFieldGetters['getRolloverImage'],
    retrieveSwatchPreview: ItemFieldGetters['getSwatchPreview'],
  ) => Array<SwatchItem> | undefined;
}

export {
  Nullable,
  RecommendationsParameters,
  ApiRecommendationsResponse,
  RecommendationsRequestModel,
  ApiItem,
};
