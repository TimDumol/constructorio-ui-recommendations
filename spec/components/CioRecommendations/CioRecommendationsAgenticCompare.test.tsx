import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendations from '../../../src/components/CioRecommendations';
import { DEMO_API_KEY } from '../../../src/constants';

const fixture = (name: string) =>
  JSON.parse(JSON.stringify(require(`../../../spike-fixtures/${name}.json`))); // eslint-disable-line

jest.mock('@constructor-io/constructorio-ui-components', () => {
  const actual = jest.requireActual('@constructor-io/constructorio-ui-components');

  return {
    ...actual,
    Carousel: ({ items }: any) => (
      <ul data-testid='mock-carousel'>
        {items.map((item: any) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
    ),
  };
});

const mockGetRecommendations = jest.fn();
const mockTracker = {
  trackRecommendationView: jest.fn(),
  trackRecommendationClick: jest.fn(),
  trackRecommendationCtaClick: jest.fn(),
};

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: { getRecommendations: mockGetRecommendations },
    tracker: mockTracker,
  })),
);

const XM5 = 'sony-wh-1000xm5';
const BOSE = 'bose-qc-ultra';
const M4 = 'sennheiser-momentum-4';
const APM = 'apple-airpods-max';
const XM4 = 'sony-wh-1000xm4';
const ONE = 'soundcore-space-one';

const columns = () =>
  Array.from(document.querySelectorAll('.cio-agentic-compare-item')) as HTMLElement[];
const columnIds = () => columns().map((c) => c.getAttribute('data-cnstrc-item-id'));
const criterion = (label: string) => screen.getByRole('button', { name: label });

async function renderPod(name: string, props: Record<string, any> = {}) {
  mockGetRecommendations.mockResolvedValue(fixture(name));
  const view = render(
    <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_alternatives' {...props} />,
  );
  await screen.findByText('Worth a look before you buy');

  return view;
}

describe('CioRecommendations agentic compare (u3 spike)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opts in to compare alongside intent_groups', async () => {
    await renderPod('pod_compare_new_visitor');

    expect(mockGetRecommendations).toHaveBeenCalledWith('pdp_alternatives', {
      fmtOptions: { agentic_types: ['intent_groups', 'compare'] },
    });
  });

  it('renders a comparison layout, not a carousel, in the block order with roles and several notes', async () => {
    await renderPod('pod_compare_new_visitor');

    expect(document.querySelector('.cio-carousel')).toBeNull();
    expect(columnIds()).toEqual([XM5, BOSE, M4, APM, XM4, ONE]);
    expect(columns().map((c) => c.getAttribute('data-cnstrc-agentic-role'))).toEqual([
      'pick',
      'step_up',
      null,
      null,
      null,
      'cheaper',
    ]);
    expect(within(columns()[0]).getByText('Our pick')).toBeInTheDocument();
    expect(within(columns()[5]).getByText('Save')).toBeInTheDocument();
    expect(within(columns()[0]).getAllByRole('listitem')).toHaveLength(5);
    expect(criterion('Call quality')).toHaveAttribute('aria-pressed', 'false');
  });

  it("first renders Aisha's default criterion, its order and its notes first", async () => {
    await renderPod('pod_compare_aisha');

    expect(criterion('Call quality')).toHaveAttribute('aria-pressed', 'true');
    expect(columnIds()).toEqual([XM5, BOSE, M4, APM]);
    expect(within(columns()[0]).getAllByRole('listitem')[0]).toHaveTextContent(
      '+ Clearest calls here, per 2,300 reviews',
    );
    expect(screen.getByText('Ranked by call quality.')).toBeInTheDocument();
  });

  it('selecting a criterion reorders; selecting it again returns to the block order', async () => {
    await renderPod('pod_compare_new_visitor');

    fireEvent.click(criterion('Battery'));
    expect(columnIds()).toEqual([M4, ONE, XM5, XM4, BOSE]);

    fireEvent.click(criterion('Battery'));
    expect(columnIds()).toEqual([XM5, BOSE, M4, APM, XM4, ONE]);
  });

  it('clearing a default criterion shows the block order', async () => {
    await renderPod('pod_compare_lena');

    fireEvent.click(criterion('Sound'));
    expect(criterion('Sound')).toHaveAttribute('aria-pressed', 'false');
    expect(columnIds()).toEqual([XM5, BOSE, M4, APM, XM4, ONE]);
  });

  describe('client tracking', () => {
    it("sends the first view without ctaId, listing the compared tiles, not results", async () => {
      await renderPod('pod_compare_aisha', { agenticTracking: 'client' });

      expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(1);
      const view = mockTracker.trackRecommendationView.mock.calls[0][0];
      expect(view.ctaId).toBeUndefined();
      expect(view.items.map((i: any) => i.itemId)).toEqual([XM5, BOSE, M4, APM]);
      expect(view.resultCount).toBe(5);
    });

    it('clicks carry the preselected criterion and the position in the compared list', async () => {
      await renderPod('pod_compare_aisha', { agenticTracking: 'client' });

      fireEvent.click(within(columns()[1]).getByRole('button', { name: 'QuietComfort Ultra' }));
      expect(mockTracker.trackRecommendationClick).toHaveBeenLastCalledWith(
        expect.objectContaining({
          itemId: BOSE,
          ctaId: 'cr_calls',
          resultPositionOnPage: 2,
          resultId: 'c0000000-0000-4000-8000-0000000aisha',
        }),
      );
    });

    it('a criterion selection is a CTA click of type criterion plus a view with ctaId', async () => {
      await renderPod('pod_compare_new_visitor', { agenticTracking: 'client' });

      fireEvent.click(criterion('Noise cancelling'));
      expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith(
        expect.objectContaining({ ctaId: 'cr_noise', ctaType: 'criterion' }),
      );
      expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(2);
      expect(mockTracker.trackRecommendationView.mock.calls[1][0]).toMatchObject({
        ctaId: 'cr_noise',
        items: [BOSE, XM5, M4, XM4, ONE].map((itemId) => ({ itemId })),
      });
    });

    it('a click on Space One, an agentic.results item, is tracked like a results item', async () => {
      await renderPod('pod_compare_new_visitor', { agenticTracking: 'client' });

      fireEvent.click(within(columns()[5]).getByRole('button', { name: 'Space One' }));
      expect(mockTracker.trackRecommendationClick).toHaveBeenLastCalledWith(
        expect.objectContaining({ itemId: ONE, resultPositionOnPage: 6 }),
      );
      expect(mockTracker.trackRecommendationClick.mock.lastCall[0].ctaId).toBeUndefined();
    });
  });

  it('a compare block with one resolvable item renders classic', async () => {
    const response = fixture('pod_compare_new_visitor');
    response.response.agentic.items = [{ item_id: XM5 }, { item_id: 'gone' }];
    mockGetRecommendations.mockResolvedValue(response);
    render(<CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_alternatives' />);

    await screen.findByTestId('mock-carousel');
    expect(screen.getByText('Similar items')).toBeInTheDocument();
    expect(document.querySelector('.cio-agentic-compare')).toBeNull();
  });
});
