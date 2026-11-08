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
  CioRecommendationsProviderProps,
  Item,
  RecommendationsContextValue,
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
import AgenticChips, { AgenticChipsOverrides } from '../AgenticChips';
import { getChipItems } from '../../utils/agentic';

export interface CioRecommendationsRenderProps extends RecommendationsContextValue {
  /** The pod's results, or the active chip's items */
  items: Item[];
  agentic?: Agentic;
  activeChipId: string | null;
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

export function CioRecommendationsInner(props: CioRecommendationsInnerProps) {
  const { children, componentOverrides } = props;
  const recommendationsResponse = useRecommendationResults();
  const context = useCioRecommendationContext();
  const { podSubheader } = context;
  const [containerElement, setContainerElement] = useState<HTMLDivElement | null>(null);
  const [activeChip, setActiveChip] = useState<{ resultId: string; chipId: string } | null>(null);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainerElement(node);
  }, []);

  useRecommendationEvents(containerElement);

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
    const { resultId } = recommendationsResponse.data;
    const { pod: podData, results, agentic } = recommendationsResponse.data.response;
    const { displayName } = podData;
    // A new response clears the chip picked on the previous one
    const activeChipId = activeChip?.resultId === resultId ? activeChip.chipId : null;
    const items = getChipItems(results, agentic, activeChipId);
    const onChipClick = (chipId: string) =>
      setActiveChip(chipId === activeChipId ? null : { resultId, chipId });

    const dataAttributes = getRecommendationsPodContainerDataAttributes(
      recommendationsResponse.data,
    );

    return (
      <div ref={containerRef} className='cio-recommendations' {...dataAttributes}>
        <RenderPropsWrapper
          props={{ items, agentic, activeChipId, onChipClick, ...context }}
          override={children || componentOverrides?.reactNode}>
          <PodHeader
            podHeader={agentic?.title ?? displayName}
            podSubheader={agentic?.message ?? podSubheader}
            componentOverrides={componentOverrides?.podHeader}
          />
          {agentic && (
            <AgenticChips
              chips={agentic.chips}
              activeChipId={activeChipId}
              onChipClick={onChipClick}
              componentOverrides={componentOverrides?.chips}
            />
          )}
          <Carousel
            key={activeChipId ?? ''}
            items={items}
            componentOverrides={componentOverrides?.carousel}
          />
        </RenderPropsWrapper>
      </div>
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
