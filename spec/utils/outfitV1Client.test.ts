import { transformRecommendationResponse } from '../../src/utils/transformers';

jest.mock('../../src/constants', () => ({
  ...jest.requireActual('../../src/constants'),
  // a v1 library: renders and lists intent_groups only
  RENDERED_AGENTIC_TYPES: ['intent_groups'],
}));

const fixture = (name: string) =>
  JSON.parse(JSON.stringify(require(`../../spike-fixtures/${name}.json`))); // eslint-disable-line

describe('a v1 (intent_groups-only) client meeting outfit content', () => {
  it('renders an outfit block as classic', () => {
    const data = transformRecommendationResponse(fixture('pod_outfit_served'));

    expect(data!.response.agentic).toBeUndefined();
    expect(data!.response.results.map(({ id }) => id)).toHaveLength(5);
  });

  it('renders occasions flattened into intent_groups as plain chips: slots, swaps, closet and anchor are gone', () => {
    const data = transformRecommendationResponse(fixture('pod_outfit_flattened_as_intent_groups'));
    const agentic = data!.response.agentic!;

    expect(agentic.type).toBe('intent_groups');
    expect(agentic.chips.map(({ label, itemIds }) => [label, itemIds])).toEqual([
      ['With your closet', ['nw-oxford', 'nw-jeans', 'nw-chelsea']],
      ['The Fall Look', ['nw-coat', 'nw-greytr', 'nw-loafers']],
      ['Dress it up', ['nw-greytr', 'nw-chelsea', 'nw-belt']],
      ['Weekend', ['nw-jeans', 'nw-sneakers', 'nw-tote']],
    ]);
    expect(Object.keys(agentic)).not.toContain('looks');
    expect(Object.keys(agentic)).not.toContain('ownedItemIds');
  });
});
