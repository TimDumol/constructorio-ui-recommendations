import type { Meta, StoryObj } from '@storybook/react';
import CioRecommendations from '../../../components/CioRecommendations';
import podServed from '../../../../spike-fixtures/pod_served.json';
import podEdgeCases from '../../../../spike-fixtures/pod_served_edge_cases.json';
import podReserved from '../../../../spike-fixtures/pod_reserved_fields.json';
import podUnknownType from '../../../../spike-fixtures/pod_unknown_type.json';

// SPIKE: a fake client that serves a spike fixture and logs tracker calls to the console
const fixtureClient = (fixture: unknown): any => ({
  recommendations: {
    getRecommendations: (podId: string, parameters: unknown) => {
      // eslint-disable-next-line no-console
      console.log('getRecommendations', podId, parameters);

      return Promise.resolve(JSON.parse(JSON.stringify(fixture)));
    },
  },
  tracker: {
    trackRecommendationView: (p: unknown) => console.log('trackRecommendationView', p), // eslint-disable-line no-console
    trackRecommendationClick: (p: unknown) => console.log('trackRecommendationClick', p), // eslint-disable-line no-console
    trackRecommendationCtaClick: (p: unknown) => console.log('trackRecommendationCtaClick', p), // eslint-disable-line no-console
  },
});

const meta = {
  title: 'Spike/Agentic intent_groups',
  component: CioRecommendations,
} satisfies Meta<typeof CioRecommendations>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Served: Story = {
  args: {
    apiKey: 'key_spike',
    podId: 'pdp_alternatives',
    cioClient: fixtureClient(podServed),
    agenticTracking: 'client',
  },
};

export const EdgeCases: Story = {
  args: { ...Served.args, cioClient: fixtureClient(podEdgeCases) } as Story['args'],
};

export const ReservedFields: Story = {
  args: { ...Served.args, cioClient: fixtureClient(podReserved) } as Story['args'],
};

export const UnknownType: Story = {
  args: { ...Served.args, cioClient: fixtureClient(podUnknownType) } as Story['args'],
};
