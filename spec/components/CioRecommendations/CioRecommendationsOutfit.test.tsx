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
    // like the real card: it carries data-cnstrc-item-id and emits the product-card click
    ProductCard: ({ product }: any) => (
      <button
        type='button'
        className='mock-card'
        data-cnstrc-item-id={product.id}
        onClick={(e) =>
          actual.dispatchCioEvent(actual.CIO_EVENTS.productCard.click, { product }, e.currentTarget)
        }>
        {product.name}
      </button>
    ),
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
  trackConversion: jest.fn(),
};

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: { getRecommendations: mockGetRecommendations },
    tracker: mockTracker,
  })),
);

const slots = () =>
  Array.from(document.querySelectorAll('.cio-agentic-slot')).map((slot) => [
    slot.querySelector('.cio-agentic-slot-label')!.textContent,
    slot.querySelector('[data-cnstrc-item-id]')!.getAttribute('data-cnstrc-item-id'),
    !!slot.querySelector('.cio-agentic-owned'),
  ]);

async function renderOutfit() {
  mockGetRecommendations.mockResolvedValue(fixture('pod_outfit_served'));
  render(
    <CioRecommendations
      apiKey={DEMO_API_KEY}
      podId='pdp_outfit'
      agenticTracking='client'
      cioClient={
        {
          recommendations: { getRecommendations: mockGetRecommendations },
          tracker: mockTracker,
        } as any
      }
    />,
  );
  await screen.findByText('Ways to wear it');
}

describe('CioRecommendations agentic outfit (u5 extension)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opts in to outfit next to intent_groups', async () => {
    await renderOutfit();

    expect(mockGetRecommendations).toHaveBeenCalledWith('pdp_outfit', {
      fmtOptions: { agentic_types: ['intent_groups', 'outfit'] },
    });
  });

  it('first paints the default look, not results, with owned pieces marked', async () => {
    await renderOutfit();

    expect(screen.queryByTestId('mock-carousel')).toBeNull();
    expect(screen.getByRole('button', { name: 'With your closet' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(slots()).toEqual([
      ['Shirt', 'nw-oxford', true],
      ['Trousers', 'nw-jeans', true],
      ['Shoes', 'nw-chelsea', false],
    ]);
    expect(screen.getByRole('button', { name: 'Add the 1 pieces' })).toBeInTheDocument();
    // the only view without ctaId lists the look, so it can't be compared with the classic arm's
    expect(mockTracker.trackRecommendationView).toHaveBeenCalledTimes(1);
    expect(mockTracker.trackRecommendationView.mock.calls[0][0]).toMatchObject({
      podId: 'pdp_outfit',
      resultId: '8d21dddd-0000-4000-8000-0000000000u5',
      numResultsViewed: 3,
      items: [{ itemId: 'nw-oxford' }, { itemId: 'nw-jeans' }, { itemId: 'nw-chelsea' }],
    });
    expect(mockTracker.trackRecommendationView.mock.calls[0][0].ctaId).toBeUndefined();
  });

  it('swaps a slot and sends a swap CTA click that cannot say which item it swapped in', async () => {
    await renderOutfit();

    fireEvent.click(screen.getByRole('button', { name: 'Swap Shoes (3)' }));

    expect(slots()[2]).toEqual(['Shoes', 'nw-desertb', false]);
    expect(mockTracker.trackRecommendationCtaClick).toHaveBeenCalledWith({
      podId: 'pdp_outfit',
      resultId: '8d21dddd-0000-4000-8000-0000000000u5',
      section: 'Products',
      seedItemIds: 'nw-sweater',
      ctaId: 'o_closet__shoes',
      ctaType: 'swap',
    });
    // the shirt and trousers are owned, so the look still adds one piece
    expect(screen.getByRole('button', { name: 'Add the 1 pieces' })).toBeInTheDocument();
  });

  it('changes occasion with a view carrying the occasion chip', async () => {
    await renderOutfit();

    fireEvent.click(screen.getByRole('button', { name: 'The Fall Look' }));

    expect(slots()).toEqual([
      ['Coat', 'nw-coat', false],
      ['Trousers', 'nw-greytr', false],
      ['Shoes', 'nw-loafers', false],
    ]);
    expect(mockTracker.trackRecommendationView).toHaveBeenLastCalledWith(
      expect.objectContaining({ ctaId: 'o_fall', numResultsViewed: 3 }),
    );
    // selecting the shown occasion again does not clear it: an outfit always shows a look
    fireEvent.click(screen.getByRole('button', { name: 'The Fall Look' }));
    expect(screen.getByRole('button', { name: 'The Fall Look' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('adds the look as a CTA click plus one add-to-cart per piece, none of them tied to the pod', async () => {
    await renderOutfit();
    fireEvent.click(screen.getByRole('button', { name: 'The Fall Look' }));

    fireEvent.click(screen.getByRole('button', { name: 'Add the 3 pieces' }));

    expect(mockTracker.trackRecommendationCtaClick).toHaveBeenLastCalledWith(
      expect.objectContaining({ ctaId: 'o_fall__add', ctaType: 'add_all' }),
    );
    expect(mockTracker.trackConversion.mock.calls.map(([, p]) => p.itemId)).toEqual([
      'nw-coat',
      'nw-greytr',
      'nw-loafers',
    ]);
    mockTracker.trackConversion.mock.calls.forEach(([, p]) => {
      expect(p).not.toHaveProperty('podId');
      expect(p).not.toHaveProperty('resultId');
    });
  });

  it('sends a click in a look with the occasion as ctaId and the position in the look', async () => {
    await renderOutfit();
    fireEvent.click(screen.getByRole('button', { name: 'The Fall Look' }));

    fireEvent.click(screen.getByRole('button', { name: 'Brown suede loafers' }));

    expect(mockTracker.trackRecommendationClick).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'nw-loafers',
        ctaId: 'o_fall',
        resultPositionOnPage: 3,
        numResultsPerPage: 3,
      }),
    );
  });

  it('sends a click on the default look with the default occasion as ctaId', async () => {
    await renderOutfit();

    fireEvent.click(screen.getByRole('button', { name: 'White Oxford shirt' }));

    expect(mockTracker.trackRecommendationClick).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'nw-oxford', ctaId: 'o_closet', resultPositionOnPage: 1 }),
    );
  });

  it('a look keeps one tile per slot even when its ids repeat across looks', async () => {
    await renderOutfit();
    fireEvent.click(screen.getByRole('button', { name: 'Weekend' }));

    // jeans: owned, shown in the closet look and again here as the trousers slot
    expect(slots()[0]).toEqual(['Trousers', 'nw-jeans', true]);
    expect(
      within(document.querySelector('.cio-agentic-look')!).getAllByText('Dark-wash jeans'),
    ).toHaveLength(1);
  });
});
