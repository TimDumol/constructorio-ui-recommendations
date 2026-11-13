import React from 'react';
import {
  CIO_EVENTS,
  ComponentOverrideProps,
  dispatchCioEvent,
  IncludeComponentOverrides,
  IncludeRenderProps,
  RenderPropsWrapper,
} from '@constructor-io/constructorio-ui-components';
import { AgenticPlan as Plan, AgenticPlanLine, AgenticPlans } from '../../types';
import { addAllLines } from '../../utils/agentic';

interface Props {
  agentic: AgenticPlans;
  /** The plan shown; the server's `default_plan_id`, else the first */
  plan: Plan;
  onPlanClick: (planId: string) => void;
  onAddAll: (plan: Plan) => void;
}

export type AgenticPlanOverrides = ComponentOverrideProps<Props>;

export interface AgenticPlanProps
  extends Props,
    IncludeComponentOverrides<AgenticPlanOverrides>,
    IncludeRenderProps<Props> {}

const STATE_LABELS: Record<string, string> = { seed: 'This item', in_cart: 'In your cart' };

function lineName(line: AgenticPlanLine): string {
  // seed and in_cart lines carry no item data: the response has none for them
  return line.item?.name ?? line.itemId;
}

function groupBySlot(lines: Array<AgenticPlanLine>): Array<[string, Array<AgenticPlanLine>]> {
  const slots = new Map<string, Array<AgenticPlanLine>>();
  lines.forEach((line) => {
    const slot = line.slot ?? '';
    slots.set(slot, [...(slots.get(slot) ?? []), line]);
  });

  return Array.from(slots.entries());
}

/**
 * A plan type's module: the plans as selectable cards, the shown plan's lines grouped by slot
 * (routine) with quantity, step, badges and in-cart state, the steps, the constraints as notes,
 * and one "add all" button.
 */
export default function AgenticPlan(props: AgenticPlanProps) {
  const { agentic, plan, onPlanClick, onAddAll, componentOverrides, children } = props;
  const toAdd = addAllLines(plan);
  const shown = new Set(plan.lines.map(({ itemId }) => itemId));
  const notes = agentic.constraints.filter(({ itemIds }) => itemIds.some((id) => shown.has(id)));

  return (
    <RenderPropsWrapper props={props} override={children || componentOverrides?.reactNode}>
      <div className={`cio-agentic-plan cio-agentic-${agentic.type}`}>
        {agentic.plans.length > 1 && (
          <div className='cio-agentic-chips' role='group'>
            {agentic.plans.map(({ id, label }) => (
              <button
                key={id}
                type='button'
                className='cio-agentic-chip'
                aria-pressed={id === plan.id}
                onClick={() => onPlanClick(id)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className='cio-agentic-plan-card' data-cnstrc-cta-id={plan.id}>
          {plan.title && <h4 className='cio-agentic-plan-title'>{plan.title}</h4>}
          {plan.text && <p className='cio-agentic-plan-text'>{plan.text}</p>}
          {groupBySlot(plan.lines).map(([slot, lines]) => (
            <div key={slot} className='cio-agentic-plan-slot'>
              {slot && <div className='cio-agentic-plan-slot-name'>{slot}</div>}
              <ul>
                {lines.map((line) => (
                  <li
                    key={`${line.itemId}:${line.slot ?? ''}:${line.step ?? ''}`}
                    className='cio-agentic-plan-line'
                    data-cnstrc-item-id={line.item ? line.itemId : undefined}
                    data-state={line.state}>
                    {line.step !== undefined && <span className='cio-step'>Step {line.step}</span>}
                    {line.item ? (
                      <button
                        type='button'
                        className='cio-name'
                        onClick={(e) =>
                          dispatchCioEvent(
                            CIO_EVENTS.productCard.click,
                            { product: line.item } as any,
                            e.currentTarget,
                          )
                        }>
                        {lineName(line)}
                      </button>
                    ) : (
                      <span className='cio-name'>{lineName(line)}</span>
                    )}
                    <span className='cio-qty'>×{line.qty}</span>
                    {line.state && (
                      <span className='cio-state'>{STATE_LABELS[line.state] ?? line.state}</span>
                    )}
                    {(line.note ?? agentic.itemNotes[line.itemId]) && (
                      <span className='cio-note'>
                        {line.note ?? agentic.itemNotes[line.itemId]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {plan.steps.length > 0 && (
            <ol className='cio-agentic-plan-steps'>
              {plan.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {notes.map((note) => (
            <p key={note.id ?? note.text} className={`cio-agentic-constraint cio-${note.type}`}>
              {note.text}
            </p>
          ))}
          <button
            type='button'
            className='cio-agentic-add-all'
            data-cnstrc-cta-id={plan.addAllId}
            disabled={!toAdd.length}
            onClick={() => onAddAll(plan)}>
            Add {toAdd.length} items
          </button>
        </div>
      </div>
    </RenderPropsWrapper>
  );
}
