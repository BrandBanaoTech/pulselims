"use client";

import { memo } from "react";
import {
  MoreHorizontal,
  FileText,
  CreditCard,
  Trash2,
  FilePenLine,
  SquarePen,
  Barcode,
  History,
  FlaskConical,
} from "lucide-react";
import type { IntakeRecord } from "../schemas/intake.schema";
import type { IntakeActions } from "./IntakeRow";
import { useAuthStore } from "@/store/useAuthStore";

export const IntakeActionsMenu = memo(({ data, actions }: { data: IntakeRecord; actions: IntakeActions }) => {
  const isOpen = actions.isMenuOpen?.(data.id) ?? false;
  const canViewIntakes = useAuthStore((state) => state.hasPermission("view_intakes"));
  const canManageIntakes = useAuthStore((state) => state.hasPermission("manage_intakes"));
  const canReviewReports = useAuthStore((state) => state.hasPermission("review_reports"));
  const canReleaseReports = useAuthStore((state) => state.hasPermission("release_reports"));
  const nextStage: Partial<Record<IntakeRecord["status"], { status: IntakeRecord["status"]; label: string }>> = {
    registered: { status: "sample_collected", label: "Mark sample collected" },
    sample_collected: { status: "sample_received", label: "Receive specimen" },
    sample_received: { status: "processing", label: "Start processing" },
    sample_rejected: { status: "sample_collected", label: "Collect replacement sample" },
  };
  const advance = nextStage[data.status];
  const canReject =
    canManageIntakes &&
    ["sample_collected", "sample_received", "processing"].includes(data.status);
  const canCancel =
    canManageIntakes &&
    data.status !== "completed" &&
    data.status !== "cancelled" &&
    !data.report_released_at;

  return (
    // 🚀 FIX 1: The wrapper itself becomes z-50 when open so it forces itself above the chevron button
    <div className={`relative ${isOpen ? 'z-50' : 'z-0'}`} onClick={(e) => e.stopPropagation()}>
      
      <button
        onClick={() => actions.toggleMenu?.(data.id)}
        className={`p-1.5 rounded-lg transition-all outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 shadow-sm border ${
          isOpen 
            ? "bg-white text-indigo-600 border-slate-200" 
            : "text-slate-400 hover:text-indigo-600 hover:bg-white border-transparent hover:border-slate-200/60"
        }`}
        aria-label="Open Actions Menu"
        aria-expanded={isOpen}
      >
        <MoreHorizontal size={18} strokeWidth={2.5} />
      </button>

      {isOpen && (
        // 🚀 FIX 2: Added absolute right-0 so it anchors properly, and z-[100] to float over everything
        <div className="absolute left-0 right-auto lg:left-auto lg:right-0 top-full mt-2 w-48 bg-white/95 backdrop-blur-xl rounded-xl border border-slate-200/80 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] ring-1 ring-black/5 p-1 z-[100] animate-in fade-in zoom-in-95 duration-100 origin-top-right">
          
          <div className="flex flex-col">
            {canViewIntakes && data.status == "completed" && (
            <button 
              onClick={() => { actions.toggleMenu?.(data.id); actions.view?.(data.id); }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
            >
              <FileText size={14} strokeWidth={2.5} />
              View Report
            </button>
            )}

            {canManageIntakes && advance && (
              <button
                onClick={() => {
                  actions.toggleMenu?.(data.id);
                  actions.updateStatus?.(data.id, advance.status);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
              >
                <FlaskConical size={14} strokeWidth={2.5} />
                {advance.label}
              </button>
            )}

            {canManageIntakes && (data.status == "registered" || data.status == "processing") && (
            <button 
              onClick={() => { actions.toggleMenu?.(data.id); actions.edit?.(data); }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
            >
              <SquarePen size={14} strokeWidth={2.5} />
              Edit Details
            </button>
            )}

            {canViewIntakes && ["processing", "verification", "ready"].includes(data.status) && (
            <button 
              onClick={() => { actions.toggleMenu?.(data.id); actions.view?.(data.id); }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
            >
              <FilePenLine size={14} strokeWidth={2.5} />
              {data.status === "ready"
                ? data.report_released_at
                  ? "View Report"
                  : canReleaseReports
                    ? "View / Release Report"
                    : "View Report"
                : data.status === "verification"
                  ? canReviewReports
                    ? "Review Report"
                    : canManageIntakes
                      ? "Prepare Report"
                      : "View Report"
                  : canManageIntakes
                    ? "Prepare Report"
                    : "View Report"}
            </button>
            )}

            {canReject && (
              <button
                onClick={() => { actions.toggleMenu?.(data.id); actions.rejectSample?.(data); }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-md transition-colors outline-none"
              >
                <FlaskConical size={14} strokeWidth={2.5} />
                Reject specimen
              </button>
            )}

            {data.status !== "cancelled" && (
              <>
                <button
                  onClick={() => { actions.toggleMenu?.(data.id); actions.printLabel?.(data); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
                >
                  <Barcode size={14} strokeWidth={2.5} />
                  Print sample barcode
                </button>
                <button
                  onClick={() => { actions.toggleMenu?.(data.id); actions.showWorkflowHistory?.(data); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
                >
                  <History size={14} strokeWidth={2.5} />
                  Specimen history
                </button>
              </>
            )}

            {canManageIntakes && data.status !== "completed" && data.status !== "cancelled" && data.balance_due > 0 && (
              <button 
                onClick={() => { actions.toggleMenu?.(data.id); actions.collectBalance?.(data); }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 rounded-md transition-colors outline-none"
              >
                <CreditCard size={14} strokeWidth={2.5} />
                Collect Payment
              </button>
            )}

            {canCancel && (
              <>
                <div className="h-px bg-slate-100 my-1 mx-1" />
                <button
                  onClick={() => { actions.toggleMenu?.(data.id); actions.delete?.(data.id, data.patient_name); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors outline-none"
                >
                  <Trash2 size={14} strokeWidth={2.5} />
                  Cancel Order
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

IntakeActionsMenu.displayName = "IntakeActionsMenu";