"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import {
  phoneCountryOptions,
  type PhoneCountryOption,
} from "@/lib/phone";

interface PhoneCountrySelectorProps {
  value: PhoneCountryOption;
  onChange: (country: PhoneCountryOption) => void;
  disabled?: boolean;
}

export function PhoneCountrySelector({
  value,
  onChange,
  disabled = false,
}: PhoneCountrySelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchId = useId();
  const listId = useId();

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery("");
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        setQuery("");
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const matchingCountries = phoneCountryOptions.filter((country) =>
    `${country.name} ${country.country} ${country.callingCode}`
      .toLowerCase()
      .includes(normalizedQuery),
  );

  return (
    <div ref={rootRef} className="relative flex shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-label={`Country calling code, ${value.name} ${value.callingCode}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen((open) => !open)}
        className="flex h-full items-center gap-1.5 rounded-l-xl border-r border-slate-200 bg-slate-50/60 px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span aria-hidden="true">{value.flag}</span>
        <span>{value.callingCode}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 p-2">
            <label htmlFor={searchId} className="sr-only">
              Search countries and calling codes
            </label>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3">
              <Search size={15} aria-hidden="true" className="shrink-0 text-slate-400" />
              <input
                id={searchId}
                type="search"
                autoComplete="off"
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search country or code"
                className="min-w-0 flex-1 py-2.5 text-sm outline-none placeholder:text-slate-400"
              />
            </div>
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label="Country calling codes"
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {matchingCountries.map((country) => (
              <button
                key={country.country}
                type="button"
                role="option"
                aria-selected={country.country === value.country}
                onClick={() => {
                  onChange(country);
                  setIsOpen(false);
                  setQuery("");
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  country.country === value.country
                    ? "bg-teal-50 font-semibold text-teal-800"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span aria-hidden="true" className="text-base">{country.flag}</span>
                <span className="min-w-0 flex-1 truncate">{country.name}</span>
                <span className="font-mono text-xs text-slate-500">{country.callingCode}</span>
              </button>
            ))}
            {matchingCountries.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-slate-500">
                No matching country or calling code.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
