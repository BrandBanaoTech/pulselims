"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AxiosError } from "axios";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import ReportLayout from "@/features/reports/components/Layout/Report";
import Intake from "@/features/reports/components/Intake";
import Results from "@/features/reports/components/Results";
import {
  ReportDraftPayload,
  ReportRecord,
  reportService,
} from "@/features/reports/api/report.services";
import { useAuthStore } from "@/store/useAuthStore";

function getErrorMessage(error: unknown) {
  const detail = (error as AxiosError<{ detail?: string | { msg?: string }[] }>).response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).filter(Boolean).join(" ");
  return "The report could not be saved. Check your connection and try again.";
}

export default function ReportPage() {
  const params = useParams();
  const intakeId = params?.patientId as string | undefined;
  const activeLab = useAuthStore((state) => state.activeLab);
  const [report, setReport] = useState<ReportRecord | null>(null);
  const [loadedRequestKey, setLoadedRequestKey] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    if (!intakeId || !activeLab) return;

    const requestKey = `${intakeId}:${activeLab}`;
    reportService.getReport(intakeId)
      .then((reportData) => {
        if (!active) return;
        setReport(reportData);
        setErrorMessage("");
        setLoadedRequestKey(requestKey);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErrorMessage(getErrorMessage(error));
        setLoadedRequestKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [intakeId, activeLab]);

  const buildDraftPayload = useCallback((currentReport: ReportRecord): ReportDraftPayload => ({
    clinical_notes: currentReport.clinical_notes,
    results: currentReport.groups.flatMap((group) =>
      group.parameters.map((parameter) => ({
        lab_test_id: group.lab_test_id,
        parameter_id: parameter.id,
        result_value: parameter.result_value,
      }))
    ),
  }), []);

  const handleResultChange = (labTestId: string, parameterId: string, value: string) => {
    setReport((current) => current && ({
      ...current,
      groups: current.groups.map((group) =>
        group.lab_test_id !== labTestId
          ? group
          : {
              ...group,
              parameters: group.parameters.map((parameter) =>
                parameter.id !== parameterId
                  ? parameter
                  : { ...parameter, result_value: value, flag: "" }
              ),
            }
      ),
    }));
  };

  const saveDraft = async (currentReport: ReportRecord) => {
    if (!intakeId) return null;
    const saved = await reportService.saveDraft(intakeId, buildDraftPayload(currentReport));
    setReport(saved);
    return saved;
  };

  const handleSave = async () => {
    if (!report) return;
    setIsSaving(true);
    setErrorMessage("");
    try {
      await saveDraft(report);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!report || !intakeId) return;
    if (!window.confirm("Approve and lock this report? Approved reports cannot be edited.")) return;

    setIsApproving(true);
    setErrorMessage("");
    try {
      const saved = await saveDraft(report);
      if (!saved) return;
      const approved = await reportService.approve(intakeId);
      setReport(approved);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsApproving(false);
    }
  };

  if (!intakeId || !activeLab) {
    return (
      <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        Select a laboratory workspace to open this report.
      </div>
    );
  }

  const requestKey = `${intakeId}:${activeLab}`;
  if (loadedRequestKey !== requestKey) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading laboratory report…
      </div>
    );
  }

  if (errorMessage || !report) {
    return (
      <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {errorMessage || "Unable to load this report."}
      </div>
    );
  }

  const isApproved = report.status === "approved";

  return (
    <div className="mx-auto max-w-[210mm] space-y-4 pb-8">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-slate-900">Report {report.intake.accession_number}</h1>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${isApproved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {report.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {isApproved
              ? `Approved by ${report.approved_by || "authorized staff"}${report.approved_at ? ` on ${new Date(report.approved_at).toLocaleString()}` : ""}.`
              : "Draft changes are saved to this order. Approval locks the report and enables printing."}
          </p>
        </div>
        {!isApproved && (
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={isSaving || isApproving}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save draft
            </button>
            <button
              onClick={handleApprove}
              disabled={isSaving || isApproving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {isApproving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Approve report
            </button>
          </div>
        )}
        {isApproved && (
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Approved and locked
          </div>
        )}
        {errorMessage && <p role="alert" className="w-full text-xs font-medium text-rose-700">{errorMessage}</p>}
      </section>

      <ReportLayout
        labData={report.lab}
        canPrint={isApproved}
        reportTitle={`Lab_Report_${report.intake.accession_number}`}
        approvedBy={report.approved_by}
      >
        <Intake intake={report.intake} groups={report.groups} reportedAt={report.approved_at} />
        {report.intake.clinical_notes && (
          <p className="mb-3 text-xs text-slate-700">
            <strong>Clinical history:</strong> {report.intake.clinical_notes}
          </p>
        )}
        <Results groups={report.groups} disabled={isApproved} onResultChange={handleResultChange} />
        <label className="mt-5 block break-inside-avoid text-xs font-semibold text-slate-800">
          Laboratory interpretation / remarks
          {isApproved ? (
            <p className="mt-1 whitespace-pre-wrap font-normal">{report.clinical_notes || "—"}</p>
          ) : (
            <textarea
              value={report.clinical_notes}
              onChange={(event) => setReport((current) => current ? { ...current, clinical_notes: event.target.value } : current)}
              maxLength={4000}
              rows={3}
              className="mt-1 w-full rounded border border-slate-300 p-2 font-normal print:hidden"
              placeholder="Optional report-specific interpretation or remarks"
            />
          )}
        </label>
      </ReportLayout>
    </div>
  );
}
