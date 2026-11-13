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
  CioRecommendationsProviderProps,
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
import AgenticCompare, { AgenticCompareOverrides } from '../AgenticCompare';
import { applyItemNotes, getChipItems, getCompareItems } from '../../utils/agentic';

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
  compare?: AgenticCompareOverrides;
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
  const { podSubheader, cioClient, agenticTracking = 'beacon' } = context;
  const [containerElement, setContainerElement] = useState<HTMLDivElement | null>(null);
  // chipId null: the shopper cleared the selection (a compare block's default criterion included)
  const [selected, setSelected] = useState<{ resultId: string; chipId: string | null } | null>(
    null,
  );

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainerElement(node);
  }, []);

  useRecommendationEvents(containerElement);

  const { resultId } = data;
  const { pod: podData, results, agentic } = data.response;
  const { displayName } = podData;

  const compare = agentic?.type === 'compare' ? agentic : undefined;
  const intentGroups = agentic?.type === 'intent_groups' ? agentic : undefined;
  // A chip or criterion: a compare block's criteria are CTAs that order its items
  const ctas: Array<AgenticChip> = compare?.criteria ?? intentGroups?.chips ?? [];
  // A new response starts with no chip selected, or with a compare block's default criterion
  const selectedId =
    selected?.resultId === resultId ? selected.chipId : (compare?.defaultCriterionId ?? null);
  const selectedChip = ctas.find(({ id }) => id === selectedId);
  const selectedChipId = selectedChip?.id ?? null;
  const itemsFor = (cta: AgenticChip | undefined) =>
    compare ? getCompareItems(results, compare, cta) : getChipItems(results, intentGroups, cta);
  const items = applyItemNotes(itemsFor(selectedChip), agentic);

  const { trackChipSelected } = useAgenticTracking({
    mode: agenticTracking,
    tracker: cioClient?.tracker as unknown as AgenticTracker | undefined,
    container: containerElement,
    data,
    selectedChipId,
    // compare replaces the carousel, so the first view lists what it shows, not `results`
    firstRenderItems: compare ? itemsFor(selectedChip) : undefined,
    ctaType: compare ? 'criterion' : 'chip',
  });

  const onChipClick = (chipId: string) => {
    if (chipId === selectedChipId) {
      setSelected({ resultId, chipId: null });

      return;
    }

    const chip = ctas.find(({ id }) => id === chipId);
    if (!chip) return;

    setSelected({ resultId, chipId });
    trackChipSelected(chipId, itemsFor(chip));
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
        {intentGroups && (
          <AgenticChips
            chips={intentGroups.chips}
            activeChipId={selectedChipId}
            onChipClick={onChipClick}
            componentOverrides={componentOverrides?.chips}
          />
        )}
        {compare ? (
          <AgenticCompare
            agentic={compare}
            items={items}
            activeCriterionId={selectedChipId}
            onCriterionClick={onChipClick}
            componentOverrides={componentOverrides?.compare}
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
CioRecommendations.AgenticCompare = AgenticCompare;
CioRecommendations.Carousel = Carousel;
CioRecommendations.ProductCard = ProductCard;
CioRecommendations.Loading = CioRecommendationsLoading;
CioRecommendations.Error = CioRecommendationsError;
