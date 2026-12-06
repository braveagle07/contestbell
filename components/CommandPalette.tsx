"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { ALL_PLATFORMS } from "@/lib/platforms";
import PlatformLogo from "./PlatformLogo";
import { Search, X } from "lucide-react";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPlatforms: string[];
  onSelectPlatform: (platforms: string[]) => void;
  platforms?: string[];
}

const COMMANDS = [
  { id: "all", label: "Show all platforms", action: "all" },
  { id: "live", label: "Jump to Live Now", action: "section:live" },
  { id: "today", label: "Jump to Today", action: "section:today" },
  { id: "week", label: "Jump to This Week", action: "section:this-week" },
];

export default function CommandPalette({
  isOpen,
  onClose,
  selectedPlatforms,
  onSelectPlatform,
  platforms = ALL_PLATFORMS,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [isOpen]);

  const closeAndReset = useCallback(() => {
    setQuery("");
    setCursor(0);
    onClose();
  }, [onClose]);

  const allItems = [
    ...COMMANDS.map((c) => ({ type: "command" as const, ...c })),
    ...platforms.map((p) => ({ type: "platform" as const, id: p, label: p, action: `platform:${p}` })),
  ];

  const filtered = query
    ? allItems.filter((i) => i.label.toLowerCase().includes(query.toLowerCase()))
    : allItems;

  const handleSelect = useCallback(
    (action: string) => {
      if (action === "all") {
        onSelectPlatform([]);
      } else if (action.startsWith("platform:")) {
        const p = action.slice(9);
        const next = selectedPlatforms.includes(p)
          ? selectedPlatforms.filter((x) => x !== p)
          : [...selectedPlatforms, p];
        onSelectPlatform(next.length >= platforms.length ? [] : next);
      } else if (action.startsWith("section:")) {
        const id = action.slice(8);
        const el = document.getElementById(`section-${id}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      closeAndReset();
    },
    [closeAndReset, onSelectPlatform, selectedPlatforms, platforms.length]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        closeAndReset();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((c) => Math.min(c + 1, filtered.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((c) => Math.max(c - 1, 0));
      }
      if (e.key === "Enter" && filtered[cursor]) {
        handleSelect(filtered[cursor].action);
      }
    },
    [cursor, filtered, handleSelect, closeAndReset]
  );

  if (!isOpen) return null;

  return (
    <div
      className="cmd-backdrop"
      onClick={closeAndReset}
      role="dialog"
      aria-label="Command palette"
      aria-modal="true"
    >
      <div
        className="cmd-panel"
        onClick={(e) => e.stopPropagation()}
        role="listbox"
        aria-activedescendant={filtered[cursor] ? `cmd-${filtered[cursor].id}` : undefined}
      >
        <div className="cmd-input-wrap">
          <Search size={16} color="var(--text-muted)" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            placeholder="Search platforms or commands…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={handleKeyDown}
            aria-label="Search command palette"
          />
          <button
            className="btn-icon"
            onClick={closeAndReset}
            aria-label="Close command palette"
            style={{ border: "none", padding: "4px" }}
          >
            <X size={14} />
          </button>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 && <p className="cmd-section-title">No results</p>}

          {!query && <p className="cmd-section-title">Commands</p>}
          {(query
            ? filtered.filter((i) => i.type === "command")
            : COMMANDS.map((c) => ({ type: "command" as const, ...c }))
          ).map((item, idx) => {
            const globalIdx = filtered.indexOf(item as (typeof filtered)[0]);
            return (
              <div
                key={item.id}
                id={`cmd-${item.id}`}
                role="option"
                aria-selected={globalIdx === cursor}
                className={`cmd-item ${globalIdx === cursor ? "selected" : ""}`}
                onClick={() => handleSelect(item.action)}
                tabIndex={-1}
              >
                <span>{item.label}</span>
                {idx === 0 && !query && <span className="cmd-shortcut">Enter</span>}
              </div>
            );
          })}

          {!query && <p className="cmd-section-title">Platforms</p>}
          {(query
            ? filtered.filter((i) => i.type === "platform")
            : platforms.map((p) => ({
                type: "platform" as const,
                id: p,
                label: p,
                action: `platform:${p}`,
              }))
          ).map((item) => {
            const globalIdx = filtered.indexOf(item as (typeof filtered)[0]);
            const isActive = selectedPlatforms.includes(item.label);
            return (
              <div
                key={item.id}
                id={`cmd-${item.id}`}
                role="option"
                aria-selected={globalIdx === cursor}
                className={`cmd-item ${globalIdx === cursor ? "selected" : ""}`}
                onClick={() => handleSelect(item.action)}
                tabIndex={-1}
              >
                <PlatformLogo platform={item.label} size={28} />
                <span>{item.label}</span>
                {isActive && (
                  <span className="cmd-shortcut" style={{ color: "var(--amber)" }}>
                    ✓ active
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4 px-4 py-2.5 border-hairline-t">
          <span className="mono-sm text-[var(--text-muted)]">
            <kbd className="bg-[var(--bg-overlay)] px-1.5 py-0.5 rounded text-[10px] border border-[var(--border)] mr-1">
              ↑↓
            </kbd>
            navigate
          </span>
          <span className="mono-sm text-[var(--text-muted)]">
            <kbd className="bg-[var(--bg-overlay)] px-1.5 py-0.5 rounded text-[10px] border border-[var(--border)] mr-1">
              ↵
            </kbd>
            select
          </span>
          <span className="mono-sm text-[var(--text-muted)]">
            <kbd className="bg-[var(--bg-overlay)] px-1.5 py-0.5 rounded text-[10px] border border-[var(--border)] mr-1">
              Esc
            </kbd>
            close
          </span>
        </div>
      </div>
    </div>
  );
}
