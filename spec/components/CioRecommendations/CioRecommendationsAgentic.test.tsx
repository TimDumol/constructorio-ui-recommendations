import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendations from '../../../src/components/CioRecommendations';
import CioRecommendationsPage from '../../../src/components/CioRecommendationsPage';
import { DEMO_API_KEY } from '../../../src/constants';

const fixture = (name: string) =>
  JSON.parse(JSON.stringify(require(`../../../spike-fixtures/${name}.json`))); // eslint-disable-line

jest.mock('@constructor-io/constructorio-ui-components', () => {
  const actual = jest.requireActual('@constructor-io/constructorio-ui-components');

  return {
    ...actual,
    Carousel: ({ items }: any) => (
      <ul data-testid='mock-carousel'>
        {items.map((item: any, index: number) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={index} data-cnstrc-item-id={item.id} data-variation-id={item.variationId}>
            <button
              type='button'
              onClick={(e) =>
                actual.dispatchCioEvent(
                  actual.CIO_EVENTS.productCard.click,
                  { product: item },
                  e.currentTarget,
                )
              }>
              {item.name}
            </button>
            {item.description && <p>{item.description}</p>}
          </li>
        ))}
      </ul>
    ),
  };
});

const mockGetRecommendations = jest.fn();
const mockGetRecommendationPage = jest.fn();
const mockTracker = {
  trackRecommendationView: jest.fn(),
  trackRecommendationClick: jest.fn(),
  trackRecommendationCtaClick: jest.fn(),
};

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: {
      getRecommendations: mockGetRecommendations,
      getRecommendationPage: mockGetRecommendationPage,
    },
    tracker: mockTracker,
  })),
);

const tiles = () =>
  within(screen.getByTestId('mock-carousel'))
    .getAllByRole('listitem')
    .map((li) => [li.getAttribute('data-cnstrc-item-id'), li.getAttribute('data-variation-id')]);
const tileIds = () => tiles().map(([id]) => id);
const chip = (label: string) => screen.getByRole('button', { name: label });

async function renderPod(name: string, props: Record<string, any> = {}) {
  mockGetRecommendations.mockResolvedValue(fixture(name));
  const view = render(<CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_alternatives' {...props} />);
  await screen.findByTestId('mock-carousel');

  return view;
}

describe('CioRecommendations agentic intent_groups (RFC rev 45)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opts in with the types the library renders, replacing an integrator-set list', async () => {
    await renderPod('pod_served', {
      parameters: { numResults: 4, fmtOptions: { fields: ['id'], agentic_types: ['compare'] } },
    });

    expect(mockGetRecommendations).toHaveBeenCalledWith('pdp_alternatives', {
      numResults: 4,
      fmtOptions: { fields: ['id'], agentic_types: ['intent_groups', 'recipe', 'routine'] },
    });
  });

  it('first renders the results in order with no chip selected, title and text replacing the pod copy', async () => {
    const { container } = await renderPod('pod_served', { podSubheader: 'Integrator subheader' });

    expect(screen.getByText('Other ways to go')).toBeInTheDocument();
    expect(screen.queryByText('You may also like')).not.toBeInTheDocument();
    expect(screen.getByText('Same easy slip-on, different strengths.')).toBeInTheDocument();
    expect(tileIds()).toEqual([
      'birkenstock-boston',
      'birkenstock-arizona-eva',
      'birkenstock-gizeh',
      'birkenstock-milano',
    ]);
    expect(chip('Dressier')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('For water')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Waterproof EVA with the same footbed.')).toBeInTheDocument();
    expect(container.querySelector('[data-cnstrc-cta-id]')).toBeNull();
  });

  it('shows a chip in chip order from results and agentic.results; single select; reselect clears', async () => {
    const { container } = await renderPod('pod_served');

    fireEvent.click(chip('Dressier'));
    // Madrid is only in agentic.results
    expect(tileIds()).toEqual(['birkenstock-madrid-bf', 'birkenstock-gizeh']);
    expect(chip('Dressier')).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.cio-recommendations')).toHaveAttribute(
      'data-cnstrc-cta-id',
      'c_dressier',
    );

    fireEvent.click(chip('For water'));
    expect(tileIds()).toEqual(['birkenstock-arizona-eva', 'birkenstock-boston']);
    expect(chip('Dressier')).toHaveAttribute('aria-pressed', 'false');
    // The note shows wherever the item shows
    expect(screen.getByText('Waterproof EVA with the same footbed.')).toBeInTheDocument();

    fireEvent.click(chip('For water'));
    expect(tileIds()).toHaveLength(4);
    expect(container.querySelector('[data-cnstrc-cta-id]')).toBeNull();
  });

  it('never collapses variations sharing an id, skips unresolvable ids, keeps sponsored tiles in place, hides slotted ones', async () => {
    await renderPod('pod_served_edge_cases');

    fireEvent.click(chip('Classic cork'));
    // Both Boston variations; the repeated id adds nothing; the sponsored Mayari keeps index 2;
    // the slotted Kyoto is not in the chip, so it is hidden
    expect(tiles()).toEqual([
      ['birkenstock-boston', 'boston-taupe'],
      ['birkenstock-boston', 'boston-black'],
      ['birkenstock-mayari', null],
      ['birkenstock-gizeh', null],
    ]);
    expect(screen.getByText('The cork footbed, two ways.')).toBeInTheDocument();
    expect(screen.queryByText('Same easy slip-on, different strengths.')).not.toBeInTheDocument();
    expect(screen.getAllByText('Closed toe for cooler days.')).toHaveLength(2);

    fireEvent.click(chip('Dressier'));
    expect(tileIds()).toEqual(['birkenstock-madrid-bf', 'birkenstock-gizeh', 'birkenstock-mayari']);
  });

  it.each(['pod_unknown_type', 'pod_classic_arm', 'pod_fallback_thin_after_dedup'])(
    '%s renders classic',
    async (name) => {
      await renderPod(name);

      expect(screen.getByText('You may also like')).toBeInTheDocument();
      expect(screen.queryByRole('group')).not.toBeInTheDocument();
      expect(tileIds()).toHaveLength(4);
    },
  );

  it('ignores unknown fields', async () => {
    await renderPod('pod_unknown_fields');

    expect(screen.getByText('Other ways to go')).toBeInTheDocument();
    fireEvent.click(chip('Dressier'));
    expect(tileIds()).toEqual(['birkenstock-madrid-bf', 'birkenstock-gizeh']);
  });

  it('ignores default_chip_id and drops chips that carry an action', async () => {
    await renderPod('pod_reserved_fields');

    expect(chip('For water')).toHaveAttribute('aria-pressed', 'false');
    expect(tileIds()).toHaveLength(4);
    expect(within(screen.getByRole('group')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Dressier',
      'For water',
    ]);
  });

  it('renders two agentic pods on a page, each with its own chips and result_id', async () => {
    mockGetRecommendationPage.mockResolvedValue(fixture('page_two_agentic_pods'));
    const { container } = render(
      <CioRecommendationsPage
        apiKey={DEMO_API_KEY}
        pageId='pdp_page'
        parameters={{
          podOverrides: {
            pdp_alternatives: { numResults: 6, fmtOptions: { fields: ['id', 'price'] } },
            pdp_trending: { numResults: 2 },
          },
        }}
      />,
    );
    await screen.findByText('Finish the look');

    expect(mockGetRecommendationPage).toHaveBeenCalledWith('pdp_page', {
      fmtOptions: { agentic_types: ['intent_groups', 'recipe', 'routine'] },
      podOverrides: {
        pdp_alternatives: {
          numResults: 6,
          fmtOptions: { fields: ['id', 'price'], agentic_types: ['intent_groups', 'recipe', 'routine'] },
        },
        pdp_trending: { numResults: 2 },
      },
    });

    const pods = Array.from(container.querySelectorAll<HTMLElement>('[data-cnstrc-recommendations]'));
    expect(pods.map((pod) => pod.getAttribute('data-cnstrc-result-id'))).toEqual([
      '7a10aaaa-0000-4000-8000-000000000001',
      '8d21bbbb-0000-4000-8000-000000000002',
      '9e32cccc-0000-4000-8000-000000000003',
    ]);

    fireEvent.click(within(pods[2]).getByRole('button', { name: 'Care' }));
    expect(screen.getByText('Keep the cork sealed.')).toBeInTheDocument();
    expect(within(pods[1]).getByRole('button', { name: 'Dressier' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(pods[2]).toHaveAttribute('data-cnstrc-cta-id', 'c_care');
    expect(pods[1]).not.toHaveAttribute('data-cnstrc-cta-id');
  });

  describe('client tracking', () => {
    const pod = {
      podId: 'pdp_alternatives',
      resultId: '3f9c2a10-0000-4000-8000-000000000001',
      section: 'Products',
      seedItemIds: 'birkenstock-arizona',
    };

    it('sends one view without ctaId, then per chip selection a CTA click and a view with ctaId', async () => {
      await renderPod('pod_served', { agenticTracking: 'client' });

      expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(1);
      expect(mockTracker.trackRecommendationView.mock.calls[0][0]).toEqual({
        ...pod,
        url: 'http://localhost/',
        numResultsViewed: 4,
        resultCount: 4,
        items: [
          { itemId: 'birkenstock-boston', variationId: undefined },
          { itemId: 'birkenstock-arizona-eva', variationId: undefined },
          { itemId: 'birkenstock-gizeh', variationId: undefined },
          { itemId: 'birkenstock-milano', variationId: undefined },
        ],
      });

      fireEvent.click(chip('Dressier'));
      expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith({
        ...pod,
        ctaId: 'c_dressier',
        ctaType: 'chip',
      });
      expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(2);
      expect(mockTracker.trackRecommendationView.mock.calls[1][0]).toMatchObject({
        ...pod,
        ctaId: 'c_dressier',
        numResultsViewed: 2,
        items: [
          { itemId: 'birkenstock-madrid-bf', variationId: undefined },
          { itemId: 'birkenstock-gizeh', variationId: undefined },
        ],
      });

      // Clearing the chip sends no view: arm comparisons count views without ctaId
      fireEvent.click(chip('Dressier'));
      expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(2);
      expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledTimes(1);
    });

    it('sends clicks with ctaId and the position in the list shown', async () => {
      await renderPod('pod_served', { agenticTracking: 'client' });

      fireEvent.click(chip('Dressier'));
      fireEvent.click(screen.getByRole('button', { name: 'Gizeh' }));
      expect(mockTracker.trackRecommendationClick).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ...pod,
          itemId: 'birkenstock-gizeh',
          strategyId: 'alternative_items',
          resultPositionOnPage: 2,
          numResultsPerPage: 2,
          ctaId: 'c_dressier',
        }),
      );

      fireEvent.click(chip('Dressier'));
      fireEvent.click(screen.getByRole('button', { name: 'Gizeh' }));
      expect(mockTracker.trackRecommendationClick).toHaveBeenLastCalledWith(
        expect.objectContaining({ itemId: 'birkenstock-gizeh', resultPositionOnPage: 3, ctaId: undefined }),
      );
    });

    it('sends no chip view through a client that has no CTA click method (it would drop ctaId)', async () => {
      const ctaClick = mockTracker.trackRecommendationCtaClick;
      // @ts-expect-error simulate client-js 2.67.x
      delete mockTracker.trackRecommendationCtaClick;
      try {
        await renderPod('pod_served', { agenticTracking: 'client' });

        fireEvent.click(chip('Dressier'));
        expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(1);
      } finally {
        mockTracker.trackRecommendationCtaClick = ctaClick;
      }
    });

    it('sends nothing in beacon mode', async () => {
      await renderPod('pod_served');

      fireEvent.click(chip('Dressier'));
      fireEvent.click(screen.getByRole('button', { name: 'Gizeh' }));
      expect(mockTracker.trackRecommendationView).not.toHaveBeenCalled();
      expect(mockTracker.trackRecommendationClick).not.toHaveBeenCalled();
      expect(mockTracker.trackRecommendationCtaClick).not.toHaveBeenCalled();
    });
  });
});
