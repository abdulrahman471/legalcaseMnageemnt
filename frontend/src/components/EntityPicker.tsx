import { Check, ChevronsUpDown, Loader2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Input } from './ui/form-controls';
import { Popover, PopoverContent, PopoverTrigger } from './ui/overlays';

export interface PickerOption {
  id: string;
  label: string;
  sub?: string | null;
}

/** A feature-supplied hook that searches the real API (debounced input is passed in). */
export type OptionsHook = (search: string, enabled: boolean) => { data?: PickerOption[]; isFetching: boolean; isError?: boolean };

/**
 * Searchable single-select backed by an API search hook (combobox pattern: type to filter,
 * arrow keys to move, Enter to choose, Escape to close). Never shows hardcoded options.
 */
export function EntityPicker({
  id,
  value,
  selectedLabel,
  onChange,
  useOptions,
  placeholder = 'Select…',
  disabled,
  clearable = true,
  invalid,
}: {
  id: string;
  value: string | null | undefined;
  selectedLabel?: string | null;
  onChange: (option: PickerOption | null) => void;
  useOptions: OptionsHook;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const q = useOptions(search, open);
  const options = q.data ?? [];
  // Reset the highlighted option whenever a new search runs (state adjusted during render, not in an effect).
  const [activeFor, setActiveFor] = useState(search);
  if (activeFor !== search) {
    setActiveFor(search);
    setActive(0);
  }

  const choose = (o: PickerOption) => {
    onChange(o);
    setOpen(false);
    setText('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative">
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-invalid={invalid || undefined}
            disabled={disabled}
            className={cn(
              'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-sm shadow-xs outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive',
              clearable && value ? 'pr-14' : '',
            )}
          >
            <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? (selectedLabel ?? 'Selected') : placeholder}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        {clearable && value && !disabled ? (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => onChange(null)}
            className="absolute top-1/2 right-8 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0" onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}>
        <div className="border-b p-2">
          <Input
            ref={inputRef}
            value={text}
            placeholder="Type to search…"
            aria-label="Search options"
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${options[active].id}` : undefined}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, options.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const o = options[active];
                if (o) choose(o);
              }
            }}
          />
        </div>
        <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {q.isFetching && options.length === 0 ? (
            <li className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Searching…
            </li>
          ) : q.isError ? (
            <li className="px-2 py-3 text-sm text-destructive">Could not load options.</li>
          ) : options.length === 0 ? (
            <li className="px-2 py-3 text-sm text-muted-foreground">No matches.</li>
          ) : (
            options.map((o, i) => (
              <li
                key={o.id}
                id={`${listId}-${o.id}`}
                role="option"
                aria-selected={o.id === value}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                className={cn('flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm', i === active && 'bg-muted')}
              >
                <Check className={cn('mt-0.5 size-4 shrink-0', o.id === value ? 'opacity-100' : 'opacity-0')} aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate">{o.label}</span>
                  {o.sub ? <span className="block truncate text-xs text-muted-foreground">{o.sub}</span> : null}
                </span>
              </li>
            ))
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
