"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Globe, ChevronDown } from "lucide-react";
import { detectTimezone, getZoneAbbr, normalizeTimezone } from "@/lib/utils";

interface TzPickerProps {
  value: string; // IANA timezone string
  onChange: (tz: string) => void;
}

const PINNED = [
  { label: "Auto (your device)", value: "__auto__" },
  { label: "IST — India", value: "Asia/Kolkata" },
  { label: "UTC", value: "UTC" },
  { label: "EST — New York", value: "America/New_York" },
  { label: "PST — Los Angeles", value: "America/Los_Angeles" },
  { label: "CST — Chicago", value: "America/Chicago" },
  { label: "GMT — London", value: "Europe/London" },
  { label: "CET — Paris", value: "Europe/Paris" },
  { label: "JST — Tokyo", value: "Asia/Tokyo" },
  { label: "AEST — Sydney", value: "Australia/Sydney" },
  { label: "SGT — Singapore", value: "Asia/Singapore" },
  { label: "BRT — São Paulo", value: "America/Sao_Paulo" },
];

const PINNED_VALUES = new Set(PINNED.slice(1).map((z) => z.value));

function getAllZones(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return (
      (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.(
        "timeZone"
      ) ?? []
    );
  } catch {
    return [];
  }
}

export default function TzPicker({ value, onChange }: TzPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const detectedTz = detectTimezone();
  const normalizedValue = normalizeTimezone(value);

  const allZones = useMemo(() => (open ? getAllZones() : []), [open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Focus search input when opened
  useEffect(() => {
    if (open) {
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [open]);

  const handleToggle = useCallback(() => {
    setOpen((prev) => {
      if (!prev) setQuery("");
      return !prev;
    });
  }, []);

  const handleSelect = useCallback(
    (tz: string) => {
      if (tz === "__auto__") {
        onChange(detectedTz);
      } else {
        onChange(normalizeTimezone(tz));
      }
      setOpen(false);
      setQuery("");
    },
    [onChange, detectedTz]
  );

  // Label shown in button
  const effectiveValue = normalizedValue === detectedTz ? "__auto__" : normalizedValue;

  const shortAbbr =
    effectiveValue === "__auto__"
      ? getZoneAbbr(detectedTz)
      : getZoneAbbr(normalizedValue);

  const isAuto = effectiveValue === "__auto__";
  const buttonLabel = isAuto ? `Auto ${shortAbbr}` : shortAbbr;

  // Filtered zone list
  const q = query.toLowerCase().trim();
  const extraZones = q
    ? allZones.filter((z) => !PINNED_VALUES.has(z) && z.toLowerCase().includes(q))
    : [];

  const filteredPinned = q
    ? PINNED.filter(
        (p) => p.label.toLowerCase().includes(q) || p.value.toLowerCase().includes(q)
      )
    : PINNED;

  return (
    <div ref={pickerRef} style={{ position: "relative" }}>
      <button
        className="btn-ghost whitespace-nowrap !px-2 sm:!px-2.5"
        onClick={handleToggle}
        aria-label={`${buttonLabel} timezone. Click to change.`}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", gap: 4 }}
      >
        <Globe size={13} aria-hidden="true" />
        <span>
          {isAuto && <span className="hidden sm:inline">Auto </span>}
          {shortAbbr}
        </span>
        <ChevronDown
          size={11}
          aria-hidden="true"
          style={{
            transition: "transform 0.15s",
            transform: open ? "rotate(180deg)" : "none",
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select timezone"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            width: 260,
            maxHeight: 320,
            background: "var(--bg-raised)",
            border: "1px solid var(--border-hover)",
            borderRadius: "var(--radius-md)",
            boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
            zIndex: 200,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Search */}
          <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--border)" }}>
            <input
              ref={inputRef}
              type="text"
              placeholder="Search timezone…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search timezone"
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                outline: "none",
                fontFamily: "var(--font-mono)",
                fontSize: "0.8125rem",
                color: "var(--text-primary)",
                caretColor: "var(--amber)",
              }}
            />
          </div>

          {/* Options */}
          <div style={{ overflowY: "auto", flex: 1 }}>
            {filteredPinned.map((z) => {
              const isSelected =
                z.value === "__auto__"
                  ? normalizedValue === detectedTz
                  : normalizedValue === z.value;
              return (
                <TzOption
                  key={z.value}
                  label={z.label}
                  abbr={z.value === "__auto__" ? undefined : getZoneAbbr(z.value)}
                  selected={isSelected}
                  onClick={() => handleSelect(z.value)}
                />
              );
            })}
            {extraZones.slice(0, 30).map((z) => (
              <TzOption
                key={z}
                label={z}
                abbr={getZoneAbbr(z)}
                selected={normalizedValue === z}
                onClick={() => handleSelect(z)}
              />
            ))}
            {q && filteredPinned.length === 0 && extraZones.length === 0 && (
              <div style={{ padding: "10px 14px", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                No timezone found
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TzOption({
  label,
  abbr,
  selected,
  onClick,
}: {
  label: string;
  abbr?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="option"
      aria-selected={selected}
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        padding: "8px 14px",
        background: selected ? "var(--amber-glow)" : "transparent",
        border: "none",
        cursor: "pointer",
        fontFamily: "var(--font-ui)",
        fontSize: "0.8125rem",
        color: selected ? "var(--amber)" : "var(--text-secondary)",
        textAlign: "left",
        transition: "background 0.1s",
      }}
      onMouseOver={(e) => {
        if (!selected) (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-overlay)";
      }}
      onMouseOut={(e) => {
        if (!selected) (e.currentTarget as HTMLButtonElement).style.background = "transparent";
      }}
    >
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          maxWidth: 185,
        }}
      >
        {label}
      </span>
      {abbr && (
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.7rem",
            color: selected ? "var(--amber)" : "var(--text-muted)",
            flexShrink: 0,
            marginLeft: 8,
          }}
        >
          {abbr}
        </span>
      )}
    </button>
  );
}
