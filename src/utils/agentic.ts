import { Agentic, Item } from '../types';

// eslint-disable-next-line import/prefer-default-export
export function getChipItems(
  results: Array<Item>,
  agentic: Agentic | undefined,
  activeChipId: string | null,
): Array<Item> {
  const chip = agentic?.chips.find(({ id }) => id === activeChipId);
  if (!agentic || !chip) return results;

  const pool = new Map([...results, ...agentic.results].map((item) => [item.id, item]));

  return chip.itemIds.map((id) => pool.get(id)).filter((item): item is Item => !!item);
}
