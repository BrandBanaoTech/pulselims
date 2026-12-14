"use client";

import axios from "axios";
import { useState } from "react";
import { HeartPulse, ShieldCheck } from "lucide-react";
import type { ReportRecord } from "@/features/reports/api/report.services";

const publicApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  timeout: 15000,
});

export default function SharedReportPage() {
  const [linkToken, setLinkToken] = useState("");
  const [code, setCode] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [purpose, setPurpose] = useState("");
  const [report, setReport] = useState<ReportRecord | null>(null);
  const [review, setReview] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const verifyCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setMessage("");
    const currentLinkToken = linkToken || window.location.hash.slice(1);
    if (!currentLinkToken) {
      setMessage("This link is missing its access token. Open the full link sent to you by the laboratory.");
      setIsLoading(false);
      return;
    }
    if (!linkToken) {
      setLinkToken(currentLinkToken);
      window.history.replaceState(null, "", window.location.pathname);
    }
    try {
      const verified = await publicApi.post<{
        access_token: string;
        purpose: string;
      }>("/reports/share-access/verify", { token: currentLinkToken, code });
      setAccessToken(verified.data.access_token);
      setPurpose(verified.data.purpose);
      const reportResponse = await publicApi.get<ReportRecord>("/reports/share-access/report", {
        headers: { Authorization: `Bearer ${verified.data.access_token}` },
      });
      setReport(reportResponse.data);
    } catch (error) {
      setMessage(axios.isAxiosError(error) ? error.response?.data?.detail || "Unable to verify this report link." : "Unable to verify this report link.");
    } finally {
      setIsLoading(false);
    }
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setMessage("");
    try {
      const response = await publicApi.post<{ message: string }>(
        "/reports/share-access/review",
        { message: review },
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      setReview("");
      setMessage(response.data.message);
    } catch (error) {
      setMessage(axios.isAxiosError(error) ? error.response?.data?.detail || "Your feedback could not be sent." : "Your feedback could not be sent.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!report) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
            <ShieldCheck size={22} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Secure report access</h1>
          <p className="mt-2 text-sm text-slate-600">
            Enter the six-digit code sent separately to your email. The link and code should not be forwarded.
          </p>
          <form onSubmit={verifyCode} className="mt-6 space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Email verification code
                <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 tracking-[0.3em]" />
              </label>
              <button disabled={isLoading || code.length !== 6} className="w-full rounded-lg bg-teal-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
                {isLoading ? <HeartPulse className="mx-auto h-4 w-4 animate-pulse" aria-hidden="true" /> : "Verify and open report"}
              </button>
          </form>
          {message && <p role="alert" className="mt-4 text-sm text-rose-700">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <article className="mx-auto max-w-4xl space-y-5">
        <header className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-800">{report.lab.name}</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Released laboratory report</h1>
          <p className="mt-2 text-sm text-slate-600">
            {report.intake.patient_name} · {report.intake.accession_number} · {report.released_at ? new Date(report.released_at).toLocaleString() : ""}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Secure access expires soon. Contact the laboratory if this report was not intended for you.
          </p>
        </header>

        {report.groups.map((group) => (
          <section key={group.lab_test_id} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 font-bold text-slate-900">{group.name}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr><th className="py-2">Result</th><th>Value</th><th>Reference</th><th>Flag</th></tr>
                </thead>
                <tbody>
                  {group.parameters.map((parameter, index) => (
                    <tr key={`${parameter.id}-${index}`} className="border-t border-slate-100">
                      <td className="py-2 font-medium text-slate-800">{parameter.name}</td>
                      <td>{parameter.result_value || "—"} {parameter.unit}</td>
                      <td>{parameter.reference_value || "—"}</td>
                      <td className={parameter.flag === "High" || parameter.flag === "Low" ? "font-semibold text-amber-800" : "text-slate-600"}>{parameter.flag || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

        <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
          Report results should be interpreted by a qualified clinician in context. This page does not provide diagnosis or treatment advice.
        </p>

        {purpose === "doctor_review" && (
          <form onSubmit={submitReview} className="space-y-3 rounded-xl border border-teal-200 bg-white p-5">
            <h2 className="font-bold text-slate-900">Send feedback to the laboratory</h2>
            <label className="block text-sm font-medium text-slate-700">
              Clinical review comments
              <textarea required minLength={3} maxLength={3000} rows={5} value={review} onChange={(event) => setReview(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
            </label>
            <button disabled={isLoading} className="rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {isLoading ? "Sending…" : "Submit review"}
            </button>
            {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
          </form>
        )}
      </article>
    </main>
  );
}
