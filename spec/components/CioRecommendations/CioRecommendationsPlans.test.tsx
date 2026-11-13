import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendations from '../../../src/components/CioRecommendations';
import { DEMO_API_KEY } from '../../../src/constants';
import { transformAgentic } from '../../../src/utils/transformers';

// real SABR responses from the u4 server spike (test_pods_agentic_plans.py)
const fixture = (name: string) =>
  JSON.parse(JSON.stringify(require(`../../../spike-fixtures/${name}.json`))); // eslint-disable-line

const mockGetRecommendations = jest.fn();
const mockTracker = {
  trackRecommendationView: jest.fn(),
  trackRecommendationClick: jest.fn(),
  trackRecommendationCtaClick: jest.fn(),
  trackConversion: jest.fn(),
};

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: { getRecommendations: mockGetRecommendations },
    tracker: mockTracker,
  })),
);

async function renderPod(name: string, props: Record<string, any> = {}) {
  const body = fixture(name);
  mockGetRecommendations.mockResolvedValue(body);
  const view = render(
    <CioRecommendations
      apiKey={DEMO_API_KEY}
      podId={body.request.pod_id}
      agenticTracking='client'
      {...props}
    />,
  );
  await screen.findByRole('button', { name: /^Add \d+ items$/ });

  return { ...view, body };
}

const lines = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.cio-agentic-plan-line')).map((li) => [
    li.querySelector('.cio-name')?.textContent,
    li.querySelector('.cio-qty')?.textContent,
    li.getAttribute('data-state'),
  ]);

describe('CioRecommendations agentic plan types (recipe, routine)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opts in to the plan types once they render', async () => {
    await renderPod('recipe_new_visitor');

    expect(mockGetRecommendations.mock.calls[0][1].fmtOptions.agentic_types).toEqual([
      'intent_groups',
      'recipe',
      'routine',
    ]);
  });

  it("opens Sara's soup, the server's default plan, with her cart lines marked and kept out of add all", async () => {
    const onAddAll = jest.fn();
    const { container, body } = await renderPod('recipe_sara', { callbacks: { onAddAll } });

    expect(screen.getByRole('button', { name: 'Soup' })).toHaveAttribute('aria-pressed', 'true');
    // seed and in-cart lines aren't in the response: the client has only their ids to show
    expect(lines(container)).toEqual([
      ['chicken-breast-fillets', '×1', 'seed'],
      ['Chicken stock 1 L', '×1', null],
      ['Celery', '×1', null],
      ['Lemon', '×1', null],
      ['Fresh dill', '×1', null],
      ['Onion', '×1', null],
      ['basmati-rice', '×1', 'in_cart'],
      ['carrots', '×1', 'in_cart'],
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Add 6 items' }));

    const detail = onAddAll.mock.calls[0][0];
    expect(detail).toMatchObject({ podId: 'groc_meal', resultId: body.result_id, ctaId: 'a_soup' });
    expect(detail.lines.map(({ itemId, variationId, qty }: any) => [itemId, variationId, qty])).toEqual([
      ['chicken-breast-fillets', 'chicken-breast-fillets-500g', 1],
      ['chicken-stock-1l', undefined, 1],
      ['celery', undefined, 1],
      ['lemon', undefined, 1],
      ['fresh-dill', undefined, 1],
      ['onion', undefined, 1],
    ]);
    expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith(
      expect.objectContaining({ podId: 'groc_meal', ctaId: 'a_soup', ctaType: 'add_all' }),
    );
    expect(mockTracker.trackConversion).toHaveBeenCalledTimes(6);
    expect(mockTracker.trackConversion).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ itemId: 'chicken-breast-fillets', count: 1, ctaId: 'a_soup' }),
    );
  });

  it('first view lists the plan tiles shown, not `results`; selecting a plan sends a plan CTA and view', async () => {
    const { body } = await renderPod('recipe_new_visitor');

    const firstView = mockTracker.trackRecommendationView.mock.calls[0][0];
    expect(firstView.ctaId).toBeUndefined();
    expect(firstView.items.map(({ itemId }: any) => itemId)).toEqual([
      'chicken-stock-1l',
      'celery',
      'lemon',
      'fresh-dill',
      'onion',
      'basmati-rice',
      'carrots',
    ]);
    expect(firstView.resultCount).toBe(body.response.total_num_results);

    fireEvent.click(screen.getByRole('button', { name: 'Fajitas' }));
    expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith(
      expect.objectContaining({ ctaId: 'p_fajitas', ctaType: 'plan' }),
    );
    expect(mockTracker.trackRecommendationView).toHaveBeenLastCalledWith(
      expect.objectContaining({ ctaId: 'p_fajitas' }),
    );
  });

  it('a click on a plan line is a recommendation click with the plan as cta_id once selected', async () => {
    await renderPod('recipe_new_visitor');

    fireEvent.click(screen.getByRole('button', { name: 'Stir-fry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Broccoli' }));

    expect(mockTracker.trackRecommendationClick).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'broccoli', ctaId: 'p_stirfry' }),
    );
  });

  it('renders a routine by slot and step, one item in two slots, and every constraint as a note', async () => {
    const { container } = await renderPod('routine_zoe');

    const slots = Array.from(container.querySelectorAll('.cio-agentic-plan-slot')).map((slot) =>
      within(slot as HTMLElement)
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.cio-step')?.textContent),
    );
    expect(slots).toEqual([
      ['Step 1', 'Step 2', 'Step 3'],
      ['Step 1', 'Step 2'],
    ]);
    expect(screen.getAllByText('Ceramide Barrier Moisturiser')).toHaveLength(2);
    // the AHA toner isn't in the response; the note still shows, unattached to any tile
    expect(screen.getByText('Use AHA and retinol on different nights.')).toBeInTheDocument();
    expect(screen.getAllByText('Required with retinol').length).toBeGreaterThan(0);
  });

  it('drops a plan whose required line it cannot resolve, and renders classic when none is left', () => {
    const { response } = fixture('recipe_new_visitor');
    const lostTile = {
      ...response.agentic,
      results: response.agentic.results.filter(({ data }: any) => data.id !== 'broccoli'),
    };
    const results = response.results.map((r: any) => ({ id: r.data.id }));

    const agentic: any = transformAgentic(lostTile, results);
    expect(agentic.plans.map(({ id }: any) => id)).toEqual(['p_soup', 'p_fajitas']);
    expect(transformAgentic({ ...lostTile, plans: [] }, results)).toBeUndefined();
  });
});
