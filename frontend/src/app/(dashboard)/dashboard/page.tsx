"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Clock3,
  Download,
  FlaskConical,
  HeartPulse,
  LockKeyhole,
  Printer,
  RefreshCw,
  Users,
} from "lucide-react";
import { dashboardService, type DashboardAnalytics, type DashboardIntakeStatus } from "@/features/dashboard/api/dashboard.service";
import { useAuthStore } from "@/store/useAuthStore";

type Period = 7 | 30 | 90;

const currency = (amount: number) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
}).format(Number(amount) || 0);

const statusNames: Record<DashboardIntakeStatus, string> = {
  registered: "New",
  sample_collected: "Collected",
  sample_received: "Received",
  sample_rejected: "Rejected",
  processing: "Processing",
  verification: "Verification",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

const formatDay = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", options);

const csvCell = (value: string | number) =>
  `"${String(value).replaceAll('"', '""')}"`;

export default function DashboardOverviewPage() {
  const labName = useAuthStore((state) => state.user?.default_lab?.trim()) || "Diagnostic Hub";
  const canViewAnalytics = useAuthStore((state) => state.hasPermission("owner"));
  const [period, setPeriod] = useState<Period>(30);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!canViewAnalytics) return;
    let active = true;
    dashboardService.getAnalytics(period)
      .then((data) => {
        if (active) setAnalytics(data);
      })
      .catch(() => {
        if (active) setError("Lab analytics could not be loaded. Check your connection and try again.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, refreshKey, canViewAnalytics]);

  const metric = analytics?.metrics;
  const maxActivity = Math.max(
    1,
    ...(analytics?.daily_activity.map((day) => Math.max(day.intake_count, day.reports_released)) ?? []),
  );
  const maxWorkflow = Math.max(1, ...(analytics?.workflow.map((item) => item.count) ?? []));
  const maxTest = Math.max(1, ...(analytics?.top_tests.map((item) => item.count) ?? []));
  const maxCollections = Math.max(
    1,
    ...(analytics?.daily_activity.map((day) => Number(day.payments_collected)) ?? []),
  );
  const refreshAnalytics = () => {
    setError("");
    setIsLoading(true);
    setRefreshKey((key) => key + 1);
  };
  const changePeriod = (days: Period) => {
    if (days === period) return;
    setError("");
    setIsLoading(true);
    setPeriod(days);
  };
  const downloadSummary = () => {
    if (!analytics) return;
    const rows: (string | number)[][] = [
      ["PulseLIMS laboratory summary"],
      ["Reporting period (days)", analytics.period_days],
      ["Start date", analytics.start_date],
      ["End date", analytics.end_date],
      [],
      ["Operational summary"],
      ["New intakes", metric?.intakes_registered ?? 0],
      ["Reports released", metric?.reports_released ?? 0],
      ["Active queue", metric?.active_queue ?? 0],
      ["Ready queue", metric?.ready_queue ?? 0],
      ["Average turnaround (hours)", metric?.average_turnaround_hours ?? "Unavailable"],
      [],
      ["Financial summary (INR)"],
      ["Payments collected", Number(metric?.payments_collected ?? 0)],
      ["Outstanding balance", Number(metric?.outstanding_balance ?? 0)],
      [],
      ["Daily aggregates"],
      ["Date", "Payments collected (INR)", "New intakes", "Reports released"],
      ...analytics.daily_activity.map((day) => [
        day.date,
        Number(day.payments_collected),
        day.intake_count,
        day.reports_released,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `lab-summary-${analytics.start_date}-to-${analytics.end_date}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!canViewAnalytics) {
    return (
      <div className="mx-auto mt-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <LockKeyhole className="mx-auto text-slate-400" size={28} aria-hidden="true" />
        <h1 className="mt-4 text-lg font-bold text-slate-900">Lab owner access required</h1>
        <p className="mt-2 text-sm text-slate-600">
          Lab Analytics is available only to the LabSpace owner.
        </p>
      </div>
    );
  }

  return (
    <div aria-busy={isLoading} className="mx-auto w-full max-w-7xl space-y-4 pb-10">
      <header
        data-testid="dashboard-hero"
        className="print:hidden relative isolate flex min-h-[13rem] items-center overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 px-4 py-2 text-white shadow-xl sm:px-7 sm:py-4 xl:px-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-teal-400/10 blur-3xl"
        />
        <div className="relative grid w-full grid-cols-1 items-center gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(280px,0.55fr)] sm:gap-5">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.08] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-teal-300 sm:text-[11px]">
              <Activity size={14} aria-hidden="true" />
              Lab overview
            </div>
            <h1
              title={labName}
              className="mt-1.5 min-h-11 max-w-3xl line-clamp-2 break-words text-[1.375rem] font-black leading-[1.375rem] tracking-tight text-white sm:mt-3 sm:min-h-0 sm:text-2xl sm:leading-7 xl:text-[2.1rem] xl:leading-tight"
            >
              {labName}
            </h1>
            <p className="mt-1 max-w-2xl line-clamp-1 text-xs leading-4 text-slate-300 sm:hidden xl:mt-2 xl:line-clamp-2 xl:block xl:text-[15px] xl:leading-5">
              Monitor new intakes and released reports, then review the lab&apos;s workload, collections, and turnaround.
            </p>
          </div>

          <div
            role="group"
            aria-label="Command centre summary"
            className="grid grid-cols-2 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.06] p-1.5 backdrop-blur-sm sm:p-3"
          >
            <div className="min-w-0 px-2 py-1 sm:px-4 sm:py-1.5">
              <p className="truncate whitespace-nowrap text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400 sm:text-[10px] sm:tracking-[0.06em]">
                New intakes
              </p>
              <p className="mt-0.5 text-xl font-black tabular-nums text-teal-300 sm:mt-1 sm:text-3xl">
                {analytics ? metric?.intakes_registered ?? 0 : "—"}
              </p>
              <p className="mt-0.5 truncate whitespace-nowrap text-[10px] font-medium text-slate-400 sm:mt-1 sm:text-[11px]">
                Last {period} days
              </p>
            </div>
            <div className="min-w-0 px-2 py-1 sm:px-4 sm:py-1.5">
              <p className="truncate whitespace-nowrap text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400 sm:text-[10px] sm:tracking-[0.06em]">
                Reports released
              </p>
              <p className="mt-0.5 text-xl font-black tabular-nums text-teal-300 sm:mt-1 sm:text-3xl">
                {analytics ? metric?.reports_released ?? 0 : "—"}
              </p>
              <p className="mt-0.5 truncate whitespace-nowrap text-[10px] font-medium text-slate-400 sm:mt-1 sm:text-[11px]">
                Approved and delivered
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="print:hidden flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="group" aria-label="Analytics period">
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={period === days}
                onClick={() => changePeriod(days)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${period === days ? "bg-teal-800 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {days} days
              </button>
            ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isLoading && analytics && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-slate-500"
            >
              <HeartPulse size={14} className="animate-pulse text-teal-700" aria-hidden="true" />
              Updating
            </span>
          )}
          <button
            type="button"
            onClick={refreshAnalytics}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoading
              ? <HeartPulse size={15} className="animate-pulse" aria-hidden="true" />
              : <RefreshCw size={15} />}
            Refresh
          </button>
          <button
            type="button"
            onClick={downloadSummary}
            disabled={!analytics || isLoading}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-800 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-900 disabled:opacity-50"
          >
            <Download size={15} aria-hidden="true" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!analytics || isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer size={15} aria-hidden="true" />
            Print / Save as PDF
          </button>
        </div>
      </div>

      {error && analytics && (
        <div role="alert" className="print:hidden flex items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <span className="flex items-center gap-2"><AlertCircle size={17} />{error}</span>
          <button type="button" onClick={refreshAnalytics} className="font-bold underline">Retry</button>
        </div>
      )}

      {isLoading && !analytics ? (
        <div role="status" className="flex min-h-64 items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 shadow-sm">
          <HeartPulse className="animate-pulse text-teal-700" size={20} aria-hidden="true" />
          Loading your laboratory analytics…
        </div>
      ) : analytics ? (
        <>
          <section aria-label="Live operations" aria-busy={isLoading} className="print:hidden grid gap-4 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Active queue</p><p className="mt-1 text-2xl font-black text-slate-950">{metric?.active_queue ?? 0}</p></div>
              <div className="rounded-xl bg-indigo-50 p-3 text-indigo-700"><FlaskConical size={20} /></div>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Ready · pending settlement</p><p className="mt-1 text-2xl font-black text-slate-950">{metric?.ready_queue ?? 0}</p></div>
              <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><Clock3 size={20} /></div>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Average turnaround</p><p className="mt-1 text-2xl font-black text-slate-950">{metric?.average_turnaround_hours == null ? "—" : `${metric.average_turnaround_hours}h`}</p></div>
              <div className="rounded-xl bg-teal-50 p-3 text-teal-700"><CalendarDays size={20} /></div>
            </div>
          </section>

          <section aria-label="Financial summary" className="print:hidden grid gap-4 sm:grid-cols-2">
            <MetricCard title="Payments collected" value={currency(metric?.payments_collected ?? 0)} caption="Recorded collections only; older payments are not backfilled" icon={Banknote} tone="emerald" />
            <MetricCard title="Outstanding balance" value={currency(metric?.outstanding_balance ?? 0)} caption="Across all open, non-cancelled intakes" icon={ArrowDownRight} tone="amber" />
          </section>

          <section aria-label="Financial analytics" className="print:hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-extrabold text-slate-950">Financial analytics</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Daily recorded collections · {formatDay(analytics.start_date, { day: "numeric", month: "short" })} – {formatDay(analytics.end_date, { day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>
              <p className="text-sm font-bold text-emerald-800">
                {currency(metric?.payments_collected ?? 0)} collected
              </p>
            </div>
            {analytics.daily_activity.length === 0 || analytics.daily_activity.every((day) => Number(day.payments_collected) <= 0) ? (
              <EmptyChart message="No recorded collections in this period yet." />
            ) : (
              <div className="mt-5 overflow-x-auto pb-2">
                <div
                  role="img"
                  aria-label={`Daily recorded collections from ${analytics.start_date} to ${analytics.end_date}`}
                  className="flex h-40 min-w-[560px] items-end gap-1 border-b border-slate-100 px-1"
                >
                  {analytics.daily_activity.map((day, index) => {
                    const amount = Number(day.payments_collected);
                    const showLabel = index === 0 || index === analytics.daily_activity.length - 1 || index === Math.floor(analytics.daily_activity.length / 2);
                    return (
                      <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                        <span
                          title={`${formatDay(day.date, { day: "numeric", month: "short" })}: ${currency(amount)}`}
                          className="w-full max-w-3 rounded-t bg-emerald-500"
                          style={{ height: amount > 0 ? `${Math.max(8, amount / maxCollections * 100)}%` : 0 }}
                        />
                        <span className="mt-2 h-4 text-[9px] font-medium text-slate-400">
                          {showLabel ? formatDay(day.date, { day: "numeric", month: "short" }) : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400">
              Only payments recorded in the payment history are included. This view contains aggregate data only.
            </p>
          </section>

          <section className="print:hidden grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
            <article className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-extrabold text-slate-950">Daily activity</h2>
                  <p className="mt-1 text-xs text-slate-500">{formatDay(analytics.start_date, { day: "numeric", month: "short" })} – {formatDay(analytics.end_date, { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <div className="flex gap-4 text-[11px] font-semibold text-slate-600">
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-teal-600" />Intakes</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />Released</span>
                </div>
              </div>
              {analytics.daily_activity.length === 0 || analytics.daily_activity.every((day) => !day.intake_count && !day.reports_released) ? (
                <EmptyChart message="No intake or release activity in this period yet." />
              ) : (
                <div className="mt-6 overflow-x-auto pb-2">
                  <div className="flex h-44 min-w-[560px] items-end gap-1 border-b border-slate-100 px-1">
                    {analytics.daily_activity.map((day, index) => {
                      const showLabel = index === 0 || index === analytics.daily_activity.length - 1 || index === Math.floor(analytics.daily_activity.length / 2);
                      return (
                        <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                          <div className="flex h-32 w-full items-end justify-center gap-0.5">
                            <span title={`${day.intake_count} intakes`} className="w-1/3 max-w-3 rounded-t bg-teal-600" style={{ height: `${day.intake_count ? Math.max(8, day.intake_count / maxActivity * 100) : 0}%` }} />
                            <span title={`${day.reports_released} reports released`} className="w-1/3 max-w-3 rounded-t bg-indigo-500" style={{ height: `${day.reports_released ? Math.max(8, day.reports_released / maxActivity * 100) : 0}%` }} />
                          </div>
                          <span className="mt-2 h-4 text-[9px] font-medium text-slate-400">{showLabel ? formatDay(day.date, { day: "numeric", month: "short" }) : ""}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <p className="mt-3 text-[11px] text-slate-400">Collections include only payments recorded in the payment history.</p>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between">
                <div><h2 className="font-extrabold text-slate-950">LabFlow status</h2><p className="mt-1 text-xs text-slate-500">Current active specimens</p></div>
                <Link href="/intakes" aria-label="Open patient intake queue" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-teal-800"><ArrowUpRight size={17} /></Link>
              </div>
              <div className="mt-5 space-y-3">
                {analytics.workflow.map((item) => (
                  <div key={item.status}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600">{statusNames[item.status]}</span><span className="font-bold tabular-nums text-slate-900">{item.count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${item.status === "ready" ? "bg-amber-500" : "bg-teal-600"}`} style={{ width: `${item.count ? Math.max(4, item.count / maxWorkflow * 100) : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="print:hidden grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
            <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-extrabold text-slate-950">Top ordered tests</h2>
              <p className="mt-1 text-xs text-slate-500">Most requested during this period</p>
              {analytics.top_tests.length === 0 ? <EmptyChart message="Test data will appear as new intakes are registered." /> : (
                <div className="mt-5 space-y-4">
                  {analytics.top_tests.map((test) => (
                    <div key={test.name}>
                      <div className="mb-1.5 flex justify-between gap-3 text-xs"><span className="truncate font-semibold text-slate-700">{test.name}</span><span className="font-bold text-slate-900">{test.count}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-teal-700 to-cyan-500" style={{ width: `${Math.max(5, test.count / maxTest * 100)}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
                <div><h2 className="font-extrabold text-slate-950">Recent intakes</h2><p className="mt-1 text-xs text-slate-500">Latest registrations in the selected period</p></div>
                <Link href="/intakes" className="inline-flex items-center gap-1 text-xs font-bold text-teal-800 hover:text-teal-950">Open queue <ArrowRight size={14} /></Link>
              </div>
              {analytics.recent_intakes.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">No recent intakes in this period.</div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {analytics.recent_intakes.map((intake) => (
                    <li key={intake.id} className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{intake.patient_name}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">{intake.accession_number} · {formatDay(intake.intake_date.slice(0, 10), { day: "numeric", month: "short" })}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${intake.status === "ready" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{statusNames[intake.status]}</span>
                        <p className={`mt-1 text-[10px] font-semibold ${intake.balance_due > 0 ? "text-amber-700" : "text-emerald-700"}`}>{intake.balance_due > 0 ? `${currency(intake.balance_due)} due` : intake.payment_status}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>
          <section aria-label="Printable lab summary" className="hidden print:block">
            <h1 className="text-2xl font-bold text-slate-950">PulseLIMS laboratory summary</h1>
            <p className="mt-1 text-sm text-slate-600">
              {analytics.period_days}-day period · {analytics.start_date} through {analytics.end_date}
            </p>
            <table className="mt-6 w-full border-collapse text-sm">
              <tbody>
                <tr><th colSpan={2} className="border border-slate-300 bg-slate-100 p-2 text-left">Operational summary</th></tr>
                <tr><td className="border border-slate-300 p-2">New intakes</td><td className="border border-slate-300 p-2">{metric?.intakes_registered ?? 0}</td></tr>
                <tr><td className="border border-slate-300 p-2">Reports released</td><td className="border border-slate-300 p-2">{metric?.reports_released ?? 0}</td></tr>
                <tr><td className="border border-slate-300 p-2">Active queue</td><td className="border border-slate-300 p-2">{metric?.active_queue ?? 0}</td></tr>
                <tr><td className="border border-slate-300 p-2">Ready queue</td><td className="border border-slate-300 p-2">{metric?.ready_queue ?? 0}</td></tr>
                <tr><td className="border border-slate-300 p-2">Average turnaround (hours)</td><td className="border border-slate-300 p-2">{metric?.average_turnaround_hours ?? "Unavailable"}</td></tr>
                <tr><th colSpan={2} className="border border-slate-300 bg-slate-100 p-2 text-left">Financial summary (INR)</th></tr>
                <tr><td className="border border-slate-300 p-2">Payments collected</td><td className="border border-slate-300 p-2">{currency(metric?.payments_collected ?? 0)}</td></tr>
                <tr><td className="border border-slate-300 p-2">Outstanding balance</td><td className="border border-slate-300 p-2">{currency(metric?.outstanding_balance ?? 0)}</td></tr>
              </tbody>
            </table>
            <h2 className="mt-6 font-bold text-slate-950">Daily aggregates</h2>
            <table className="mt-2 w-full border-collapse text-xs">
              <thead><tr>{["Date", "Collections (INR)", "New intakes", "Reports released"].map((heading) => <th key={heading} className="border border-slate-300 bg-slate-100 p-2 text-left">{heading}</th>)}</tr></thead>
              <tbody>{analytics.daily_activity.map((day) => (
                <tr key={day.date}>
                  <td className="border border-slate-300 p-2">{day.date}</td>
                  <td className="border border-slate-300 p-2">{currency(day.payments_collected)}</td>
                  <td className="border border-slate-300 p-2">{day.intake_count}</td>
                  <td className="border border-slate-300 p-2">{day.reports_released}</td>
                </tr>
              ))}</tbody>
            </table>
            <p className="mt-4 text-xs text-slate-500">Aggregate laboratory metrics only. No patient-identifying details are included.</p>
          </section>
        </>
      ) : (
        <div role={error ? "alert" : "status"} className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Activity size={24} className="mx-auto text-slate-400" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            {error || "Analytics are not available right now."}
          </p>
          {error && (
            <button
              type="button"
              onClick={refreshAnalytics}
              className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-teal-800 px-4 py-2 text-sm font-bold text-white transition hover:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
            >
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({
  title,
  value,
  caption,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string | number;
  caption: string;
  icon: typeof Users;
  tone: "teal" | "blue" | "emerald" | "amber";
}) {
  const tones = {
    teal: "bg-teal-50 text-teal-800 ring-teal-100",
    blue: "bg-indigo-50 text-indigo-800 ring-indigo-100",
    emerald: "bg-emerald-50 text-emerald-800 ring-emerald-100",
    amber: "bg-amber-50 text-amber-800 ring-amber-100",
  };
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 break-words text-2xl font-black tracking-tight text-slate-950">{value}</p>
        </div>
        <span className={`rounded-xl p-3 ring-1 ${tones[tone]}`}><Icon size={20} /></span>
      </div>
      <p className="mt-3 text-[11px] text-slate-500">{caption}</p>
    </article>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="mt-5 flex min-h-28 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
      <Activity size={19} className="text-slate-400" />
      <p className="mt-2 text-xs text-slate-500">{message}</p>
    </div>
  );
}
