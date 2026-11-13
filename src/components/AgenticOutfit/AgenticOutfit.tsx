import React, { useState } from 'react';
import { ProductCard } from '@constructor-io/constructorio-ui-components';
import { AgenticOutfit as AgenticOutfitBlock, AgenticLook, Item } from '../../types';
import AgenticChips from '../AgenticChips';

export interface AgenticOutfitProps {
  agentic: AgenticOutfitBlock;
  /** `results` then `agentic.results`, so every slot id resolves */
  tiles: Array<Item>;
  /** The occasion shown; owned by the pod so clicks in the look carry it as ctaId */
  chipId: string;
  /** Occasion selected: a chip, never cleared (an outfit always shows a look) */
  onOccasion: (chipId: string, shown: Array<Item>) => void;
  onSwap: (slotId: string, shown: Item) => void;
  onAddLook: (look: AgenticLook, items: Array<Item>) => void;
}

/** The piece shown in each slot, after the shopper's swaps */
export function lookItems(
  look: AgenticLook,
  tiles: Array<Item>,
  swaps: Record<string, number>,
): Array<Item> {
  return look.slots.map((slot) => {
    const id = slot.itemIds[(swaps[slot.id] ?? 0) % slot.itemIds.length];

    // the first tile carrying the id: a look shows one variation per slot
    return tiles.find((tile) => tile.id === id)!;
  });
}

/**
 * A look per occasion: occasion chips, one card per slot with a swap control and an "In your
 * closet" marker, and "add the look". The seed item isn't a slot: it is the page's own product.
 */
export default function AgenticOutfit(props: AgenticOutfitProps) {
  const { agentic, tiles, chipId, onOccasion, onSwap, onAddLook } = props;
  const [swaps, setSwaps] = useState<Record<string, number>>({});
  const look = agentic.looks.find((candidate) => candidate.chipId === chipId)!;
  const items = lookItems(look, tiles, swaps);
  const owned = new Set(agentic.ownedItemIds);
  const toBuy = items.filter((item) => !owned.has(item.id));

  return (
    <div className='cio-agentic-outfit'>
      <AgenticChips
        chips={agentic.chips}
        activeChipId={chipId}
        onChipClick={(id) => {
          if (id === chipId) return;
          const next = agentic.looks.find((candidate) => candidate.chipId === id)!;
          onOccasion(id, lookItems(next, tiles, swaps));
        }}
      />
      <ol className='cio-agentic-look' data-cnstrc-cta-id={chipId}>
        {look.slots.map((slot, index) => {
          const item = items[index];

          return (
            // the card sets data-cnstrc-item-id itself; repeating it here would double positions
            <li key={slot.id} className='cio-agentic-slot'>
              <span className='cio-agentic-slot-label'>{slot.label}</span>
              {owned.has(item.id) && <span className='cio-agentic-owned'>In your closet</span>}
              <ProductCard product={item} />
              {slot.itemIds.length > 1 && (
                <button
                  type='button'
                  className='cio-agentic-swap'
                  aria-label={`Swap ${slot.label} (${slot.itemIds.length})`}
                  onClick={() => {
                    const nextSwaps = { ...swaps, [slot.id]: (swaps[slot.id] ?? 0) + 1 };
                    setSwaps(nextSwaps);
                    onSwap(slot.id, lookItems(look, tiles, nextSwaps)[index]);
                  }}>
                  Swap ({slot.itemIds.length})
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {toBuy.length > 0 && (
        <button
          type='button'
          className='cio-agentic-add-look'
          onClick={() => onAddLook(look, toBuy)}>
          Add the {toBuy.length} pieces
        </button>
      )}
    </div>
  );
}
