/**
 * u1 spike: render every distinct pod response the server test produced with the real
 * CioRecommendations (client tracking mode), drive the chips and tiles, and capture the wire
 * payloads a real JS client (the local spike build) queues for each interaction. The Python
 * A/B simulation stamps shoppers' `i`, `result_id` and times onto these templates.
 *
 * U1_REQUESTS=<server worktree>/tests/.../u1_ab_out/requests.jsonl U1_TEMPLATES_OUT=<file> npx jest spec/u1
 */
import fs from 'fs';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import CioRecommendations from '../../src/components/CioRecommendations';

// eslint-disable-next-line @typescript-eslint/no-var-requires, import/no-dynamic-require
const ConstructorIO = require(`${process.env.U1_JS_CLIENT ||
  '/Users/tim.dumol/devel/constructorio-client-javascript-spike-agentic'}/lib/constructorio`);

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
              {`tile ${item.id}`}
            </button>
          </li>
        ))}
      </ul>
    ),
  };
});

const requestsPath = process.env.U1_REQUESTS;
const outPath = process.env.U1_TEMPLATES_OUT;
const describeIf = requestsPath && outPath ? describe : describe.skip;

type Row = { i: string | null; seed: string; surface: string; pod_id: string; response: any };

function distinctKey(row: Row) {
  const { result_id: resultId, ...body } = row.response;
  // the request echo carries `i`; everything else is what renders
  const { i, ...request } = body.request || {};
  return JSON.stringify({ ...body, request });
}

function makeClient(sent: Array<{ url: string; body: any }>) {
  const fetch = jest.fn((url: string, init: any = {}) => {
    sent.push({ url, body: init.body ? JSON.parse(init.body) : null });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
  return new ConstructorIO({
    apiKey: 'key_u1',
    sendTrackingEvents: true,
    trackingSendDelay: 0,
    fetch,
  });
}

describeIf('u1 PDP loop: payload templates from the real library and client', () => {
  const rows: Row[] = requestsPath
    ? fs
        .readFileSync(requestsPath, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
  const representatives = new Map<string, Row>();
  rows.forEach((row) => {
    const key = distinctKey(row);
    if (!representatives.has(key)) representatives.set(key, row);
  });
  const templates: any[] = [];

  beforeAll(() => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Macintosh) u1-sim',
      configurable: true,
    });
    window.sessionStorage.setItem('_constructorio_is_human', 'true');
  });

  afterAll(() => {
    const order = Array.from(representatives.keys());
    const assignment = rows.map((row) => order.indexOf(distinctKey(row)));
    fs.writeFileSync(outPath as string, JSON.stringify({ templates, assignment }, null, 1));
  });

  it.each(Array.from(representatives.entries()).map(([key, row], n) => [n, `${row.pod_id} ${row.seed} ${row.surface} n=${row.response.response.results.length} ${key.length}`.slice(0, 200), row]))(
    'template %i %s',
    async (n, label, row: Row) => {
      const key = label;
      const sent: Array<{ url: string; body: any }> = [];
      const actions: any[] = [];
      const client = makeClient(sent);
      const { tracker } = client;
      ['trackRecommendationView', 'trackRecommendationClick', 'trackRecommendationCtaClick'].forEach(
        (method) => {
          const original = tracker[method].bind(tracker);
          tracker[method] = (params: any) => {
            actions.push({ method, params });
            return original(params);
          };
        },
      );
      client.recommendations.getRecommendations = jest.fn().mockResolvedValue(row.response);

      const { container } = render(
        <CioRecommendations
          apiKey='key_u1'
          podId={row.pod_id}
          cioClient={client}
          agenticTracking='client'
        />,
      );
      await screen.findByTestId('mock-carousel');

      const tiles = () =>
        within(screen.getByTestId('mock-carousel'))
          .queryAllByRole('listitem')
          .map((li) => li.getAttribute('data-cnstrc-item-id'));
      const clickTile = (index: number) =>
        fireEvent.click(
          within(screen.getByTestId('mock-carousel')).getAllByRole('button')[index],
        );
      const steps: any[] = [];
      const step = async (name: string, detail: any, fn: () => void) => {
        const before = actions.length;
        act(fn);
        steps.push({ name, ...detail, actions: [before, actions.length] });
      };

      steps.push({ name: 'render', tiles: tiles(), actions: [0, actions.length] });
      tiles().forEach((itemId, index) =>
        step('click', { chip: null, item_id: itemId, index }, () => clickTile(index)),
      );
      const chips = Array.from(
        container.querySelectorAll('button[aria-pressed]'),
      ) as HTMLButtonElement[];
      for (const chipButton of chips) {
        const label = chipButton.textContent;
        await step('chip', { label }, () => fireEvent.click(chipButton));
        const chipId = container
          .querySelector('[data-cnstrc-cta-id]')
          ?.getAttribute('data-cnstrc-cta-id');
        steps[steps.length - 1].chip = chipId;
        steps[steps.length - 1].tiles = tiles();
        tiles().forEach((itemId, index) =>
          step('click', { chip: chipId, item_id: itemId, index }, () => clickTile(index)),
        );
        await step('clear', { chip: chipId }, () => fireEvent.click(chipButton));
      }
      const conversions: any = {};
      const items = [
        ...row.response.response.results,
        ...(row.response.response.agentic?.results || []),
      ];
      items.forEach((item: any) => {
        const before = actions.length;
        actions.push({ method: 'trackConversion', params: { itemId: item.data.id } });
        tracker.trackConversion(undefined, {
          itemId: item.data.id,
          itemName: item.value,
          variationId: item.data.variation_id,
          revenue: 10,
          section: 'Products',
          type: 'add_to_cart',
          conversionLocation: 'pdp',
        });
        conversions[item.data.id] = before;
      });

      await waitFor(() => expect(sent.length).toBe(actions.length), { timeout: 5000 });
      templates.push({
        n,
        key_row: { i: row.i, seed: row.seed, surface: row.surface, pod_id: row.pod_id },
        result_id: row.response.result_id,
        agentic: !!row.response.response.agentic,
        steps,
        conversions,
        actions: actions.map((a, index) => ({ method: a.method, wire: sent[index] })),
      });
      cleanup();
      expect(key).toBeTruthy();
    },
  );
});
