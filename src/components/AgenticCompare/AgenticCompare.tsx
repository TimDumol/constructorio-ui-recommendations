import React from 'react';
import {
  CIO_EVENTS,
  ComponentOverrideProps,
  IncludeComponentOverrides,
  IncludeRenderProps,
  RenderPropsWrapper,
  dispatchCioEvent,
} from '@constructor-io/constructorio-ui-components';
import { AgenticCompare as AgenticCompareBlock, AgenticCompareNote, Item } from '../../types';

const ROLE_LABELS: Record<string, string> = {
  pick: 'Our pick',
  step_up: 'Step up',
  cheaper: 'Save',
};

interface Props {
  agentic: AgenticCompareBlock;
  /** The tiles shown, in the block's order or the selected criterion's */
  items: Array<Item>;
  activeCriterionId: string | null;
  /** Selecting the active criterion again returns to the block's order */
  onCriterionClick: (criterionId: string) => void;
}

export type AgenticCompareOverrides = ComponentOverrideProps<Props>;

export interface AgenticCompareProps
  extends Props,
    IncludeComponentOverrides<AgenticCompareOverrides>,
    IncludeRenderProps<Props> {}

/** The selected criterion's notes first, then the rest, each in content order */
function orderedNotes(notes: Array<AgenticCompareNote>, criterionId: string | null) {
  if (!criterionId) return notes;

  return [
    ...notes.filter(({ criterion }) => criterion === criterionId),
    ...notes.filter(({ criterion }) => criterion !== criterionId),
  ];
}

/**
 * u3: a comparison layout for `agentic.type` `compare`, not a carousel. One column per tile; each
 * column carries the role, then the item's notes, led by the selected criterion's.
 */
export default function AgenticCompare(props: AgenticCompareProps) {
  const { agentic, items, activeCriterionId, onCriterionClick, componentOverrides, children } =
    props;
  const roles = Object.fromEntries(agentic.items.map(({ itemId, role }) => [itemId, role]));

  return (
    <RenderPropsWrapper props={props} override={children || componentOverrides?.reactNode}>
      <div className='cio-agentic-compare'>
        <div className='cio-agentic-chips cio-agentic-criteria' role='group'>
          {agentic.criteria.map((criterion) => (
            <button
              key={criterion.id}
              type='button'
              className='cio-agentic-chip'
              aria-pressed={criterion.id === activeCriterionId}
              onClick={() => onCriterionClick(criterion.id)}>
              {criterion.label}
            </button>
          ))}
        </div>
        <ol className='cio-agentic-compare-items'>
          {items.map((item, index) => {
            const role = roles[item.id];

            return (
              <li
                // eslint-disable-next-line react/no-array-index-key
                key={`${item.id}-${item.variationId ?? ''}-${index}`}
                className='cio-agentic-compare-item'
                data-cnstrc-item-id={item.id}
                data-cnstrc-item-variation-id={item.variationId}
                data-cnstrc-item-name={item.name}
                data-cnstrc-agentic-role={role}>
                {role && (
                  <span className='cio-agentic-compare-role'>{ROLE_LABELS[role] ?? role}</span>
                )}
                <button
                  type='button'
                  className='cio-agentic-compare-name'
                  onClick={(e) =>
                    dispatchCioEvent(
                      CIO_EVENTS.productCard.click,
                      { product: item },
                      e.currentTarget,
                    )
                  }>
                  {item.name}
                </button>
                {item.price !== undefined && (
                  <span className='cio-agentic-compare-price'>{item.price}</span>
                )}
                <ul className='cio-agentic-compare-notes'>
                  {orderedNotes(agentic.notes[item.id] ?? [], activeCriterionId).map((note) => (
                    <li key={`${note.kind}${note.text}`} data-kind={note.kind}>
                      {`${note.kind === '-' ? '−' : note.kind} ${note.text}`}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
    </RenderPropsWrapper>
  );
}
