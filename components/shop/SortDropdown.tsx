"use client";

import { ArrowUpDown, Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import styles from "@/components/shop/sort-dropdown.module.css";

export type SortOption<T extends string> = { value: T; label: string };

/** Themed listbox-style dropdown for the catalogue sort order. */
export function SortDropdown<T extends string>({
  label = "Sắp xếp",
  onChange,
  options,
  value,
}: {
  label?: string;
  onChange: (value: T) => void;
  options: readonly SortOption<T>[];
  value: T;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const listId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, open]);

  const openList = (index = selectedIndex) => {
    setActiveIndex(index);
    setOpen(true);
  };

  const closeList = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    closeList();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: activeIndex >= last ? 0 : activeIndex + 1,
      ArrowUp: activeIndex <= 0 ? last : activeIndex - 1,
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActiveIndex(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeList();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className={styles.root} data-open={open ? "true" : undefined} ref={rootRef}>
      <button
        aria-controls={listId}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={styles.trigger}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onTriggerKeyDown}
        ref={triggerRef}
        type="button"
      >
        <ArrowUpDown aria-hidden="true" className={styles.leadIcon} size={15} />
        <span className={styles.label}>{label}:</span>
        <span className={styles.value} key={selected?.value}>{selected?.label}</span>
        <ChevronDown aria-hidden="true" className={styles.chevron} size={16} />
      </button>

      <ul
        aria-label={label}
        className={styles.panel}
        id={listId}
        onKeyDown={onListKeyDown}
        role="listbox"
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          return (
            <li
              aria-selected={isSelected}
              className={styles.option}
              data-active={index === activeIndex ? "true" : undefined}
              key={option.value}
              onClick={() => choose(index)}
              onMouseEnter={() => setActiveIndex(index)}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              role="option"
              style={{ "--i": index } as CSSProperties}
              tabIndex={open && index === activeIndex ? 0 : -1}
            >
              <span>{option.label}</span>
              <Check aria-hidden="true" className={styles.check} size={15} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
