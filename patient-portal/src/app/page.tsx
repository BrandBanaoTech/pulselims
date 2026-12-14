"use client";

import axios from "axios";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, HeartPulse, LogOut, MailCheck, ShieldCheck } from "lucide-react";

const portalApiBaseUrl =
  process.env.NEXT_PUBLIC_API_URL ||
  "/api/v1";

const publicApi = axios.create({
  baseURL: portalApiBaseUrl,
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  timeout: 15000,
});

interface RequestCodeError {
  message: string;
  retryAfterSeconds: number | null;
}

function getRequestCodeError(error: unknown): RequestCodeError {
  if (!axios.isAxiosError(error)) {
    return { message: "Unable to send a code.", retryAfterSeconds: null };
  }

  if (error.response?.status === 429) {
    const retryAfter = Number(error.response.headers["retry-after"]);
    return {
      message: "Too many sign-in requests. Please wait before trying again.",
      retryAfterSeconds:
        Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : null,
    };
  }

  if (!error.response) {
    return { message: "The sign-in service is unreachable. Please try again shortly.", retryAfterSeconds: null };
  }

  const detail = error.response.data?.detail;
  return {
    message: typeof detail === "string" ? detail : "Unable to send a code.",
    retryAfterSeconds: null,
  };
}

function formatWaitTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? "" : "s"}`;
  }

  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

interface PatientReport {
  id: string;
  status: string;
  released_at: string | null;
  released_by: string | null;
  intake: { accession_number: string; patient_name: string; intake_date: string | null };
  lab: { name: string; support_email: string; contact_phone: string };
  groups: {
    code: string;
    name: string;
    parameters: {
      name: string;
      unit: string;
      result_value: string;
      reference_value: string;
      flag: string;
    }[];
  }[];
}

interface PatientPortalData {
  reports: PatientReport[];
  analytics: {
    report_count: number;
    flagged_result_count: number;
    parameter_trends: {
      test_and_parameter: string;
      observations: { reported_at: string | null; value: string; unit: string; flag: string }[];
    }[];
    notice: string;
  };
}

export default function PatientPortalPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [data, setData] = useState<PatientPortalData | null>(null);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (retryAfterSeconds === null) {
      return;
    }

    const timer = window.setTimeout(() => {
      setRetryAfterSeconds((remaining) => (remaining !== null && remaining > 1 ? remaining - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfterSeconds]);

  const loadReports = useCallback(async (token: string) => {
    const response = await publicApi.get<PatientPortalData>("/patient-portal/reports", {
      headers: { Authorization: `Bearer ${token}` },
    });
    setData(response.data);
  }, []);

  const requestCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (retryAfterSeconds !== null) {
      return;
    }

    setIsLoading(true);
    setMessage("");
    try {
      const response = await publicApi.post<{ message: string }>("/patient-portal/request-code", { email });
      setCodeRequested(true);
      setMessage(response.data.message);
    } catch (error) {
      const requestError = getRequestCodeError(error);
      setMessage(requestError.message);
      setRetryAfterSeconds(requestError.retryAfterSeconds);
    } finally {
      setIsLoading(false);
    }
  };

  const verifyCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setMessage("");
    try {
      const response = await publicApi.post<{ access_token: string }>("/patient-portal/verify-code", { email, code });
      setAccessToken(response.data.access_token);
      await loadReports(response.data.access_token);
    } catch (error) {
      setMessage(axios.isAxiosError(error) ? error.response?.data?.detail || "The code could not be verified." : "The code could not be verified.");
    } finally {
      setIsLoading(false);
    }
  };

  const signOut = async () => {
    let revocationFailed = false;
    try {
      await publicApi.post("/patient-portal/logout", {}, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      revocationFailed = true;
    }
    setAccessToken("");
    setData(null);
    setCode("");
    setCodeRequested(false);
    setMessage(revocationFailed ? "The session could not be revoked on the server. It will still expire automatically." : "");
  };

  const chronologicalReports = useMemo(
    () => [...(data?.reports || [])].sort((a, b) => (a.released_at || "").localeCompare(b.released_at || "")),
    [data],
  );

  if (accessToken && !data) {
    return <main className="flex min-h-screen items-center justify-center text-sm text-slate-600"><HeartPulse className="mr-2 h-4 w-4 animate-pulse" aria-hidden="true" /> Loading your reports…</main>;
  }

  if (!accessToken) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
            {codeRequested ? <MailCheck size={22} /> : <ShieldCheck size={22} />}
          </div>
          <h1 className="text-xl font-bold text-slate-900">Patient report portal</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in with the email address your laboratory registered. A one-time code is required.
          </p>
          {!codeRequested ? (
            <form onSubmit={requestCode} className="mt-6 space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Email address
                <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
              </label>
              <button disabled={isLoading || retryAfterSeconds !== null} className="w-full rounded-lg bg-teal-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
                {isLoading
                  ? "Sending…"
                  : retryAfterSeconds !== null
                    ? `Try again in ${formatCountdown(retryAfterSeconds)}`
                    : "Email me a sign-in code"}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyCode} className="mt-6 space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Six-digit email code
                <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 tracking-[0.3em]" />
              </label>
              <p className="text-xs leading-relaxed text-slate-500">
                Codes are sent only when this email matches a released report. If one does not arrive, check spam or ask your laboratory to confirm the email on the report.
              </p>
              <button disabled={isLoading || code.length !== 6} className="w-full rounded-lg bg-teal-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
                {isLoading ? "Verifying…" : "Verify and view reports"}
              </button>
              <button type="button" onClick={() => { setCodeRequested(false); setCode(""); }} className="w-full py-2 text-sm font-medium text-slate-600">Use a different email</button>
            </form>
          )}
          {message && (
            <p role="status" className="mt-4 text-sm text-slate-700">
              {retryAfterSeconds !== null
                ? `Too many sign-in requests. Please try again in ${formatWaitTime(retryAfterSeconds)}.`
                : message}
            </p>
          )}
          <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
            Your session expires after 30 minutes. Patient trend summaries are informational only; discuss results with your doctor.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-teal-800">PulseLIMS · Patient Portal</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Your report history</h1>
            <p className="mt-1 text-sm text-slate-600">Only approved reports registered to your verified email are shown.</p>
          </div>
          <button onClick={signOut} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            <LogOut size={16} /> Sign out
          </button>
        </header>

        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approved reports</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{data.analytics.report_count}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Flagged results on record</p>
                <p className="mt-1 text-2xl font-bold text-amber-950">{data.analytics.flagged_result_count}</p>
              </div>
            </section>

            {data.analytics.parameter_trends.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Activity size={18} className="text-teal-800" />
                  <h2 className="font-bold text-slate-900">Result history</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {data.analytics.parameter_trends.map((trend) => (
                    <article key={trend.test_and_parameter} className="rounded-lg bg-slate-50 p-3">
                      <h3 className="text-sm font-semibold text-slate-800">{trend.test_and_parameter}</h3>
                      <ol className="mt-2 space-y-1">
                        {trend.observations.map((observation, index) => (
                          <li key={`${observation.reported_at}-${index}`} className="flex justify-between gap-3 text-xs text-slate-600">
                            <span>{observation.reported_at ? new Date(observation.reported_at).toLocaleDateString() : "Date unavailable"}</span>
                            <span className="font-semibold text-slate-900">{observation.value || "—"} {observation.unit}</span>
                          </li>
                        ))}
                      </ol>
                    </article>
                  ))}
                </div>
                <p className="mt-4 text-xs text-slate-500">{data.analytics.notice}</p>
              </section>
            )}

            <section className="space-y-4">
              <h2 className="font-bold text-slate-900">Reports</h2>
              {chronologicalReports.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No released reports are currently available.</p>
              ) : chronologicalReports.map((report) => (
                <details key={report.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <summary className="cursor-pointer list-none p-4">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{report.lab.name} · {report.intake.accession_number}</p>
                        <p className="mt-1 text-xs text-slate-600">Released {report.released_at ? new Date(report.released_at).toLocaleString() : "date unavailable"}</p>
                      </div>
                      <span className="h-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">Released</span>
                    </div>
                  </summary>
                  <div className="space-y-4 border-t border-slate-100 p-4">
                    {report.groups.map((group) => (
                      <div key={group.code}>
                        <h3 className="mb-2 text-sm font-semibold text-slate-800">{group.name}</h3>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-slate-500"><tr><th className="py-2">Result</th><th>Value</th><th>Reference</th><th>Status</th></tr></thead>
                            <tbody>
                              {group.parameters.map((parameter, index) => (
                                <tr key={`${parameter.name}-${index}`} className="border-t border-slate-100">
                                  <td className="py-2 font-medium text-slate-800">{parameter.name}</td>
                                  <td className="text-slate-800">{parameter.result_value || "—"} {parameter.unit}</td>
                                  <td className="text-slate-600">{parameter.reference_value || "—"}</td>
                                  <td className={parameter.flag === "High" || parameter.flag === "Low" ? "font-semibold text-amber-800" : "text-slate-600"}>{parameter.flag || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                    <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                      {data.analytics.notice}
                    </p>
                  </div>
                </details>
              ))}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
