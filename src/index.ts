import CioRecommendations from './components/CioRecommendations';

// Components
export default CioRecommendations;
export {
  default as CioRecommendations,
  CioRecommendationsProvider,
} from './components/CioRecommendations';
export { default as PodHeader } from './components/PodHeader';
export { default as AgenticChips } from './components/AgenticChips';
export { default as CioRecommendationsPage } from './components/CioRecommendationsPage';

// Hooks
export { useCioRecommendationContext } from './hooks/useCioRecommendationContext';
export { default as useCioClient } from './hooks/useCioClient';
export {
  default as useRecommendationResults,
  isResponseLoaded,
  isResponseLoading,
  isResponseError,
} from './hooks/useRecommendationResults';
export { default as useRecommendationPageResults } from './hooks/useRecommendationPageResults';

// Utils
export * as utils from './utils';

// Types
export * from './types';
export { CIO_EVENTS } from '@constructor-io/constructorio-ui-components';
export type {
  ProductCardEventDetail,
  CarouselNavEventDetail,
  CioEventDetailMap,
} from '@constructor-io/constructorio-ui-components';
export type {
  CioRecommendationsProps,
  CioRecommendationsRenderProps,
  CioRecommendationsComponentOverrides,
} from './components/CioRecommendations';
export type {
  CioRecommendationsErrorOverrides,
  CioRecommendationsErrorProps,
} from './components/CioRecommendations';
export type {
  CioRecommendationsLoadingOverrides,
  CioRecommendationsLoadingProps,
} from './components/CioRecommendations';
export type { PodHeaderOverrides, PodHeaderProps } from './components/PodHeader';
export type { AgenticChipsOverrides, AgenticChipsProps } from './components/AgenticChips';
export type {
  UseRecommendationResultsProps,
  UseRecommendationResultsReturn,
  UseRecommendationsResultsReturnSuccess,
  UseRecommendationsResultsReturnFailure,
  UseRecommendationsResultsReturnLoading,
} from './hooks/useRecommendationResults';
export type { CioRecommendationsPageProps } from './components/CioRecommendationsPage';
export type {
  UseRecommendationPageResultsProps,
  UseRecommendationPageResultsReturn,
} from './hooks/useRecommendationPageResults';
