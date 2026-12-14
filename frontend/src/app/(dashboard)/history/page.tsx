"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Archive,
  LockKeyhole,
  Search,
  X,
} from "lucide-react";
import { intakeApi, type IntakeHistoryItem } from "@/features/intake/api/intake.api";
import { useAuthStore } from "@/store/useAuthStore";

const PAGE_SIZE = 25;

function formatDate(value: string | null) {
  if (!value) return "Activity date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Activity date unavailable"
    : date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

export default function ArchiveIntakesPage() {
  const token = useAuthStore((state) => state.token);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [recordType, setRecordType] = useState<"all" | "completed" | "cancelled">("all");
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<IntakeHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const invalidDateRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(search || dateFrom || dateTo || recordType !== "all");
  const archiveError = invalidDateRange
    ? "The start date must be on or before the end date."
    : error;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!token || invalidDateRange) return;

    let active = true;
    intakeApi.getHistory({
      search: debouncedSearch || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      record_type: recordType,
      limit: PAGE_SIZE,
      offset,
    })
      .then((response) => {
        if (!active) return;
        setItems(response.items);
        setTotal(response.total);
        setError("");
      })
      .catch(() => {
        if (!active) return;
        setError("The archive could not be loaded. Please try again.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, debouncedSearch, dateFrom, dateTo, recordType, offset, invalidDateRange]);

  const pageLabel = useMemo(
    () => `${total.toLocaleString()} archive ${total === 1 ? "record" : "records"}`,
    [total],
  );

  const clearFilters = () => {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setRecordType("all");
    setOffset(0);
    setIsLoading(true);
    setError("");
  };

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-teal-700">
            <Archive size={19} />
            <span className="text-xs font-bold uppercase tracking-[0.16em]">Lab records</span>
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900">Archive Intakes</h1>
          <p className="mt-1 text-sm text-slate-500">
            Find completed and cancelled intakes by patient, accession, phone, test, or referring doctor.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Archive</p>
          <p className="mt-1 text-sm font-bold text-slate-800">{pageLabel}</p>
        </div>
      </header>

      <div role="note" className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <LockKeyhole size={16} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
        <p><strong className="text-slate-800">Read-only archive.</strong> Completed and cancelled records can be viewed, but not edited. Released reports cannot be amended after completion.</p>
      </div>

      <section aria-label="Archive filters" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by record status">
          {([
            ["all", "All records"],
            ["completed", "Completed"],
            ["cancelled", "Cancelled"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setRecordType(value);
                setOffset(0);
                setIsLoading(true);
                setError("");
              }}
              aria-pressed={recordType === value}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                recordType === value
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_190px_190px_auto] lg:items-end">
          <label className="block text-xs font-semibold text-slate-600">
            Search records
            <span className="relative mt-1 block">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  if (event.target.value.trim()) setRecordType("all");
                  setOffset(0);
                  setIsLoading(!invalidDateRange);
                  setError("");
                }}
                placeholder="Patient, accession/barcode, phone, test, doctor..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
              />
            </span>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Activity from
            <span className="relative mt-1 block">
              <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => {
                  const nextDate = event.target.value;
                  setDateFrom(nextDate);
                  setOffset(0);
                  setIsLoading(Boolean(!nextDate || !dateTo || nextDate <= dateTo));
                  setError("");
                }}
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
              />
            </span>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Activity through
            <span className="relative mt-1 block">
              <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="date"
                value={dateTo}
                onChange={(event) => {
                  const nextDate = event.target.value;
                  setDateTo(nextDate);
                  setOffset(0);
                  setIsLoading(Boolean(!dateFrom || !nextDate || dateFrom <= nextDate));
                  setError("");
                }}
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/10"
              />
            </span>
          </label>
          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasFilters}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X size={14} />
            Clear filters
          </button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock3 size={13} />
          Date filters use report release time for completed work and cancellation time for cancelled work.
        </p>
      </section>

      <section aria-label="Archived intakes" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="hidden grid-cols-[minmax(220px,1.3fr)_minmax(160px,1fr)_minmax(150px,1fr)_minmax(155px,0.9fr)_140px] gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 lg:grid">
          <span>Patient / Accession</span>
          <span>Tests</span>
          <span>Referring doctor</span>
          <span>Activity</span>
          <span className="text-right">Status / report</span>
        </div>

        {archiveError && (
          <div role="alert" className="m-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {archiveError}
          </div>
        )}

        {isLoading ? (
          <div className="p-12 text-center text-sm font-medium text-slate-500">Loading archived intakes...</div>
        ) : archiveError ? null : items.length === 0 ? (
          <div className="p-12 text-center">
            <Archive className="mx-auto text-slate-300" size={28} />
            <h2 className="mt-3 text-sm font-bold text-slate-800">No archived intakes found</h2>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters ? "Try a different search, status, or date range." : "Completed and cancelled intakes will appear here."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map(({ intake, released_at, report_version_number }) => (
              <article
                key={intake.id}
                className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(220px,1.3fr)_minmax(160px,1fr)_minmax(150px,1fr)_minmax(155px,0.9fr)_140px] lg:items-center lg:gap-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{intake.patient_name}</p>
                  <p className="mt-1 text-xs text-slate-500">{intake.patient_phone}</p>
                  <p className="mt-1 inline-flex rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    {intake.accession_number}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Tests</p>
                  <p className="text-xs font-medium text-slate-700">{intake.tests.join(", ") || "No tests recorded"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Referring doctor</p>
                  <p className="text-xs text-slate-700">{intake.referring_doctor || "Self"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Activity</p>
                  <p className="text-xs font-medium text-slate-700">
                    {intake.status === "cancelled"
                      ? formatDate(intake.cancelled_at || null)
                      : formatDate(released_at)}
                  </p>
                  <p className={`mt-1 text-[10px] font-semibold capitalize ${intake.status === "cancelled" ? "text-rose-700" : "text-emerald-700"}`}>
                    {intake.status === "cancelled"
                      ? "Cancelled"
                      : report_version_number ? `Released · v${report_version_number}` : "Completed"}
                  </p>
                </div>
                <div className="flex justify-start lg:justify-end">
                  {intake.status === "completed" && (
                    <Link
                      href={`/reports/${intake.id}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-teal-200 px-3 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-50"
                    >
                      <Eye size={14} />
                      View report
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <nav aria-label="Archive pages" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {total === 0 ? "No records" : `Showing ${offset + 1}-${Math.min(offset + items.length, total)} of ${total}`}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOffset((current) => Math.max(0, current - PAGE_SIZE));
              setIsLoading(true);
            }}
            disabled={offset === 0 || isLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white disabled:opacity-40"
          >
            <ChevronLeft size={14} />
            Previous
          </button>
          <span className="px-2 text-xs font-medium text-slate-500">Page {currentPage} of {pageCount}</span>
          <button
            type="button"
            onClick={() => {
              setOffset((current) => current + PAGE_SIZE);
              setIsLoading(true);
            }}
            disabled={offset + PAGE_SIZE >= total || isLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white disabled:opacity-40"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>
      </nav>
    </div>
  );
}
