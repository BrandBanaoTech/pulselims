"use client";

import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { IntakeRecord } from "../schemas/intake.schema";

interface RejectSpecimenDialogProps {
  record: IntakeRecord;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

export function RejectSpecimenDialog({
  record,
  isSubmitting,
  onClose,
  onSubmit,
}: RejectSpecimenDialogProps) {
  const [reason, setReason] = useState("");

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="reject-specimen-title">
      <button
        type="button"
        aria-label="Close rejection dialog"
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
        onClick={onClose}
      />
      <section className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={19} className="text-rose-600" />
            <div>
              <h2 id="reject-specimen-title" className="text-sm font-bold text-slate-900">Reject specimen</h2>
              <p className="text-xs text-slate-500">{record.patient_name} · {record.accession_number}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={17} />
          </button>
        </header>
        <label className="mt-5 block text-xs font-semibold text-slate-700">
          Rejection reason
          <textarea
            autoFocus
            required
            minLength={3}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Describe why the sample cannot be processed…"
            className="mt-1.5 min-h-24 w-full resize-y rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/10"
          />
        </label>
        <footer className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            disabled={reason.trim().length < 3 || isSubmitting}
            onClick={() => onSubmit(reason.trim())}
            className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Rejecting…" : "Reject specimen"}
          </button>
        </footer>
      </section>
    </div>
  );
}
