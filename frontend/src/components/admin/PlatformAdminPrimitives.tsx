import {
  Activity,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

type ActivityEntry = {
  id: string;
  source: "platform_admin" | "lab_access" | "report" | "specimen";
  action: string;
  target_type: string;
  target_id: string | null;
  created_at: string;
  actor_name: string | null;
  lab_name: string | null;
  from_status: string | null;
  to_status: string | null;
};

type ReportStatus = "draft" | "reviewed" | "approved" | "released";

export type AnalyticsPoint = {
  date: string;
  label: string;
  users: number;
  labs: number;
  reports: number;
  subscriptions: number;
  paid_payments: number;
  revenue_collected: number;
};

type AnalyticsSeriesKey = "users" | "labs" | "reports" | "subscriptions" | "revenue_collected";

type AnalyticsSeries = {
  key: AnalyticsSeriesKey;
  label: string;
  color: string;
};

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

export function MetricCard({
  title,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string | number;
  detail: string;
  icon: typeof Activity;
  tone: "teal" | "blue" | "amber" | "violet";
}) {
  const tones = {
    teal: "bg-teal-50 text-teal-800 ring-teal-100",
    blue: "bg-blue-50 text-blue-800 ring-blue-100",
    amber: "bg-amber-50 text-amber-800 ring-amber-100",
    violet: "bg-violet-50 text-violet-800 ring-violet-100",
  };
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">{value.toLocaleString()}</p>
        </div>
        <span className={`rounded-xl p-3 ring-1 ${tones[tone]}`}><Icon size={20} aria-hidden="true" /></span>
      </div>
      <p className="mt-3 text-xs text-slate-500">{detail}</p>
    </article>
  );
}

export function AnalyticsTrendChart({
  title,
  description,
  points,
  series,
}: {
  title: string;
  description: string;
  points: AnalyticsPoint[];
  series: AnalyticsSeries[];
}) {
  const chartWidth = 720;
  const chartHeight = 160;
  const baseline = 142;
  const maxValue = Math.max(1, ...points.flatMap((point) => series.map(({ key }) => point[key])));
  const groupWidth = chartWidth / Math.max(points.length, 1);
  const barWidth = Math.max(1, groupWidth * 0.66 / series.length);
  const labelIndexes = new Set(
    Array.from({ length: Math.min(points.length, 5) }, (_, index) =>
      Math.round(index * (points.length - 1) / Math.max(1, Math.min(points.length, 5) - 1)),
    ),
  );

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h3 className="font-extrabold text-slate-950">{title}</h3>
        <p className="mt-1 text-xs text-slate-500">{description}</p>
      </div>
      <div className="mt-5">
        <svg
          className="h-40 w-full overflow-visible"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label={`${title} trend chart`}
          preserveAspectRatio="none"
        >
          <line x1="0" x2={chartWidth} y1={baseline} y2={baseline} stroke="#e2e8f0" strokeWidth="1" />
          {points.map((point, pointIndex) =>
            series.map((item, seriesIndex) => {
              const value = point[item.key];
              const height = value > 0 ? Math.max(2, (value / maxValue) * 124) : 0;
              const x = pointIndex * groupWidth + groupWidth * 0.17 + seriesIndex * barWidth;
              return (
                <rect
                  key={`${point.date}-${item.key}`}
                  x={x}
                  y={baseline - height}
                  width={barWidth}
                  height={height}
                  rx="2"
                  fill={item.color}
                >
                  <title>{`${point.label}: ${item.label} ${item.key === "revenue_collected" ? formatCurrency(value) : value.toLocaleString()}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
        <div className="flex justify-between text-[10px] text-slate-400" aria-hidden="true">
          {points.map((point, index) => labelIndexes.has(index) ? <span key={point.date}>{point.label}</span> : null)}
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        {series.map((item) => (
          <li key={item.key} className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>
    </article>
  );
}

export function StatusBadge({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean;
  activeLabel: string;
  inactiveLabel: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${
      active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
    }`}>
      {active ? <CheckCircle2 size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const classes = {
    draft: "bg-slate-100 text-slate-700",
    reviewed: "bg-violet-50 text-violet-800",
    approved: "bg-blue-50 text-blue-800",
    released: "bg-emerald-50 text-emerald-800",
  };
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${classes[status]}`}>{status}</span>;
}

export function ActivityRow({ entry }: { entry: ActivityEntry }) {
  return (
    <li className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          {entry.source === "report"
            ? <ClipboardList size={15} aria-hidden="true" />
            : entry.source === "specimen"
              ? <FlaskConical size={15} aria-hidden="true" />
              : entry.source === "lab_access"
                ? <Users size={15} aria-hidden="true" />
                : <ShieldCheck size={15} aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold capitalize text-slate-900">{entry.action.replaceAll("_", " ")}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {entry.lab_name || entry.source.replaceAll("_", " ")}
            {entry.actor_name ? ` · ${entry.actor_name}` : ""}
          </p>
          {entry.from_status || entry.to_status ? (
            <p className="mt-1 text-[11px] text-slate-600">
              {entry.from_status || "—"} → {entry.to_status || "—"}
            </p>
          ) : null}
        </div>
      </div>
      <time dateTime={entry.created_at} className="shrink-0 pl-11 text-[11px] text-slate-500 sm:pl-0">
        {formatDate(entry.created_at)}
      </time>
    </li>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="px-6 py-10 text-center">
      <Activity size={24} className="mx-auto text-slate-300" aria-hidden="true" />
      <p className="mt-3 text-sm font-bold text-slate-800">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}
