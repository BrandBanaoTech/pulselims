"use client";

import { Clock3, HeartPulse, History, X } from "lucide-react";
import type { SpecimenEvent } from "../api/intake.api";
import type { IntakeRecord } from "../schemas/intake.schema";

interface SpecimenHistoryDialogProps {
  record: IntakeRecord;
  events: SpecimenEvent[];
  isLoading: boolean;
  error?: string;
  onClose: () => void;
}

function formatStatus(value: string | null) {
  return value ? value.replaceAll("_", " ") : "Created";
}

export function SpecimenHistoryDialog({
  record,
  events,
  isLoading,
  error,
  onClose,
}: SpecimenHistoryDialogProps) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="specimen-history-title">
      <button
        type="button"
        aria-label="Close specimen history"
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
        onClick={onClose}
      />
      <section className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-100 p-5">
          <div className="flex items-center gap-2">
            <History size={19} className="text-teal-700" />
            <div>
              <h2 id="specimen-history-title" className="text-sm font-bold text-slate-900">Specimen history</h2>
              <p className="mt-0.5 text-xs text-slate-500">{record.patient_name} · {record.accession_number}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={17} />
          </button>
        </header>

        <div className="overflow-y-auto p-5">
          {isLoading ? (
            <p className="flex items-center justify-center gap-2 py-8 text-center text-sm text-slate-500"><HeartPulse className="h-4 w-4 animate-pulse text-teal-700" aria-hidden="true" />Loading specimen history…</p>
          ) : error ? (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>
          ) : events.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No specimen events are recorded for this older intake.</p>
          ) : (
            <ol className="space-y-4">
              {events.map((event) => (
                <li key={event.id} className="relative border-l border-slate-200 pl-5">
                  <span className="absolute -left-[7px] top-0.5 h-3 w-3 rounded-full border-2 border-white bg-teal-600 ring-1 ring-teal-200" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold capitalize text-slate-800">
                      {formatStatus(event.from_status)} → {formatStatus(event.to_status)}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                      <Clock3 size={11} />
                      {new Date(event.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {event.action.replaceAll("_", " ")} · {event.actor_name}
                  </p>
                  {event.reason && (
                    <p className="mt-2 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                      Rejection reason: {event.reason}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
