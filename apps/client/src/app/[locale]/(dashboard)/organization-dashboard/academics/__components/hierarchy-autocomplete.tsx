'use client';

import { useEffect, useState } from 'react';
import { defaultFilter } from 'cmdk';
import { Input } from '@/components/atoms/input';

export interface HierarchySuggestion {
  key: string;
  name: string;
  detail?: string;
  id?: string;
}

export function HierarchyAutocomplete({
  id,
  value,
  options,
  onChange,
  onSelect,
  placeholder,
  hint,
}: {
  id: string;
  value: string;
  options: HierarchySuggestion[];
  onChange: (value: string) => void;
  onSelect: (option: HierarchySuggestion) => void;
  placeholder: string;
  hint: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = `${id}-suggestions`;
  const ranked = open
    ? options
        .map((option) => ({
          option,
          score: defaultFilter(option.name, value, option.detail ? [option.detail] : []),
        }))
        .toSorted((a, b) => b.score - a.score)
        .map(({ option }) => option)
    : [];
  const expanded = ranked.length > 0;
  const activeId = expanded && ranked[active] ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId)
      document.querySelector(`[id="${activeId}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  const choose = (option: HierarchySuggestion) => {
    onSelect(option);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={activeId}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        maxLength={120}
        pattern=".*\S.*"
        required
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            setActive(-1);
          } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActive((current) =>
              event.key === 'ArrowDown'
                ? (current + 1) % options.length
                : current <= 0
                  ? options.length - 1
                  : current - 1
            );
          } else if (event.key === 'Enter' && ranked[active]) {
            event.preventDefault();
            choose(ranked[active]);
          }
        }}
      />
      {expanded ? (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className="bg-popover text-popover-foreground absolute inset-x-0 top-10 z-20 max-h-52 overflow-y-auto rounded-md border p-1 shadow-md">
          {ranked.map((option, index) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- keyboard selection is handled on the combobox input (arrow keys + Enter)
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className="hover:bg-accent aria-selected:bg-accent flex cursor-pointer flex-col rounded-sm px-2 py-1.5 text-sm"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}>
              <span>{option.name}</span>
              {option.detail ? (
                <span className="text-muted-foreground text-xs">{option.detail}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p id={`${id}-hint`} className="text-muted-foreground mt-1 text-xs">
        {hint}
      </p>
    </div>
  );
}
