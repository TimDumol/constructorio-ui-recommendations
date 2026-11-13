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
import { applyItemNotes, getChipItems } from '../../utils/agentic';
import AgenticOutfit, { lookItems } from '../AgenticOutfit';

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
  const [selected, setSelected] = useState<{ resultId: string; chipId: string } | null>(null);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainerElement(node);
  }, []);

  useRecommendationEvents(containerElement);

  const { resultId } = data;
  const { pod: podData, results, agentic } = data.response;
  const { displayName } = podData;

  // A new response starts with no chip selected
  const selectedChip: AgenticChip | undefined =
    selected?.resultId === resultId
      ? agentic?.chips.find(({ id }) => id === selected.chipId)
      : undefined;
  const outfit = agentic?.type === 'outfit' ? agentic : undefined;
  // an outfit always shows a look: its default occasion until the shopper picks another
  const selectedChipId = selectedChip?.id ?? outfit?.defaultChipId ?? null;
  const items = applyItemNotes(getChipItems(results, agentic, selectedChip), agentic);

  const outfitTiles = outfit ? applyItemNotes([...results, ...outfit.results], outfit) : [];
  const { trackChipSelected, trackCta, trackAddLook } = useAgenticTracking({
    mode: agenticTracking,
    tracker: cioClient?.tracker as unknown as AgenticTracker | undefined,
    container: containerElement,
    data,
    selectedChipId,
    firstViewItems: outfit
      ? lookItems(
          outfit.looks.find(({ chipId }) => chipId === outfit.defaultChipId)!,
          outfitTiles,
          {},
        )
      : undefined,
  });

  const onChipClick = (chipId: string) => {
    if (chipId === selectedChipId) {
      setSelected(null);

      return;
    }

    const chip = agentic?.chips.find(({ id }) => id === chipId);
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
        {outfit ? (
          <>
            <PodHeader
              podHeader={outfit.title ?? displayName}
              podSubheader={outfit.text ?? podSubheader}
              componentOverrides={componentOverrides?.podHeader}
            />
            <AgenticOutfit
              agentic={outfit}
              tiles={outfitTiles}
              chipId={selectedChipId!}
              onOccasion={(chipId, shown) => {
                setSelected({ resultId, chipId });
                trackChipSelected(chipId, shown);
              }}
              onSwap={(slotId) => trackCta(slotId, 'swap')}
              onAddLook={(look, toBuy) => trackAddLook(look.addId, toBuy)}
            />
          </>
        ) : (
          <>
            <PodHeader
              podHeader={agentic?.title ?? displayName}
              podSubheader={selectedChip?.text ?? agentic?.text ?? podSubheader}
              componentOverrides={componentOverrides?.podHeader}
            />
            {agentic && (
              <AgenticChips
                chips={agentic.chips}
                activeChipId={selectedChipId}
                onChipClick={onChipClick}
                componentOverrides={componentOverrides?.chips}
              />
            )}
            <Carousel
              key={selectedChipId ?? ''}
              items={items}
              componentOverrides={componentOverrides?.carousel}
            />
          </>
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
CioRecommendations.Carousel = Carousel;
CioRecommendations.ProductCard = ProductCard;
CioRecommendations.Loading = CioRecommendationsLoading;
CioRecommendations.Error = CioRecommendationsError;
