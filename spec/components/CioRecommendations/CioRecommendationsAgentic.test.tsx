import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendations from '../../../src/components/CioRecommendations';
import { transformAgentic } from '../../../src/utils/transformers';
import { DEMO_API_KEY } from '../../../src/constants';

jest.mock('@constructor-io/constructorio-ui-components', () => ({
  ...jest.requireActual('@constructor-io/constructorio-ui-components'),
  Carousel: ({ items }: any) => (
    <ul data-testid='mock-carousel'>
      {items.map((item: any) => (
        <li key={item.id} data-cnstrc-item-id={item.id}>
          {item.name}
        </li>
      ))}
    </ul>
  ),
}));

const mockGetRecommendations = jest.fn();

jest.mock('@constructor-io/constructorio-client-javascript', () =>
  jest.fn().mockImplementation(() => ({
    recommendations: { getRecommendations: mockGetRecommendations },
  })),
);

const apiItem = (id: string) => ({
  value: `Product ${id}`,
  data: { id, url: `https://example.com/${id}`, image_url: `https://example.com/${id}.jpg` },
  matched_terms: [],
  is_slotted: false,
  labels: {},
  strategy: { id: 'complementary' },
  result_id: 'rid-1',
});

const agenticBlock = {
  type: 'intent_groups',
  title: 'Pair it',
  message: 'Pick one.',
  follow_up_refinement: {
    options: ['What to wear', 'Carry it'],
    choices: [
      { id: 'c_wear', label: 'What to wear', item_ids: ['p2', 'p3'] },
      { id: 'c_carry', label: 'Carry it', item_ids: ['p3', 'gone'] },
    ],
  },
  results: [apiItem('p3')],
};

const agenticResponse = {
  request: { pod_id: 'pdp_pod', item_id: 'seed' },
  response: {
    results: [apiItem('p1'), apiItem('p2')],
    total_num_results: 2,
    pod: { id: 'pdp_pod', display_name: 'You may also like' },
    agentic: agenticBlock,
  },
  result_id: 'rid-1',
};

const carouselIds = () =>
  Array.from(screen.getByTestId('mock-carousel').querySelectorAll('li')).map((li) =>
    li.getAttribute('data-cnstrc-item-id'),
  );

describe('transformAgentic', () => {
  it('maps chips and runs delta items through the item transformer', () => {
    const agentic = transformAgentic(agenticBlock);

    expect(agentic?.title).toBe('Pair it');
    expect(agentic?.chips).toEqual([
      { id: 'c_wear', label: 'What to wear', itemIds: ['p2', 'p3'] },
      { id: 'c_carry', label: 'Carry it', itemIds: ['p3', 'gone'] },
    ]);
    expect(agentic?.results[0]).toMatchObject({
      id: 'p3',
      name: 'Product p3',
      strategyId: 'complementary',
    });
  });

  it('drops a block without usable chips', () => {
    expect(transformAgentic(undefined)).toBeUndefined();
    expect(transformAgentic({ type: 'intent_groups', results: 'x' })).toBeUndefined();
    expect(
      transformAgentic({ type: 'intent_groups', follow_up_refinement: { choices: [{ id: 1 }] } }),
    ).toBeUndefined();
  });
});

describe('CioRecommendations with agentic content', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRecommendations.mockResolvedValue(agenticResponse);
  });

  it('sends agentic_types only when opted in, keeping the caller fmtOptions', async () => {
    const parameters = { itemIds: 'seed', fmtOptions: { fields: ['id'] } };
    const { rerender } = render(
      <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_pod' parameters={parameters} />,
    );
    await waitFor(() => expect(mockGetRecommendations).toHaveBeenCalledTimes(1));
    expect(mockGetRecommendations).toHaveBeenLastCalledWith('pdp_pod', parameters);

    rerender(
      <CioRecommendations
        apiKey={DEMO_API_KEY}
        podId='pdp_pod'
        parameters={parameters}
        agenticTypes={['intent_groups']}
      />,
    );
    await waitFor(() => expect(mockGetRecommendations).toHaveBeenCalledTimes(2));
    expect(mockGetRecommendations).toHaveBeenLastCalledWith('pdp_pod', {
      itemIds: 'seed',
      fmtOptions: { fields: ['id'], agentic_types: ['intent_groups'] },
    });
  });

  it('renders the agentic title and chips, and a chip filters the carousel locally', async () => {
    render(
      <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_pod' agenticTypes={['intent_groups']} />,
    );

    await waitFor(() => expect(screen.getByText('Pair it')).toBeInTheDocument());
    expect(screen.getByText('Pick one.')).toBeInTheDocument();
    expect(carouselIds()).toEqual(['p1', 'p2']);

    fireEvent.click(screen.getByRole('button', { name: 'What to wear' }));
    // p3 is a delta item: in the chip but not in the pod's results
    expect(carouselIds()).toEqual(['p2', 'p3']);
    expect(screen.getByRole('button', { name: 'What to wear' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // `gone` is in the chip but in neither list, so it is skipped
    fireEvent.click(screen.getByRole('button', { name: 'Carry it' }));
    expect(carouselIds()).toEqual(['p3']);

    fireEvent.click(screen.getByRole('button', { name: 'Carry it' }));
    expect(carouselIds()).toEqual(['p1', 'p2']);
    expect(mockGetRecommendations).toHaveBeenCalledTimes(1);
  });

  it('renders delta items inside the pod tracking container', async () => {
    const { container } = render(
      <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_pod' agenticTypes={['intent_groups']} />,
    );
    await waitFor(() => expect(screen.getByText('Pair it')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'What to wear' }));
    const deltaCard = container.querySelector('[data-cnstrc-item-id="p3"]');

    expect(deltaCard?.closest('[data-cnstrc-recommendations]')).toHaveAttribute(
      'data-cnstrc-result-id',
      'rid-1',
    );
  });

  it('passes agentic state to render props', async () => {
    const renderProps = jest.fn().mockReturnValue(<div>custom</div>);
    render(
      <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_pod' agenticTypes={['intent_groups']}>
        {renderProps}
      </CioRecommendations>,
    );

    await waitFor(() => expect(screen.getByText('custom')).toBeInTheDocument());
    const props = renderProps.mock.calls.at(-1)[0];

    expect(props.agentic.chips).toHaveLength(2);
    expect(props.activeChipId).toBeNull();
    expect(props.onChipClick).toBeInstanceOf(Function);
  });

  it('renders the classic pod when the response has no agentic block', async () => {
    mockGetRecommendations.mockResolvedValue({
      ...agenticResponse,
      response: { ...agenticResponse.response, agentic: undefined },
    });
    render(
      <CioRecommendations apiKey={DEMO_API_KEY} podId='pdp_pod' agenticTypes={['intent_groups']} />,
    );

    await waitFor(() => expect(screen.getByText('You may also like')).toBeInTheDocument());
    expect(screen.queryByRole('button')).toBeNull();
  });
});
