"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import { CheckIcon, ChevronDownIcon } from "@/components/icons";

export type SelectOption = {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
};

type MenuPosition = {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

export function Select({
  value,
  onChange,
  options,
  id,
  title,
  ariaLabel,
  placeholder = "Select an option",
  disabled = false,
  size = "md",
  className = "",
  menuClassName = "",
}: {
  value: string | number;
  onChange: (value: string) => void;
  options: SelectOption[];
  id?: string;
  title?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuPosition, setMenuPosition] =
    useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef("");
  const typeaheadTimerRef = useRef<number | null>(null);
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;
  const stringValue = String(value);
  const selectedOption =
    options.find((option) => option.value === stringValue) ?? null;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;

    if (!trigger) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const minWidth = size === "sm" ? 172 : 196;
    const width = Math.min(
      Math.max(rect.width, minWidth),
      viewportWidth - 24
    );
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, viewportWidth - width - 12)
    );
    const desiredHeight = Math.min(
      Math.max(options.length * 40 + 12, 52),
      300
    );
    const gap = 6;
    const spaceBelow = viewportHeight - rect.bottom - gap - 10;
    const spaceAbove = rect.top - gap - 10;
    const placeBelow =
      spaceBelow >= Math.min(desiredHeight, 190) ||
      spaceBelow >= spaceAbove;
    const space = placeBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(88, Math.min(desiredHeight, space));

    if (placeBelow) {
      setMenuPosition({
        left,
        width,
        top: rect.bottom + gap,
        maxHeight,
      });
    } else {
      setMenuPosition({
        left,
        width,
        bottom: viewportHeight - rect.top + gap,
        maxHeight,
      });
    }
  }, [options.length, size]);

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setActiveIndex(-1);
    setMenuPosition(null);
    typeaheadRef.current = "";

    if (typeaheadTimerRef.current !== null) {
      window.clearTimeout(typeaheadTimerRef.current);
      typeaheadTimerRef.current = null;
    }

    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) {
      return;
    }

    const currentIndex = options.findIndex(
      (option) => option.value === stringValue && !option.disabled
    );
    const firstEnabled = options.findIndex(
      (option) => !option.disabled
    );
    const nextActive = currentIndex >= 0 ? currentIndex : firstEnabled;

    updatePosition();
    setActiveIndex(nextActive);
    setOpen(true);
  }, [disabled, options, stringValue, updatePosition]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) {
        return;
      }

      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }

      closeMenu(false);
    };

    const handleScroll = (event: Event) => {
      const target = event.target;

      if (
        target instanceof Node &&
        menuRef.current?.contains(target)
      ) {
        return;
      }

      updatePosition();
    };

    const handleResize = () => updatePosition();

    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown,
        true
      );
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, closeMenu, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) {
      return;
    }

    const node = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`
    );

    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  useEffect(
    () => () => {
      if (typeaheadTimerRef.current !== null) {
        window.clearTimeout(typeaheadTimerRef.current);
      }
    },
    []
  );

  function choose(option: SelectOption) {
    if (option.disabled) {
      return;
    }

    onChange(option.value);
    closeMenu(true);
  }

  function moveActive(direction: 1 | -1) {
    const enabledIndexes = options
      .map((option, index) => (option.disabled ? -1 : index))
      .filter((index) => index >= 0);

    if (enabledIndexes.length === 0) {
      return;
    }

    const currentPosition = enabledIndexes.indexOf(activeIndex);
    const nextPosition =
      currentPosition < 0
        ? direction > 0
          ? 0
          : enabledIndexes.length - 1
        : (currentPosition + direction + enabledIndexes.length) %
          enabledIndexes.length;

    setActiveIndex(enabledIndexes[nextPosition]);
  }

  function findTypeaheadMatch(
    query: string,
    startIndex: number
  ): number {
    if (!query) {
      return -1;
    }

    const normalized = query.toLowerCase();
    const total = options.length;

    for (let offset = 0; offset < total; offset += 1) {
      const index = (startIndex + offset) % total;
      const option = options[index];

      if (
        option &&
        !option.disabled &&
        option.label.toLowerCase().startsWith(normalized)
      ) {
        return index;
      }
    }

    return -1;
  }

  function handleTriggerKeyDown(
    event: KeyboardEvent<HTMLButtonElement>
  ) {
    if (disabled) {
      return;
    }

    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        break;
      case "Home": {
        event.preventDefault();
        const first = options.findIndex((option) => !option.disabled);
        if (first >= 0) {
          setActiveIndex(first);
        }
        break;
      }
      case "End": {
        event.preventDefault();
        for (let index = options.length - 1; index >= 0; index -= 1) {
          if (!options[index].disabled) {
            setActiveIndex(index);
            break;
          }
        }
        break;
      }
      case "Enter":
      case " ": {
        event.preventDefault();
        const option = options[activeIndex];

        if (option) {
          choose(option);
        }
        break;
      }
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      case "Tab":
        closeMenu(false);
        break;
      default: {
        if (
          event.key.length === 1 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          typeaheadRef.current += event.key;

          if (typeaheadTimerRef.current !== null) {
            window.clearTimeout(typeaheadTimerRef.current);
          }

          typeaheadTimerRef.current = window.setTimeout(() => {
            typeaheadRef.current = "";
          }, 600);

          const startIndex = activeIndex >= 0 ? activeIndex : 0;
          const match = findTypeaheadMatch(
            typeaheadRef.current,
            startIndex
          );

          if (match >= 0) {
            setActiveIndex(match);
          }
        }
        break;
      }
    }
  }

  const portal =
    open && menuPosition && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            tabIndex={-1}
            style={{
              left: menuPosition.left,
              width: menuPosition.width,
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              maxHeight: menuPosition.maxHeight,
            }}
            className={`select-menu ${menuClassName}`}
          >
            {options.length === 0 ? (
              <p className="px-3 py-2.5 text-xs text-muted-foreground">
                No options available
              </p>
            ) : (
              options.map((option, index) => {
                const selected = option.value === stringValue;
                const active = index === activeIndex;

                return (
                  <button
                    key={option.value}
                    id={`${listboxId}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-disabled={option.disabled || undefined}
                    disabled={option.disabled}
                    data-option-index={index}
                    data-active={active ? "true" : "false"}
                    data-selected={selected ? "true" : "false"}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => {
                      if (!option.disabled) {
                        setActiveIndex(index);
                      }
                    }}
                    onClick={() => choose(option)}
                    className="select-option"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        {option.label}
                      </span>
                      {option.hint ? (
                        <span className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground">
                          {option.hint}
                        </span>
                      ) : null}
                    </span>
                    {selected ? (
                      <CheckIcon className="h-4 w-4 shrink-0 text-accent" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-label={ariaLabel}
        disabled={disabled}
        title={title ?? selectedOption?.label}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`select-trigger ${
          size === "sm" ? "select-trigger-sm" : ""
        }`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selectedOption ? "" : "text-muted-foreground"
          }`}
        >
          {selectedOption?.label ?? placeholder}
        </span>
        <ChevronDownIcon className="select-chevron h-4 w-4" />
      </button>
      {portal}
    </div>
  );
}
