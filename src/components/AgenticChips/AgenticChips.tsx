import React from 'react';
import {
  ComponentOverrideProps,
  IncludeComponentOverrides,
  IncludeRenderProps,
  RenderPropsWrapper,
} from '@constructor-io/constructorio-ui-components';
import { AgenticChip } from '../../types';

interface Props {
  chips: Array<AgenticChip>;
  activeChipId: string | null;
  /** Selecting the active chip again clears the filter */
  onChipClick: (chipId: string) => void;
}

export type AgenticChipsOverrides = ComponentOverrideProps<Props>;

export interface AgenticChipsProps
  extends Props,
    IncludeComponentOverrides<AgenticChipsOverrides>,
    IncludeRenderProps<Props> {}

export default function AgenticChips(props: AgenticChipsProps) {
  const { chips, activeChipId, onChipClick, componentOverrides, children } = props;

  return (
    <RenderPropsWrapper props={props} override={children || componentOverrides?.reactNode}>
      <div className='cio-agentic-chips' role='group'>
        {chips.map((chip) => (
          <button
            key={chip.id}
            type='button'
            className='cio-agentic-chip'
            aria-pressed={chip.id === activeChipId}
            onClick={() => onChipClick(chip.id)}>
            {chip.label}
          </button>
        ))}
      </div>
    </RenderPropsWrapper>
  );
}
