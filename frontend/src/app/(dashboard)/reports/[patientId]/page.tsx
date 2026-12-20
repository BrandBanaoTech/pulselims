"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AxiosError } from "axios";
import { createPortal } from "react-dom";
import { CheckCircle2, Copy, ExternalLink, HeartPulse, Printer, Save, Send, ShieldCheck, Share2, UsersRound, X } from "lucide-react";
import ReportLayout from "@/features/reports/components/Layout/Report";
import Intake from "@/features/reports/components/Intake";
import Results from "@/features/reports/components/Results";
import { printComponent } from "@/features/reports/utils/printComponent";
import {
  ReportDraftPayload,
  ReportRecord,
  ReportShare,
  ActiveReportReviewer,
  reportService,
} from "@/features/reports/api/report.services";
import { normalizeReportTemplateSettings } from "@/features/templates/reportTemplates";
import { useAuthStore } from "@/store/useAuthStore";
import { doctorService, type DoctorRecord } from "@/features/labs/api/doctor.service";

function getErrorMessage(error: unknown) {
  const detail = (error as AxiosError<{ detail?: string | { msg?: string }[] }>).response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).filter(Boolean).join(" ");
  return "The report could not be saved. Check your connection and try again.";
}

export default function ReportPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const intakeId = params?.patientId as string | undefined;
  const activeLab = useAuthStore((state) => state.activeLab);
  const canEditReports = useAuthStore((state) => state.hasPermission("manage_intakes"));
  const canReviewReports = useAuthStore((state) => state.hasPermission("review_reports"));
  const canViewIntakes = useAuthStore((state) => state.hasPermission("view_intakes"));
  const user = useAuthStore((state) => state.user);
  const isReviewOnly =
    user?.role === "Reviewer" || (canReviewReports && !canViewIntakes);
  const canApproveReports = useAuthStore((state) => state.hasPermission("approve_reports"));
  const canReleaseReports = useAuthStore((state) => state.hasPermission("release_reports"));
  const canShareReports = useAuthStore((state) => state.hasPermission("share_reports"));
  const [report, setReport] = useState<ReportRecord | null>(null);
  const [presence, setPresence] = useState<{
    intakeId: string;
    reviewers: ActiveReportReviewer[];
    error: string;
  } | null>(null);
  const [loadedRequestKey, setLoadedRequestKey] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const printPreviewBodyRef = useRef<HTMLDivElement>(null);
  const [includePrintHeader, setIncludePrintHeader] = useState(true);
  const [includePrintFooter, setIncludePrintFooter] = useState(true);
  const [usePreprintedPaper, setUsePreprintedPaper] = useState(false);
  const [topReservedMm, setTopReservedMm] = useState(35);
  const [bottomReservedMm, setBottomReservedMm] = useState(24);
  const [errorMessage, setErrorMessage] = useState("");
  const [recipientType, setRecipientType] = useState<"patient" | "doctor">("patient");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [shares, setShares] = useState<ReportShare[]>([]);
  const [shareError, setShareError] = useState("");
  const [isSharing, setIsSharing] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const shareDialogVisible =
    canShareReports && (shareDialogOpen || searchParams.get("share") === "1");
  const [shareChannel, setShareChannel] = useState<"email" | "whatsapp" | "copy">("email");
  const [shareDelivery, setShareDelivery] = useState<{
    url: string;
    phone: string | null;
    message: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!intakeId || !activeLab) return;

    const requestKey = `${intakeId}:${activeLab}`;
    reportService.getReport(intakeId)
      .then((reportData) => {
        if (!active) return;
        setReport(reportData);
        setRecipientEmail(reportData.intake.patient_email || "");
        setDoctorId(reportData.intake.referring_doctor_id || "");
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

  useEffect(() => {
    if (
      !intakeId
      || !activeLab
      || !canReviewReports
      || report?.status !== "draft"
      || ["completed", "cancelled"].includes(report.intake.intake_status)
    ) {
      return;
    }

    let active = true;
    let heartbeatTimer: number | undefined;
    const sessionId = crypto.randomUUID();
    const heartbeat = async () => {
      try {
        const presenceResponse = await reportService.heartbeatReviewPresence(intakeId, sessionId);
        if (active) {
          setPresence({
            intakeId,
            reviewers: presenceResponse.reviewers,
            error: "",
          });
        }
      } catch (error) {
        if (error instanceof AxiosError && error.response?.status === 404) {
          active = false;
          if (isReviewOnly) {
            router.replace("/intakes");
          } else {
            try {
              setReport(await reportService.getReport(intakeId));
            } catch (refreshError) {
              setErrorMessage(getErrorMessage(refreshError));
            }
          }
          return;
        }

        if (active) {
          setPresence({
            intakeId,
            reviewers: [],
            error: "Live reviewer status is temporarily unavailable.",
          });
          console.error("Could not update report review presence.", error);
        }
      } finally {
        if (active) {
          heartbeatTimer = window.setTimeout(() => void heartbeat(), 15_000);
        }
      }
    };

    void heartbeat();
    return () => {
      active = false;
      if (heartbeatTimer) window.clearTimeout(heartbeatTimer);
      void reportService.leaveReviewPresence(intakeId, sessionId).catch((error: unknown) => {
        console.warn("Report review presence will expire automatically.", error);
      });
    };
  }, [
    activeLab,
    canReviewReports,
    intakeId,
    isReviewOnly,
    report?.intake.intake_status,
    report?.status,
    router,
  ]);

  const closeShareDialog = useCallback(() => {
    setShareDialogOpen(false);
    if (searchParams.get("share") === "1" && intakeId) {
      router.replace(`/reports/${intakeId}`, { scroll: false });
    }
  }, [intakeId, router, searchParams]);

  useEffect(() => {
    if (!intakeId || !activeLab || !canShareReports || report?.status !== "released") return;
    let active = true;
    Promise.all([reportService.listShares(intakeId), doctorService.list()])
      .then(([shareRecords, doctorRecords]) => {
        if (!active) return;
        setShares(shareRecords);
        setDoctors(doctorRecords);
      })
      .catch(() => {
        if (active) setShareError("Sharing details could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [intakeId, activeLab, canShareReports, report?.status]);

  useEffect(() => {
    if (!shareDialogVisible) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeShareDialog();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [closeShareDialog, shareDialogVisible]);

  useEffect(() => {
    if (!printPreviewOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isPrinting) setPrintPreviewOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isPrinting, printPreviewOpen]);

  useEffect(() => {
    if (printPreviewOpen && printPreviewBodyRef.current) {
      printPreviewBodyRef.current.scrollTop = 0;
    }
  }, [printPreviewOpen]);

  const handleCreateShare = async () => {
    if (!intakeId || !consentConfirmed) return;
    if (recipientType === "patient" && !recipientEmail.trim()) {
      setShareError("Enter an email address for the access code.");
      return;
    }
    setIsSharing(true);
    setShareError("");
    setShareDelivery(null);
    try {
      const created = await reportService.createShare(intakeId, {
        recipient_type: recipientType,
        ...(recipientType === "doctor" ? { doctor_id: doctorId } : {}),
        ...(recipientType === "patient" ? { recipient_email: recipientEmail.trim() } : {}),
        patient_consent_confirmed: consentConfirmed,
      });
      setShareDelivery({
        url: created.secure_url,
        phone: created.recipient_phone,
        message: created.whatsapp_message,
        email: created.recipient_email,
      });
      setConsentConfirmed(false);
      setShares(await reportService.listShares(intakeId));
    } catch (error) {
      setShareError(getErrorMessage(error));
    } finally {
      setIsSharing(false);
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    if (!intakeId) return;
    try {
      await reportService.revokeShare(intakeId, shareId);
      setShares(await reportService.listShares(intakeId));
    } catch (error) {
      setShareError(getErrorMessage(error));
    }
  };

  const copyShareUrl = async () => {
    if (!shareDelivery) return;
    try {
      await navigator.clipboard.writeText(shareDelivery.url);
      setShareError("Protected link copied. The access code is sent to the recipient's email.");
    } catch {
      setShareError("Could not copy the link. Copy it from the displayed URL.");
    }
  };

  const whatsappUrl = shareDelivery?.phone
    ? `https://wa.me/${(() => {
        const digits = shareDelivery.phone!.replace(/\D/g, "");
        return digits.length === 10 ? `91${digits}` : digits;
      })()}?text=${encodeURIComponent(shareDelivery.message)}`
    : null;
  const selectedDoctor = doctors.find((doctor) => doctor.id === doctorId);
  const activeReviewers =
    presence && presence.intakeId === intakeId ? presence.reviewers : [];
  const presenceError =
    presence && presence.intakeId === intakeId ? presence.error : "";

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
    setIsApproving(true);
    setErrorMessage("");
    try {
      const approved = await reportService.approve(intakeId);
      setReport(approved);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsApproving(false);
    }
  };

  const handleReview = async () => {
    if (!report || !intakeId) return;
    setIsTransitioning(true);
    setErrorMessage("");
    try {
      if (canEditReports) {
        const saved = await saveDraft(report);
        if (!saved) return;
      }
      const reviewed = await reportService.review(intakeId);
      if (isReviewOnly) {
        router.replace("/intakes");
      } else {
        setReport(reviewed);
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsTransitioning(false);
    }
  };

  const handleRelease = async () => {
    if (!report || !intakeId) return;
    setIsTransitioning(true);
    setErrorMessage("");
    try {
      setReport(await reportService.release(intakeId));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsTransitioning(false);
    }
  };

  const handleAmendment = async () => {
    if (!intakeId || !window.confirm("Create a new draft amendment? The released version will remain unchanged.")) return;
    setIsTransitioning(true);
    setErrorMessage("");
    try {
      setReport(await reportService.createAmendment(intakeId));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsTransitioning(false);
    }
  };

  const openPrintPreview = () => {
    if (!report || report.status !== "released") return;
    const settings = normalizeReportTemplateSettings(report.lab.report_template_settings);
    const usesPreprintedStationery =
      settings.selected_template_id === "preprinted-stationery"
      || (!settings.print_header && !settings.print_footer);
    setIncludePrintHeader(settings.print_header);
    setIncludePrintFooter(settings.print_footer);
    setUsePreprintedPaper(usesPreprintedStationery);
    setPrintPreviewOpen(true);
  };

  const handlePrint = async () => {
    if (!report || report.status !== "released") return;
    setIsPrinting(true);
    setErrorMessage("");
    try {
      await printComponent(document.getElementById("report-print-area"), {
        pageTitle: `Lab_Report_${report.intake.accession_number}`,
        pageSize: "A4",
        margin: "8mm",
        includeHeader: !usePreprintedPaper && includePrintHeader,
        includeFooter: !usePreprintedPaper && includePrintFooter,
        ...(usePreprintedPaper ? { topReservedMm, bottomReservedMm } : {}),
      });
      setPrintPreviewOpen(false);
    } catch (error) {
      console.error("Unable to print the approved report.", error);
      setErrorMessage("Unable to prepare the report for printing. Please try again.");
    } finally {
      setIsPrinting(false);
    }
  };

  if (!intakeId || !activeLab) {
    return (
      <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        Select a LabSpace to open this report.
      </div>
    );
  }

  const requestKey = `${intakeId}:${activeLab}`;
  if (loadedRequestKey !== requestKey) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-600">
        <HeartPulse className="h-5 w-5 animate-pulse" aria-hidden="true" />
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

  const isDraft = report.status === "draft";
  const isReleased = report.status === "released";
  const isArchived = ["completed", "cancelled"].includes(report.intake.intake_status);
  const transitionBusy = isSaving || isApproving || isTransitioning;
  const statusColor = isReleased
    ? "bg-emerald-100 text-emerald-800"
    : report.status === "approved"
      ? "bg-blue-100 text-blue-800"
      : report.status === "reviewed"
        ? "bg-violet-100 text-violet-800"
        : "bg-amber-100 text-amber-800";
  const reportContent = (
    <>
      <Intake intake={report.intake} groups={report.groups} reportedAt={report.released_at} />
      {report.intake.clinical_notes && (
        <p className="mb-3 text-xs text-slate-700">
          <strong>Clinical history:</strong> {report.intake.clinical_notes}
        </p>
      )}
      <Results
        groups={report.groups}
        disabled={!isDraft || isArchived || !canEditReports}
        onResultChange={handleResultChange}
      />
      <label className="mt-5 block break-inside-avoid text-xs font-semibold text-slate-800">
        Laboratory interpretation / remarks
        {!isDraft || isArchived || !canEditReports ? (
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
    </>
  );
  const templateSettings = normalizeReportTemplateSettings(report.lab.report_template_settings);
  const missingResultMetadata = report.groups.flatMap((group) =>
    group.parameters
      .filter((parameter) =>
        parameter.value_type === "numeric"
        && parameter.result_value.trim()
        && (!parameter.unit.trim() || !parameter.reference_value.trim()),
      )
      .map((parameter) => ({
        key: `${group.lab_test_id}-${parameter.id}`,
        name: parameter.name,
        missing: [
          !parameter.unit.trim() ? "unit" : "",
          !parameter.reference_value.trim() ? "reference interval" : "",
        ].filter(Boolean).join(" and "),
      })),
  );

  return (
    <div className="mx-auto max-w-[210mm] space-y-4 pb-8">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-slate-900">Report {report.intake.accession_number} · v{report.version_number}</h1>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${statusColor}`}>
              {isDraft ? "Pending review" : report.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {isReleased
              ? `Released by ${report.released_by || "authorized staff"}${report.released_at ? ` on ${new Date(report.released_at).toLocaleString()}` : ""}. This version is immutable.`
              : report.status === "approved"
                ? `Approved by ${report.approved_by || "authorized staff"}. Awaiting release.`
                : report.status === "reviewed"
                  ? `Reviewed by ${report.reviewed_by || "authorized staff"}. Awaiting approval.`
                  : "Draft changes are saved to this version. Review, approval, and release are required before printing or sharing."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft && canEditReports && !isArchived && (
            <button
              onClick={handleSave}
              disabled={transitionBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isSaving ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <Save className="h-4 w-4" />}
              Save draft
            </button>
          )}
          {isDraft && canReviewReports && !isArchived && (
            <button
              onClick={handleReview}
              disabled={transitionBusy || !report.id}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
            >
              {isTransitioning ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" />}
              {isReviewOnly ? "Mark as reviewed" : "Submit for review"}
            </button>
          )}
          {report.status === "reviewed" && canApproveReports && !isArchived && (
            <button onClick={handleApprove} disabled={transitionBusy} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
              {isApproving ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" />}
              Approve report
            </button>
          )}
          {report.status === "approved" && canReleaseReports && !isArchived && (
            <button onClick={handleRelease} disabled={transitionBusy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              {isTransitioning ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" />}
              Release report
            </button>
          )}
          {isReleased && (
            <button
              onClick={openPrintPreview}
              disabled={isPrinting}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isPrinting ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <Printer className="h-4 w-4" />}
              {isPrinting ? "Preparing..." : "Print / Save as PDF"}
            </button>
          )}
          {canShareReports && isReleased && (
            <button
              type="button"
              onClick={() => setShareDialogOpen(true)}
              title={isReleased ? "Share this released report" : "Review, approve, and release the report before sharing"}
              className="inline-flex items-center gap-2 rounded-lg border border-teal-300 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Share2 className="h-4 w-4" /> Share report
            </button>
          )}
        </div>
        {errorMessage && <p role="alert" className="w-full text-xs font-medium text-rose-700">{errorMessage}</p>}
      </section>

      {isArchived && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 print:hidden">
          <span className="font-bold">Read-only history.</span>
          <span>This archived intake and its report cannot be edited or amended.</span>
        </div>
      )}

      {canReviewReports && isDraft && (
        <section className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950 print:hidden">
          {isReviewOnly
            ? "Review mode is read-only. Complete the review to return this report to the queue."
            : "Live reviewer presence for this pending report."}
          {(activeReviewers.length > 0 || presenceError) && (
            <div className="mt-2 flex items-center gap-2 text-xs font-semibold">
              <UsersRound size={14} aria-hidden="true" />
              {presenceError
                ? presenceError
                : `Currently reviewing: ${activeReviewers
                    .map((reviewer) =>
                      reviewer.user_id === user?.id ? "You" : reviewer.full_name,
                    )
                    .join(", ")}`}
            </div>
          )}
        </section>
      )}
      {missingResultMetadata.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 print:hidden">
          <p className="font-bold">Some numeric results are missing configured report details.</p>
          <ul className="mt-2 list-inside list-disc space-y-1">
            {missingResultMetadata.map((item) => (
              <li key={item.key}>{item.name}: missing {item.missing}</li>
            ))}
          </ul>
          <p className="mt-2">
            Configure these values in the Diagnostic Dictionary. Released versions stay immutable; create an amended version after correcting the configuration. Reference values are never guessed.
          </p>
        </div>
      )}

      {printPreviewOpen && isReleased && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-slate-950/60 p-3 print:hidden sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isPrinting) setPrintPreviewOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="print-report-title"
            className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="print-report-title" className="text-base font-bold text-slate-900">Print report preview</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Preview this released version before printing or saving as PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(false)}
                disabled={isPrinting}
                aria-label="Close print preview"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div ref={printPreviewBodyRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <aside className="mx-auto max-w-[210mm] space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <fieldset>
                  <legend className="mb-3 text-sm font-bold text-slate-900">Page content</legend>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={usePreprintedPaper}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setUsePreprintedPaper(checked);
                          if (checked) {
                            setIncludePrintHeader(false);
                            setIncludePrintFooter(false);
                          } else {
                            setIncludePrintHeader(templateSettings.print_header);
                            setIncludePrintFooter(templateSettings.print_footer);
                          }
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                      />
                      <span>
                        <span className="block font-semibold">Use pre-printed stationery</span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          Hide printed branding, keep the verification QR, and reserve template space.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={!usePreprintedPaper && includePrintHeader}
                        disabled={usePreprintedPaper}
                        onChange={(event) => setIncludePrintHeader(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 disabled:opacity-50"
                      />
                      Include laboratory header
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={!usePreprintedPaper && includePrintFooter}
                        disabled={usePreprintedPaper}
                        onChange={(event) => setIncludePrintFooter(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 disabled:opacity-50"
                      />
                      Include report footer
                    </label>
                  </div>
                </fieldset>
                {usePreprintedPaper && (
                  <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <label className="text-xs font-semibold text-slate-700">
                      Top reserved space (mm)
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={topReservedMm}
                        onChange={(event) => setTopReservedMm(Math.min(80, Math.max(0, Number(event.target.value) || 0)))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700">
                      Bottom reserved space (mm)
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={bottomReservedMm}
                        onChange={(event) => setBottomReservedMm(Math.min(80, Math.max(0, Number(event.target.value) || 0)))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                      />
                    </label>
                    <p className="text-xs text-slate-500 sm:max-w-52">
                      Adjust blank areas to match your pre-printed header and footer.
                    </p>
                  </div>
                )}
                {missingResultMetadata.length > 0 && (
                  <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                    This released version has missing unit or reference interval values for{" "}
                    {missingResultMetadata.map((item) => item.name).join(", ")}. The preview keeps the approved snapshot and does not infer clinical values.
                  </p>
                )}
              </aside>
              <div className="mx-auto max-w-[210mm]">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">A4 live preview</p>
                <ReportLayout
                  id="report-print-preview"
                  labData={report.lab}
                  reportStatus={report.status}
                  verificationUrl={report.verification_url}
                  showHeader={!usePreprintedPaper && includePrintHeader}
                  showFooter={!usePreprintedPaper && includePrintFooter}
                  topReservedMm={usePreprintedPaper ? topReservedMm : undefined}
                  bottomReservedMm={usePreprintedPaper ? bottomReservedMm : undefined}
                >
                  {reportContent}
                </ReportLayout>
              </div>
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
              <p className="text-xs text-slate-500">A4 · {report.intake.accession_number} · v{report.version_number}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  disabled={isPrinting}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isPrinting}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50"
                >
                  {isPrinting ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <Printer className="h-4 w-4" />}
                  {isPrinting ? "Preparing..." : "Print now"}
                </button>
              </div>
            </footer>
          </section>
        </div>,
        document.body,
      )}

      {shareDialogVisible && canShareReports && isReleased && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/50 p-4 print:hidden" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeShareDialog();
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="share-report-title" className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
            <div className="flex-1">
              <h2 id="share-report-title" className="text-sm font-bold text-slate-900">Share released report</h2>
              <p className="mt-1 text-xs text-slate-600">
                Choose the recipient and delivery method. Access is protected by a code sent to their email; WhatsApp contains only the protected link, never the report or code. Links expire after 7 days and can be revoked.
              </p>
            </div>
            <button type="button" onClick={closeShareDialog} aria-label="Close share dialog" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Recipient
              <select
                value={recipientType}
                onChange={(event) => {
                  setRecipientType(event.target.value as "patient" | "doctor");
                  setShareDelivery(null);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
              >
                <option value="patient">Patient</option>
                <option value="doctor">Referring doctor for review</option>
              </select>
            </label>
            {recipientType === "doctor" && (
              <label className="text-xs font-semibold text-slate-700">
                Referring doctor
                <select
                  value={doctorId}
                  onChange={(event) => {
                    setDoctorId(event.target.value);
                    setShareDelivery(null);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                >
                  <option value="">Select a doctor</option>
                  {doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.email}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {recipientType === "patient" && (
            <label className="block text-xs font-semibold text-slate-700">
              Patient email for access code
              <input
                type="email"
                required
                autoComplete="email"
                value={recipientEmail}
                onChange={(event) => {
                  setRecipientEmail(event.target.value);
                  setShareDelivery(null);
                }}
                placeholder="patient@example.com"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
              />
            </label>
          )}
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-slate-700">Delivery method</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                ["email", "Email protected link"],
                ["whatsapp", "WhatsApp protected link"],
                ["copy", "Copy protected link"],
              ] as const).map(([value, label]) => (
                <label key={value} className={`flex items-center gap-2 rounded-lg border p-2.5 text-xs font-medium ${value === "whatsapp" && !(recipientType === "patient" ? report.intake.patient_phone : selectedDoctor?.phone) ? "cursor-not-allowed opacity-50" : "cursor-pointer"} ${shareChannel === value ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-200 text-slate-700"}`}>
                  <input type="radio" name="share-channel" value={value} checked={shareChannel === value} disabled={value === "whatsapp" && !(recipientType === "patient" ? report.intake.patient_phone : selectedDoctor?.phone)} onChange={() => setShareChannel(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-xs text-slate-600">
            Verification code recipient: <strong>{recipientType === "patient" ? recipientEmail || "Enter a patient email address" : selectedDoctor?.email || "Select a doctor with an email address"}</strong>
          </p>
          <label className="flex items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(event) => setConsentConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            I confirm the patient has authorized sending this report to the selected recipient.
          </label>
          <button
            type="button"
            onClick={handleCreateShare}
            disabled={
              !consentConfirmed
              || isSharing
              || (recipientType === "doctor" && (!doctorId || !selectedDoctor?.email))
              || (recipientType === "patient" && !recipientEmail.trim())
            }
            className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSharing ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <Send className="h-4 w-4" />}
            Create protected share
          </button>
          {shareDelivery && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              <p>Access code emailed to <strong>{shareDelivery.email}</strong>.</p>
              <p className="break-all font-mono">{shareDelivery.url}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copyShareUrl} className="inline-flex items-center gap-1 rounded border border-emerald-300 px-2 py-1 font-semibold">
                  <Copy className="h-3.5 w-3.5" /> Copy protected link
                </button>
                {shareChannel === "whatsapp" && whatsappUrl && (
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-emerald-300 px-2 py-1 font-semibold">
                    <ExternalLink className="h-3.5 w-3.5" /> Open WhatsApp
                  </a>
                )}
              </div>
            </div>
          )}
          {shareError && <p role="status" className="text-xs text-slate-700">{shareError}</p>}
          {shares.length > 0 && (
            <div className="border-t border-slate-200 pt-3">
              <h3 className="mb-2 text-xs font-bold text-slate-800">Share history and doctor feedback</h3>
              <ul className="space-y-3">
                {shares.map((share) => (
                  <li key={share.id} className="rounded-lg bg-slate-50 p-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{share.recipient_name} · {share.recipient_type}</p>
                        <p className="text-slate-600">{share.recipient_email} · expires {new Date(share.expires_at).toLocaleString()}</p>
                        <p className="mt-1 text-slate-500">
                          {share.revoked_at ? "Revoked" : share.accessed_at ? "Accessed" : "Not accessed"}
                        </p>
                      </div>
                      {!share.revoked_at && new Date(share.expires_at) > new Date() && (
                        <button type="button" onClick={() => void handleRevokeShare(share.id)} className="font-semibold text-rose-700 underline">
                          Revoke access
                        </button>
                      )}
                    </div>
                    {share.review_notes.map((note) => (
                      <p key={note.id} className="mt-2 border-l-2 border-teal-500 pl-2 text-slate-700">
                        <strong>Doctor feedback:</strong> {note.message}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
          </section>
        </div>
      )}
      <ReportLayout
        labData={report.lab}
        reportStatus={report.status}
        verificationUrl={report.verification_url}
      >
        {reportContent}
      </ReportLayout>
      {(report.history.length > 0 || (isReleased && canEditReports && !isArchived)) && (
        <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm print:hidden">
          <summary className="cursor-pointer font-bold text-slate-800">Version audit history</summary>
          {report.history.length > 0 ? (
            <ol className="mt-3 space-y-2">
              {report.history.map((event, index) => (
                <li key={`${event.action}-${event.created_at}-${index}`} className="text-slate-600">
                  <span className="font-semibold text-slate-800">{event.actor_name}</span> {event.action.replaceAll("_", " ")} · {new Date(event.created_at).toLocaleString()}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-slate-500">No audit events have been recorded for this version.</p>
          )}
          {isReleased && canEditReports && !isArchived && (
            <button
              type="button"
              onClick={handleAmendment}
              disabled={transitionBusy}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
            >
              {isTransitioning ? <HeartPulse className="h-4 w-4 animate-pulse" aria-hidden="true" /> : <Save className="h-4 w-4" />}
              Create amended version
            </button>
          )}
        </details>
      )}
    </div>
  );
}
