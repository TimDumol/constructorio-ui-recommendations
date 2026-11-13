import React from 'react';
import { fireEvent, render, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendationsPage from '../../../src/components/CioRecommendationsPage';
import { DEMO_API_KEY } from '../../../src/constants';

// Page responses captured from the SABR spike server (autocomplete-spike-rfc-u2,
// test_pages_agentic_pdp.py), not hand-written.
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
          <li key={index} data-cnstrc-item-id={item.id}>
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
          </li>
        ))}
      </ul>
    ),
  };
});

const mockGetRecommendationPage = jest.fn();
const mockTracker = {
  trackRecommendationView: jest.fn(),
  trackRecommendationClick: jest.fn(),
  trackRecommendationCtaClick: jest.fn(),
};

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: { getRecommendationPage: mockGetRecommendationPage },
    tracker: mockTracker,
  })),
);

async function renderPage(name: string) {
  const body = fixture(name);
  mockGetRecommendationPage.mockResolvedValue(body);
  const view = render(
    <CioRecommendationsPage
      apiKey={DEMO_API_KEY}
      pageId={body.response.page_id}
      agenticTracking='client'
    />,
  );
  await waitFor(() =>
    expect(view.container.querySelectorAll('[data-cnstrc-recommendations]')).toHaveLength(
      body.response.pods.length,
    ),
  );

  return { ...view, body };
}

const viewsByPod = () =>
  Object.fromEntries(
    mockTracker.trackRecommendationView.mock.calls.map(([p]) => [
      p.podId,
      { resultId: p.resultId, items: p.items.length, ctaId: p.ctaId },
    ]),
  );

describe('CioRecommendationsPage on the u2 PDP page (server-captured)', () => {
  beforeEach(() => jest.clearAllMocks());

  it("tracks every pod with its own result_id, and chips with the agentic pod's", async () => {
    const { container, body } = await renderPage('page_u2_pdp_server');
    const { pods } = body.response;
    const containers = Array.from(container.querySelectorAll('[data-cnstrc-recommendations]'));

    containers.forEach((el, index) => {
      expect(el).toHaveAttribute('data-cnstrc-recommendations-pod-id', pods[index].pod_id);
      expect(el).toHaveAttribute('data-cnstrc-result-id', pods[index].result_id);
    });
    const views = viewsByPod();
    pods.forEach((pod: any) => expect(views[pod.pod_id].resultId).toBe(pod.result_id));

    const alternatives = pods.find((pod: any) => pod.response.agentic);
    const altContainer = containers[pods.indexOf(alternatives)] as HTMLElement;
    const firstChip = alternatives.response.agentic.chips[0];
    fireEvent.click(within(altContainer).getByRole('button', { name: firstChip.label }));

    expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith(
      expect.objectContaining({
        podId: alternatives.pod_id,
        resultId: alternatives.result_id,
        ctaId: firstChip.id,
      }),
    );
    expect(
      within(altContainer)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('data-cnstrc-item-id')),
    ).toEqual(firstChip.item_ids);
  });

  it('a slot the decision layer hid renders an empty pod and still sends a view', async () => {
    const { container, body } = await renderPage('page_u2_decide_new_visitor');
    const hidden = body.response.pods.filter((pod: any) => pod.response.results.length === 0);
    const views = viewsByPod();

    expect(hidden.map((pod: any) => pod.pod_id)).toEqual([
      'pdp_complete_the_look',
      'pdp_recently_viewed',
    ]);
    hidden.forEach((pod: any) => {
      const el = container.querySelector(`[data-cnstrc-recommendations-pod-id="${pod.pod_id}"]`);
      // the pod's heading and an empty container are still on the page: nothing marks the slot hidden
      expect(el).not.toBeNull();
      expect(el).toHaveAttribute('data-cnstrc-num-results', '0');
      expect(el!.textContent).toContain(pod.response.pod.display_name);
      // and a view with no items is sent under the hidden slot's result_id
      expect(views[pod.pod_id]).toEqual({ resultId: pod.result_id, items: 0, ctaId: undefined });
    });
  });
});
