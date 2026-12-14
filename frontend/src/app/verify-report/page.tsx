"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, BadgeCheck, HeartPulse, ShieldCheck } from "lucide-react";
import { reportService, type ReportVerification } from "@/features/reports/api/report.services";

type VerificationState =
  | { status: "loading" }
  | { status: "verified"; result: ReportVerification }
  | { status: "invalid" }
  | { status: "error" };

export default function VerifyReportPage() {
  return (
    <Suspense fallback={<VerificationLoading />}>
      <VerifyReportContent />
    </Suspense>
  );
}

function VerifyReportContent() {
  const searchParams = useSearchParams();
  const reportId = searchParams.get("report_id") || "";
  const version = Number(searchParams.get("version"));
  const signature = searchParams.get("signature") || "";
  const validParameters = /^[0-9a-f-]{36}$/i.test(reportId)
    && Number.isInteger(version)
    && version >= 1
    && /^[0-9a-f]{64}$/i.test(signature);
  const [verification, setVerification] = useState<VerificationState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    if (!validParameters) return;

    reportService.verifyReleasedReport(reportId, version, signature)
      .then((result) => {
        if (active) {
          setVerification(result.valid ? { status: "verified", result } : { status: "invalid" });
        }
      })
      .catch(() => {
        if (active) setVerification({ status: "error" });
      });

    return () => {
      active = false;
    };
  }, [reportId, signature, validParameters, version]);

  if (!validParameters) return <VerificationPage status="invalid" />;
  return <VerificationPage verification={verification} />;
}

function VerificationPage({
  verification,
  status,
}: {
  verification?: VerificationState;
  status?: "invalid";
}) {
  const currentStatus = status ?? verification?.status ?? "loading";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 px-7 py-8 text-white">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
            <ShieldCheck size={25} />
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-teal-200">
            PulseLIMS · Report verification
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight">Verify a laboratory report</h1>
          <p className="mt-2 text-sm leading-relaxed text-teal-50/80">
            This privacy-safe check confirms a released report version without displaying patient information.
          </p>
        </div>

        <div className="p-7">
          {currentStatus === "loading" && (
            <div role="status" className="flex items-center gap-3 text-sm font-medium text-slate-600">
              <HeartPulse className="animate-pulse text-teal-700" size={20} />
              Checking the report signature…
            </div>
          )}
          {currentStatus === "verified" && verification?.status === "verified" && (
            <div role="status" className="flex items-start gap-3">
              <BadgeCheck className="mt-0.5 shrink-0 text-emerald-600" size={24} />
              <div>
                <h2 className="font-bold text-emerald-900">Authentic released report</h2>
                <p className="mt-1 text-sm text-slate-600">{verification.result.lab_name}</p>
                <p className="mt-1 text-sm text-slate-600">
                  Version {verification.result.version_number}
                  {verification.result.released_at
                    ? ` · Released ${new Date(verification.result.released_at).toLocaleString()}`
                    : ""}
                </p>
                <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
                  The QR signature matches this released report version. Compare the printed results with the signed copy.
                </p>
              </div>
            </div>
          )}
          {currentStatus === "invalid" && (
            <div role="alert" className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 shrink-0 text-rose-600" size={23} />
              <div>
                <h2 className="font-bold text-rose-900">Report could not be verified</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  This QR code is invalid, expired, or no longer matches a released report version. Contact the laboratory using its official contact details.
                </p>
              </div>
            </div>
          )}
          {currentStatus === "error" && (
            <div role="alert" className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 shrink-0 text-amber-600" size={23} />
              <div>
                <h2 className="font-bold text-slate-900">Verification is temporarily unavailable</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  Please try again later or contact the laboratory.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function VerificationLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div role="status" className="flex items-center gap-3 rounded-2xl bg-white px-6 py-5 text-sm font-medium text-slate-600 shadow-xl">
        <HeartPulse className="animate-pulse text-teal-700" size={20} />
        Loading report verification…
      </div>
    </main>
  );
}
