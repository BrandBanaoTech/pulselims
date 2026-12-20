"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, Clock3, RefreshCw, UsersRound } from "lucide-react";
import {
  reportService,
  type PendingReportReview,
} from "@/features/reports/api/report.services";
import { useAuthStore } from "@/store/useAuthStore";

export default function PendingReportReviewQueue() {
  const user = useAuthStore((state) => state.user);
  const [reports, setReports] = useState<PendingReportReview[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let refreshTimer: number | undefined;
    const refresh = async () => {
      try {
        const queue = await reportService.getPendingReviews(offset);
        if (active) {
          setReports(queue.items);
          setTotal(queue.total);
          setError("");
          const lastPageOffset = Math.max(0, Math.floor((queue.total - 1) / 50) * 50);
          if (offset > lastPageOffset) setOffset(lastPageOffset);
        }
      } catch {
        if (active) setError("The pending review queue could not be loaded. Please try again.");
      } finally {
        if (active) {
          setIsLoading(false);
          refreshTimer = window.setTimeout(() => void refresh(), 12_000);
        }
      }
    };

    void refresh();
    return () => {
      active = false;
      if (refreshTimer) window.clearTimeout(refreshTimer);
    };
  }, [offset]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-violet-700">
            <ClipboardCheck size={18} aria-hidden="true" />
            Report verification
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-950">
            Pending review
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Reports awaiting your review. This queue refreshes automatically.
          </p>
        </div>
        <span className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800">
          {total} {total === 1 ? "report" : "reports"}
        </span>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {isLoading ? (
        <div role="status" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          <RefreshCw size={18} className="animate-spin text-violet-700" aria-hidden="true" />
          Loading pending reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <ClipboardCheck size={30} className="mx-auto text-emerald-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-slate-900">You&apos;re all caught up</h2>
          <p className="mt-1 text-sm text-slate-600">New reports will appear here when they are ready for review.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => (
            <li
              key={report.report_id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {report.accession_number}
                  </p>
                  <h2 className="mt-1 truncate text-base font-bold text-slate-950">
                    {report.patient_name}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {report.patient_age} years · {report.patient_gender}
                  </p>
                </div>
                <Link
                  href={`/reports/${report.intake_id}`}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-700"
                >
                  Review report
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 size={14} aria-hidden="true" />
                  Pending since {new Date(report.pending_since).toLocaleString()}
                </span>
                {report.reviewers.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
                    <UsersRound size={14} aria-hidden="true" />
                    Currently reviewing:{" "}
                    {report.reviewers
                      .map((reviewer) =>
                        reviewer.user_id === user?.id
                          ? "You"
                          : reviewer.full_name,
                      )
                      .join(", ")}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!isLoading && total > 50 && (
        <nav aria-label="Review queue pages" className="flex items-center justify-between border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset((current) => Math.max(0, current - 50))}
            className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-xs font-medium text-slate-600">
            Showing {offset + 1}-{Math.min(offset + reports.length, total)} of {total}
          </span>
          <button
            type="button"
            disabled={offset + 50 >= total}
            onClick={() => setOffset((current) => current + 50)}
            className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
