import React, { useState, useCallback } from 'react';
import {
  Carousel,
  CarouselOverrides,
  ComponentOverrideProps,
  IncludeComponentOverrides,
  IncludeRenderProps,
  ProductCard,
  RenderPropsWrapper,
} from '@constructor-io/constructorio-ui-components';
import useRecommendationResults, {
  isResponseError,
  isResponseLoaded,
  isResponseLoading,
} from '../../hooks/useRecommendationResults';
import CioRecommendationsProvider from './CioRecommendationsProvider';
import {
  Agentic,
  AgenticChip,
  AgenticPlan as Plan,
  CioRecommendationsProviderProps,
  isPlanBlock,
  Item,
  RecommendationsContextValue,
  RecommendationsData,
} from '../../types';
import { getRecommendationsPodContainerDataAttributes } from '../../utils/dataAttributeHelpers';
import PodHeader, { PodHeaderOverrides } from '../PodHeader';
import { useCioRecommendationContext } from '../../hooks/useCioRecommendationContext';
import {
  CioRecommendationsLoading,
  CioRecommendationsLoadingOverrides,
} from './CioRecommendationsLoading';
import {
  CioRecommendationsError,
  CioRecommendationsErrorOverrides,
} from './CioRecommendationsError';
import useRecommendationEvents from '../../hooks/useRecommendationEvents';
import useAgenticTracking, { AgenticTracker } from '../../hooks/useAgenticTracking';
import AgenticChips, { AgenticChipsOverrides } from '../AgenticChips';
import AgenticPlan, { AgenticPlanOverrides } from '../AgenticPlan';
import {
  addAllLines,
  applyItemNotes,
  getChipItems,
  getShownPlan,
  planItems,
} from '../../utils/agentic';

export interface CioRecommendationsRenderProps extends RecommendationsContextValue {
  /** The tiles shown: `results`, or the selected chip's tiles */
  items: Item[];
  /** The pod's `agentic` block, when it is a type this library renders */
  agentic?: Agentic;
  selectedChipId: string | null;
  /** Selects a chip, or clears it when it is already selected */
  onChipClick: (chipId: string) => void;
}

export interface CioRecommendationsComponentOverrides
  extends ComponentOverrideProps<CioRecommendationsRenderProps> {
  carousel?: CarouselOverrides;
  podHeader?: PodHeaderOverrides;
  chips?: AgenticChipsOverrides;
  plan?: AgenticPlanOverrides;
  loading?: CioRecommendationsLoadingOverrides;
  error?: CioRecommendationsErrorOverrides;
}

export interface CioRecommendationsInnerProps
  extends IncludeRenderProps<CioRecommendationsRenderProps>,
    IncludeComponentOverrides<CioRecommendationsComponentOverrides> {}

export interface CioRecommendationsProps
  extends CioRecommendationsProviderProps,
    CioRecommendationsInnerProps {}

export interface CioRecommendationsResultsProps extends CioRecommendationsInnerProps {
  data: RecommendationsData;
}

/**
 * Renders one loaded pod: its tracking container, header and carousel.
 * Shared by `CioRecommendations` and `CioRecommendationsPage`.
 */
export function CioRecommendationsResults(props: CioRecommendationsResultsProps) {
  const { children, componentOverrides, data } = props;
  const context = useCioRecommendationContext();
  const { podSubheader, cioClient, agenticTracking = 'beacon', callbacks } = context;
  const [containerElement, setContainerElement] = useState<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<{ resultId: string; chipId: string } | null>(null);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainerElement(node);
  }, []);

  useRecommendationEvents(containerElement);

  const { resultId } = data;
  const { pod: podData, results, agentic } = data.response;
  const { displayName } = podData;

  const planBlock = isPlanBlock(agentic) ? agentic : undefined;
  const chipBlock = agentic?.type === 'intent_groups' ? agentic : undefined;
  // A new response starts with no chip selected
  const selectedChip: AgenticChip | undefined =
    selected?.resultId === resultId
      ? chipBlock?.chips.find(({ id }) => id === selected.chipId)
      : undefined;
  const shownPlan = getShownPlan(
    planBlock,
    selected?.resultId === resultId ? selected.chipId : undefined,
  );
  const selectedChipId = selectedChip?.id ?? (selected && shownPlan ? shownPlan.id : null);
  const items = applyItemNotes(getChipItems(results, agentic, selectedChip), agentic);

  const { trackChipSelected, trackAddAll } = useAgenticTracking({
    mode: agenticTracking,
    tracker: cioClient?.tracker as unknown as AgenticTracker | undefined,
    container: containerElement,
    data,
    selectedChipId,
    firstViewItems: planBlock ? planItems(shownPlan) : undefined,
  });

  const onPlanClick = (planId: string) => {
    const plan = planBlock?.plans.find(({ id }) => id === planId);
    if (!plan || plan.id === shownPlan?.id) return;
    setSelected({ resultId, chipId: planId });
    trackChipSelected(planId, planItems(plan), 'plan');
  };

  const onAddAll = (plan: Plan) => {
    const lines = addAllLines(plan);
    callbacks?.onAddAll?.({
      podId: podData.id,
      resultId,
      planId: plan.id,
      ctaId: plan.addAllId,
      lines: lines.map(({ itemId, variationId, qty, item }) => ({
        itemId,
        variationId: variationId ?? item?.variationId,
        qty,
        item,
      })),
    });
    trackAddAll(plan, lines);
  };

  const onChipClick = (chipId: string) => {
    if (chipId === selectedChipId) {
      setSelected(null);

      return;
    }

    const chip = chipBlock?.chips.find(({ id }) => id === chipId);
    if (!chip) return;

    setSelected({ resultId, chipId });
    trackChipSelected(chipId, getChipItems(results, agentic, chip));
  };

  const dataAttributes = {
    ...getRecommendationsPodContainerDataAttributes(data),
    // For a beacon that reads it; no shipped beacon does yet
    'data-cnstrc-cta-id': selectedChipId ?? undefined,
  };

  return (
    <div ref={containerRef} className='cio-recommendations' {...dataAttributes}>
      <RenderPropsWrapper
        props={{ items, agentic, selectedChipId, onChipClick, ...context }}
        override={children || componentOverrides?.reactNode}>
        <PodHeader
          podHeader={agentic?.title ?? displayName}
          podSubheader={selectedChip?.text ?? agentic?.text ?? podSubheader}
          componentOverrides={componentOverrides?.podHeader}
        />
        {chipBlock && (
          <AgenticChips
            chips={chipBlock.chips}
            activeChipId={selectedChipId}
            onChipClick={onChipClick}
            componentOverrides={componentOverrides?.chips}
          />
        )}
        {planBlock && shownPlan ? (
          <AgenticPlan
            agentic={planBlock}
            plan={shownPlan}
            onPlanClick={onPlanClick}
            onAddAll={onAddAll}
            componentOverrides={componentOverrides?.plan}
          />
        ) : (
          <Carousel
            key={selectedChipId ?? ''}
            items={items}
            componentOverrides={componentOverrides?.carousel}
          />
        )}
      </RenderPropsWrapper>
    </div>
  );
}

export function CioRecommendationsInner(props: CioRecommendationsInnerProps) {
  const { children, componentOverrides } = props;
  const recommendationsResponse = useRecommendationResults();

  if (isResponseLoading(recommendationsResponse)) {
    return <CioRecommendationsLoading componentOverrides={componentOverrides?.loading} />;
  }

  if (isResponseError(recommendationsResponse)) {
    return (
      <CioRecommendationsError
        componentOverrides={componentOverrides?.error}
        response={recommendationsResponse}
      />
    );
  }

  if (isResponseLoaded(recommendationsResponse)) {
    return (
      <CioRecommendationsResults
        data={recommendationsResponse.data}
        componentOverrides={componentOverrides}>
        {children}
      </CioRecommendationsResults>
    );
  }

  return null;
}

export default function CioRecommendations(props: CioRecommendationsProps) {
  const { componentOverrides, children, ...restProps } = props;

  return (
    <CioRecommendationsProvider {...restProps}>
      <CioRecommendationsInner componentOverrides={componentOverrides}>
        {children}
      </CioRecommendationsInner>
    </CioRecommendationsProvider>
  );
}

CioRecommendations.PodHeader = PodHeader;
CioRecommendations.AgenticChips = AgenticChips;
CioRecommendations.AgenticPlan = AgenticPlan;
CioRecommendations.Carousel = Carousel;
CioRecommendations.ProductCard = ProductCard;
CioRecommendations.Loading = CioRecommendationsLoading;
CioRecommendations.Error = CioRecommendationsError;
