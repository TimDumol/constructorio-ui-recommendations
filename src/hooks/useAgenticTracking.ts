import { useCallback, useEffect, useRef } from 'react';
import { CIO_EVENTS, ProductCardEventDetail } from '@constructor-io/constructorio-ui-components';
import {
  AgenticPlan,
  AgenticPlanLine,
  AgenticTrackingMode,
  Item,
  RecommendationsData,
} from '../types';

/**
 * The tracker methods this hook calls. `ctaId` and `trackRecommendationCtaClick` need a client
 * release: client-js 2.67.x drops `ctaId` silently and has no CTA click method.
 */
export interface AgenticTracker {
  trackRecommendationView: (parameters: Record<string, any>) => true | Error;
  trackRecommendationClick: (parameters: Record<string, any>) => true | Error;
  trackRecommendationCtaClick?: (parameters: Record<string, any>) => true | Error;
  /** client-js keeps a fixed parameter list: `count`, `podId`, `resultId` and `ctaId` are dropped */
  trackConversion?: (term: string | null, parameters: Record<string, any>) => true | Error;
}

const ITEM_SELECTOR = '[data-cnstrc-item-id]';

function podParameters(data: RecommendationsData) {
  return {
    podId: data.response.pod.id,
    resultId: data.resultId,
    section: (data.request as Record<string, any>)?.section || 'Products',
    seedItemIds: data.request?.item_id ?? undefined,
  };
}

function viewedItems(items: Array<Item>) {
  return items.map(({ id, variationId }) => ({ itemId: id, variationId }));
}

/**
 * Sends the pod's recommendation events as the RFC's Tracking section describes, when
 * `mode` is `client`:
 * - one view without `ctaId` when the pod first renders (per `result_id`);
 * - on each chip selection, a CTA click and a view with `ctaId` listing the chip's tiles;
 * - a click per product card click, with the position in the list shown and the selected `ctaId`.
 * In `beacon` mode it sends nothing.
 */
export default function useAgenticTracking({
  mode,
  tracker,
  container,
  data,
  selectedChipId,
  firstViewItems,
}: {
  mode: AgenticTrackingMode;
  tracker: AgenticTracker | undefined;
  container: HTMLElement | null;
  data: RecommendationsData;
  selectedChipId: string | null;
  /** Plan types first render a plan, not `results`: the tiles actually shown */
  firstViewItems?: Array<Item>;
}) {
  const enabled = mode === 'client' && !!tracker;
  const selectedChipRef = useRef(selectedChipId);
  selectedChipRef.current = selectedChipId;
  const viewedResultId = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || viewedResultId.current === data.resultId) return;
    viewedResultId.current = data.resultId;

    const { results, totalNumResults } = data.response;
    const shown = firstViewItems ?? results;
    tracker!.trackRecommendationView({
      ...podParameters(data),
      url: window.location.href,
      numResultsViewed: shown.length,
      resultCount: totalNumResults,
      items: viewedItems(shown),
    });
  }, [enabled, tracker, data, firstViewItems]);

  useEffect(() => {
    if (!enabled || !container) return undefined;

    const onProductClick = (e: Event) => {
      const { product } = (e as CustomEvent<ProductCardEventDetail>).detail;
      const card = (e.target as HTMLElement | null)?.closest?.(ITEM_SELECTOR);
      const cards = Array.from(container.querySelectorAll(ITEM_SELECTOR));
      const position = card ? cards.indexOf(card) + 1 : undefined;
      const item = product as unknown as Item;
      const ctaId = selectedChipRef.current ?? undefined;

      tracker!.trackRecommendationClick({
        ...podParameters(data),
        itemId: item.id,
        itemName: item.name,
        variationId: item.variationId,
        strategyId: item.strategyId,
        resultPositionOnPage: position || undefined,
        numResultsPerPage: cards.length,
        slCampaignId: item.slCampaignId,
        slCampaignOwner: item.slCampaignOwner,
        ctaId,
      });
    };

    container.addEventListener(CIO_EVENTS.productCard.click, onProductClick);

    return () => container.removeEventListener(CIO_EVENTS.productCard.click, onProductClick);
  }, [enabled, tracker, container, data]);

  /** Call when a chip is selected (not when it is cleared) with the tiles it shows */
  const trackChipSelected = useCallback(
    (chipId: string, shownItems: Array<Item>, ctaType = 'chip') => {
      // A client without the CTA click method also drops `ctaId`, and a chip view without it would
      // count as another first-render view in the arm comparison: send nothing
      if (!enabled || typeof tracker!.trackRecommendationCtaClick !== 'function') return;

      const pod = podParameters(data);
      tracker!.trackRecommendationCtaClick({ ...pod, ctaId: chipId, ctaType });
      tracker!.trackRecommendationView({
        ...pod,
        url: window.location.href,
        numResultsViewed: shownItems.length,
        resultCount: shownItems.length,
        items: viewedItems(shownItems),
        ctaId: chipId,
      });
    },
    [enabled, tracker, data],
  );

  /**
   * "Add all": the CTA click, then one add-to-cart per line with its quantity and the pod's
   * attribution, as the RFC's Tracking table asks. No item was clicked, so "credited through the
   * preceding click" credits none of these to the pod.
   */
  const trackAddAll = useCallback(
    (plan: AgenticPlan, lines: Array<AgenticPlanLine>) => {
      if (!enabled || typeof tracker!.trackRecommendationCtaClick !== 'function') return;

      const pod = podParameters(data);
      tracker!.trackRecommendationCtaClick({ ...pod, ctaId: plan.addAllId, ctaType: 'add_all' });
      lines.forEach((line) => {
        tracker!.trackConversion?.(null, {
          itemId: line.itemId,
          itemName: line.item?.name,
          variationId: line.variationId ?? line.item?.variationId,
          type: 'add_to_cart',
          section: pod.section,
          count: line.qty,
          podId: pod.podId,
          resultId: pod.resultId,
          ctaId: plan.addAllId,
        });
      });
    },
    [enabled, tracker, data],
  );

  return { trackChipSelected, trackAddAll };
}
