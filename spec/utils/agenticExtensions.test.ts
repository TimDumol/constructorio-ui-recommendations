import fs from 'fs';
import path from 'path';
import {
  MAX_AGENTIC_TYPES_VALUES,
  INTENT_GROUPS_CAPABILITIES,
  asaResponseToModule,
  buildAgentButtonClick,
  buildAsaChatRequest,
  chipActionType,
  mergeAgenticFragment,
  optInValues,
  reconcileSelection,
  refinedPodParameters,
  rendersType,
  shouldMerge,
} from '../../src/utils/agenticExtensions';
import { transformAgentic, transformResultItem } from '../../src/utils/transformers';

const OUT = path.join(__dirname, '../../spike-fixtures/u7');
const report: Record<string, any> = {};

// Northwind "Similar items" pod on the Soundcore Space Q45 PDP (vision §9, electronics demo)
const item = (id: string, name: string, price: number) => ({
  data: { id, price },
  value: name,
  is_slotted: false,
  labels: {},
  matched_terms: [],
});
const RESULTS = [
  item('sony-wh-1000xm5', 'WH-1000XM5', 399.99),
  item('bose-qc-ultra', 'QuietComfort Ultra', 429.0),
  item('sennheiser-momentum-4', 'Momentum 4 Wireless', 379.95),
  item('apple-airpods-max', 'AirPods Max', 549.0),
  item('sony-wh-1000xm4', 'WH-1000XM4', 279.99),
];
const SPACE_ONE = item('soundcore-space-one', 'Space One', 99.99);
const JABRA = item('jabra-evolve2-75', 'Evolve2 75', 299.0);

const BASE = {
  type: 'intent_groups',
  title: 'Worth a look before you buy',
  text: 'What each one does better than the Space Q45.',
  chips: [
    { id: 'c_calls', label: 'For calls', item_ids: ['sony-wh-1000xm5', 'bose-qc-ultra', 'sennheiser-momentum-4'] },
    { id: 'c_travel', label: 'For travel', item_ids: ['bose-qc-ultra', 'sony-wh-1000xm5', 'sony-wh-1000xm4'] },
  ],
};

const RESERVED_CHIPS = [
  { id: 'c_under200', label: 'Under $200', item_ids: [], action: { type: 'refine', filter: { name: 'price', value: ['0-200'] } } },
  { id: 'c_ask_calls', label: 'Which one is best for long calls?', item_ids: [], action: { type: 'ask' } },
  { id: 'c_open', label: 'Ask anything', item_ids: [], action: { type: 'open_agent' } },
  { id: 'c_more', label: 'Show me a full setup', item_ids: [], action: { type: 'expand', promise_id: 'p_setup' } },
];

const ids = (agentic: any) => agentic?.chips?.map((c: any) => c.id);

afterAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'merge_report.json'), `${JSON.stringify(report, null, 2)}\n`);
});

describe('opt-in values for independently shippable capabilities', () => {
  it('fits one type with five capabilities, but not the planned types', () => {
    const one = optInValues(['intent_groups'], { intent_groups: INTENT_GROUPS_CAPABILITIES });
    expect(one).toHaveLength(6);

    // compare, recipe, routine, outfit are planned; each will have actions and default_chip
    const planned = ['intent_groups', 'compare', 'recipe', 'routine', 'outfit'];
    const all = optInValues(
      planned,
      Object.fromEntries(planned.map((t) => [t, INTENT_GROUPS_CAPABILITIES])),
    );
    report.opt_in_value_count = { one_type: one.length, planned_types: all.length };
    expect(all.length).toBeGreaterThan(MAX_AGENTIC_TYPES_VALUES);
  });
});

describe('a v1 client meeting reserved chips', () => {
  it('drops every action chip and keeps the item chips', () => {
    const agentic = transformAgentic(
      { ...BASE, chips: [...BASE.chips, ...RESERVED_CHIPS] },
      RESULTS.map((r) => transformResultItem(r as any)),
    );
    expect(agentic?.chips.map((c) => c.id)).toEqual(['c_calls', 'c_travel']);
  });

  it('renders classic when only action chips survive', () => {
    const agentic = transformAgentic(
      { ...BASE, chips: RESERVED_CHIPS },
      RESULTS.map((r) => transformResultItem(r as any)),
    );
    expect(agentic).toBeUndefined();
  });

  it('classifies chip actions', () => {
    expect([...BASE.chips, ...RESERVED_CHIPS, { id: 'x', action: { type: 'compare' } }].map(chipActionType)).toEqual(
      ['items', 'items', 'refine', 'ask', 'open_agent', 'expand', 'unknown'],
    );
  });
});

describe('refine', () => {
  it('re-requests the pod with the filter, replacing a same-name filter', () => {
    const params = refinedPodParameters(
      { itemIds: 'soundcore-space-q45', numResults: 5, filters: { price: ['300-600'], brand: ['Sony'] } },
      RESERVED_CHIPS[0],
    );
    expect(params.filters).toEqual({ price: ['0-200'], brand: ['Sony'] });
  });
});

describe('hand-off to ASA', () => {
  const ctx = {
    podId: 'pdp_similar',
    resultId: '3f9c2a10-parent',
    selectedCtaId: 'c_calls',
    seedItemId: 'soundcore-space-q45',
  };

  it('builds the payloads the validator checks', () => {
    const payloads = {
      chat_ask_anything_no_input_with_context: buildAsaChatRequest(ctx, { domain: 'assistant', includeContext: true }),
      chat_ask_anything_no_input_no_context: buildAsaChatRequest(ctx, { domain: 'assistant', includeContext: false }),
      chat_ask_chip_label_no_context: buildAsaChatRequest(ctx, {
        domain: 'assistant',
        shopperInput: 'Which one is best for long calls?',
        includeContext: false,
      }),
      chat_ask_chip_label_with_context: buildAsaChatRequest(ctx, {
        domain: 'assistant',
        shopperInput: 'Which one is best for long calls?',
        includeContext: true,
      }),
      button_click_with_context: buildAgentButtonClick(ctx, 'assistant'),
      button_click_with_context_seed_item_ids: buildAgentButtonClick(ctx, 'assistant', 'seed_item_ids'),
      button_click_entry_is_a_chip: buildAgentButtonClick({ ...ctx, selectedCtaId: 'c_open' }, 'assistant'),
    };
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'handoff_payloads.json'), `${JSON.stringify(payloads, null, 2)}\n`);
    expect(payloads.button_click_with_context.cta_id).toBe('c_calls');
  });
});

describe('the five merge rules under adversarial sequences', () => {
  const FA = {
    type: 'intent_groups',
    title: 'For your work calls',
    text: 'Picked for call quality and comfort.',
    chips: [{ id: 'c_calls', label: 'For calls', item_ids: ['sony-wh-1000xm5', 'jabra-evolve2-75'] }],
    results: [JABRA],
  };
  const FB = {
    type: 'intent_groups',
    title: 'Worth a look before you buy',
    text: 'Cheaper picks too.',
    chips: [{ id: 'c_budget', label: 'Under $300', item_ids: ['soundcore-space-one', 'sony-wh-1000xm4'] }],
    results: [SPACE_ONE],
  };

  it('two fragments in either order end in different blocks', () => {
    const ab = mergeAgenticFragment(mergeAgenticFragment(BASE, FA, RESULTS).agentic, FB, RESULTS).agentic;
    const ba = mergeAgenticFragment(mergeAgenticFragment(BASE, FB, RESULTS).agentic, FA, RESULTS).agentic;
    report.order = {
      ab: { title: ab.title, chips: ids(ab), results: ab.results.map((r: any) => r.data.id) },
      ba: { title: ba.title, chips: ids(ba), results: ba.results.map((r: any) => r.data.id) },
    };
    expect(ab.title).not.toEqual(ba.title);
    expect(ids(ab)).toEqual(['c_calls', 'c_travel', 'c_budget']);
    expect(ids(ba)).toEqual(['c_calls', 'c_travel', 'c_budget']);
    expect(ab.results.map((r: any) => r.data.id)).not.toEqual(ba.results.map((r: any) => r.data.id));
  });

  it('a fragment that relies on an earlier fragment breaks when it arrives first', () => {
    // the server, holding no session, assumed FA's Jabra had already been merged
    const relying = {
      type: 'intent_groups',
      title: BASE.title,
      text: BASE.text,
      chips: [{ id: 'c_work', label: 'For the office', item_ids: ['jabra-evolve2-75', 'bose-qc-ultra'] }],
    };
    const shown = (agentic: any) =>
      transformAgentic(agentic, RESULTS.map((r) => transformResultItem(r as any)))?.chips.find(
        (c) => c.id === 'c_work',
      )?.itemIds;
    const relyingFirst = mergeAgenticFragment(BASE, relying, RESULTS).agentic;
    const faFirst = mergeAgenticFragment(mergeAgenticFragment(BASE, FA, RESULTS).agentic, relying, RESULTS).agentic;
    report.relies_on_earlier = { relying_first: shown(relyingFirst), fa_first: shown(faFirst) };
    expect(shown(relyingFirst)).toEqual(['bose-qc-ultra']);
    expect(shown(faFirst)).toEqual(['jabra-evolve2-75', 'bose-qc-ultra']);
  });

  it('a fragment replaces the chip the shopper has selected', () => {
    const { agentic } = mergeAgenticFragment(BASE, FA, RESULTS);
    const sel = reconcileSelection(BASE, agentic, 'c_calls');
    report.replace_selected = sel;
    expect(sel.effect).toBe('selected_chip_changed_under_shopper');
  });

  it('appends past the four-chip limit', () => {
    const many = {
      type: 'intent_groups',
      title: BASE.title,
      text: BASE.text,
      chips: ['c3', 'c4', 'c5'].map((id) => ({ id, label: id, item_ids: ['sony-wh-1000xm5', 'bose-qc-ultra'] })),
    };
    const { agentic } = mergeAgenticFragment(BASE, many, RESULTS);
    report.past_four = ids(agentic);
    expect(agentic.chips).toHaveLength(5);
  });

  it('a replaced chip can fall below N, and the client cannot know N', () => {
    const thin = {
      type: 'intent_groups',
      title: BASE.title,
      text: BASE.text,
      chips: [{ id: 'c_travel', label: 'For travel', item_ids: ['bose-qc-ultra'] }],
    };
    const { agentic } = mergeAgenticFragment(BASE, thin, RESULTS);
    report.below_n = agentic.chips.find((c: any) => c.id === 'c_travel').item_ids;
    expect(agentic.chips.find((c: any) => c.id === 'c_travel').item_ids).toHaveLength(1);
  });

  it('a different type replaces the block, and an unknown one turns it classic', () => {
    const recipe = { type: 'routine', title: 'Your call-ready kit', text: 'Headset, stand, case.', steps: [] };
    const { agentic, effects } = mergeAgenticFragment(BASE, recipe, RESULTS);
    report.different_type = {
      effects,
      selection: reconcileSelection(BASE, agentic, 'c_calls').effect,
      renders: rendersType(agentic),
    };
    expect(rendersType(agentic)).toBe(false);
  });

  it('a fragment with only a title on a classic pod is dropped; on an agentic pod it applies', () => {
    const titleOnly = { type: 'intent_groups', title: 'Back for the Q45, Aisha?', text: 'Picked for calls.' };
    report.title_only = {
      on_classic: mergeAgenticFragment(undefined, titleOnly, RESULTS).effects,
      on_agentic: mergeAgenticFragment(BASE, titleOnly, RESULTS).effects,
    };
    expect(mergeAgenticFragment(undefined, titleOnly, RESULTS).agentic).toBeUndefined();
  });

  it('the same fragment twice is idempotent', () => {
    const once = mergeAgenticFragment(BASE, FA, RESULTS).agentic;
    const twice = mergeAgenticFragment(once, FA, RESULTS).agentic;
    expect(twice).toEqual(once);
  });

  it('cannot add a second variation tile that shares a data.id', () => {
    const variation = { ...JABRA, data: { ...JABRA.data, variation_id: 'jabra-evolve2-75-usb-a' } };
    const first = mergeAgenticFragment(BASE, FA, RESULTS).agentic;
    const { agentic, effects } = mergeAgenticFragment(first, { ...FA, results: [variation] }, RESULTS);
    report.variation = effects;
    expect(agentic.results).toHaveLength(1);
  });

  it('nothing stops an item a sibling pod shows from arriving', () => {
    const siblingShows = new Set(['soundcore-space-one']);
    const { agentic } = mergeAgenticFragment(BASE, FB, RESULTS);
    const dup = agentic.results.filter((r: any) => siblingShows.has(r.data.id)).map((r: any) => r.data.id);
    report.sibling_claimed = dup;
    expect(dup).toEqual(['soundcore-space-one']);
  });

  it('fields outside the five rules have no merge behaviour', () => {
    const { effects } = mergeAgenticFragment(BASE, { ...FA, default_chip_id: 'c_calls' }, RESULTS);
    report.unruled = effects.filter((e) => e.startsWith('unruled'));
    expect(report.unruled).toEqual(['unruled_field:default_chip_id']);
  });

  it('cannot remove a chip that went stale', () => {
    const { agentic } = mergeAgenticFragment(BASE, { ...FB, chips: [] }, RESULTS);
    expect(ids(agentic)).toEqual(['c_calls', 'c_travel']);
  });

  it('the literal rules merge a fragment after the deadline and after navigation', () => {
    const fire = { parentResultId: 'p1', navigationToken: 1, firedAt: 0, deadlineMs: 800 };
    const state = { navigationToken: 1, now: 0, mergedFragmentIds: new Set<string>(), currentParentResultId: 'p1' };
    report.guards = {
      late: shouldMerge(fire, 'f1', { ...state, now: 1200 }).reason,
      navigated: shouldMerge(fire, 'f1', { ...state, navigationToken: 2 }).reason,
      parent_replaced_by_refine: shouldMerge(fire, 'f1', { ...state, currentParentResultId: 'p2' }).reason,
      duplicate: shouldMerge(fire, 'f1', { ...state, mergedFragmentIds: new Set(['f1']) }).reason,
      literal_merge_after_deadline: mergeAgenticFragment(BASE, FA, RESULTS).effects.length > 0,
    };
    expect(report.guards.late).toBe('past_deadline');
  });
});

describe("search's shape: ASA's response beside the module", () => {
  it('reads ASA ids, not the pod ones', () => {
    const asa = JSON.parse(fs.readFileSync(path.join(OUT, 'asa_recommendations_response.json'), 'utf8'));
    const module = asaResponseToModule(asa);
    report.search_shape = module;
    expect(module.itemsResultId).not.toBe(module.asaResultId);
  });
});
