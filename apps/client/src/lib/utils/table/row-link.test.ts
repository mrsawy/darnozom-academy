import { describe, expect, it, vi } from 'vitest';
import { openRowEdit, rowActionProps } from './row-link';

const click = (target: Element, currentTarget: Element) => ({ target, currentTarget }) as never;

describe('rowActionProps', () => {
  it('runs the action with the row when a plain cell is clicked', () => {
    const action = vi.fn();
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    row.append(cell);
    rowActionProps(action).onClick(click(cell, row));
    expect(action).toHaveBeenCalledWith(row);
  });

  it('ignores clicks that start on a link or button inside the row', () => {
    const action = vi.fn();
    const row = document.createElement('tr');
    const link = document.createElement('a');
    const icon = document.createElement('span');
    link.append(icon);
    row.append(link);
    rowActionProps(action).onClick(click(icon, row));
    expect(action).not.toHaveBeenCalled();
  });

  it('opens the row on Enter and Space only when the row itself is focused', () => {
    const action = vi.fn();
    const row = document.createElement('tr');
    const props = rowActionProps(action);
    const key = (k: string, target: Element) =>
      ({ key: k, target, currentTarget: row, preventDefault: vi.fn() }) as never;
    props.onKeyDown(key('Enter', row));
    props.onKeyDown(key(' ', row));
    props.onKeyDown(key('Tab', row));
    props.onKeyDown(key('Enter', document.createElement('input')));
    expect(action).toHaveBeenCalledTimes(2);
  });
});

describe('openRowEdit', () => {
  it('activates the row edit trigger', () => {
    const row = document.createElement('tr');
    const button = document.createElement('button');
    button.setAttribute('data-row-edit', '');
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    row.append(button);
    openRowEdit(row);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
