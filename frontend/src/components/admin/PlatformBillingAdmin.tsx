"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Download,
  FlaskConical,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  ActivityRow,
  AnalyticsPoint,
  AnalyticsTrendChart,
  EmptyState,
  formatCurrency,
  formatDate,
  MetricCard,
  ReportStatusBadge,
  StatusBadge,
} from "./PlatformAdminPrimitives";
import PlatformMasterCatalog from "./PlatformMasterCatalog";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1",
  timeout: 15000,
});

type Plan = {
  id: string;
  code: string;
  name: string;
  description: string;
  monthly_price: string;
  yearly_price: string;
  features: string[];
  is_active: boolean;
};

type Coupon = {
  id: string;
  code: string;
  discount_type: "percent" | "flat";
  discount_value: string;
  plan_id: string | null;
  max_redemptions: number | null;
  redemption_count: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
};

type Subscription = {
  id: string;
  lab_id: string;
  lab_name: string | null;
  plan_id: string;
  plan_name: string;
  status: string;
  payment_status: string;
  billing_interval: "monthly" | "yearly";
  amount_due: string;
  coupon_code: string | null;
  payment_reference: string | null;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
};

type AuditEntry = {
  id: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
};

type AdminTab = "overview" | "analytics" | "users" | "labs" | "catalog" | "reports" | "activity" | "billing";
type BillingTab = "subscriptions" | "plans" | "coupons" | "audit";
type AnalyticsPeriod = 30 | 90 | 365;

type AdminPage<T> = {
  items: T[];
  total: number;
  page: number;
  page_size: number;
};

type PlatformOverview = {
  current_admin_id: string;
  users_total: number;
  users_active: number;
  labs_total: number;
  labs_active: number;
  reports_total: number;
  reports_pending: number;
  subscriptions_pending: number;
  recent_activity: ActivityEntry[];
};

type PlatformAnalyticsSummary = {
  users_total: number;
  users_active: number;
  new_users: number;
  labs_total: number;
  labs_active: number;
  new_labs: number;
  report_versions: number;
  new_subscriptions: number;
  paid_subscription_payments: number;
  revenue_collected: number;
  pending_subscriptions: number;
  pending_revenue: number;
  active_paid_subscriptions: number;
  estimated_monthly_recurring_revenue: number;
};

type PlatformAnalytics = {
  period_days: AnalyticsPeriod;
  generated_at: string;
  summary: PlatformAnalyticsSummary;
  series: AnalyticsPoint[];
};

type AdminUser = {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  is_verified: boolean;
  is_platform_admin: boolean;
  created_at: string;
};

type AdminLab = {
  id: string;
  name: string;
  license_number: string | null;
  support_email: string;
  is_active: boolean;
  created_at: string;
  owner_name: string;
  owner_email: string;
  active_members: number;
  intake_count: number;
};

type AdminReport = {
  id: string;
  lab_id: string;
  lab_name: string;
  version_number: number;
  status: "draft" | "reviewed" | "approved" | "released";
  is_amended: boolean;
  created_at: string;
  updated_at: string | null;
  released_at: string | null;
  updated_by: string | null;
};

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

const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100";
const buttonClass = "inline-flex min-h-10 items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50";
const PAGE_SIZE = 25;

const adminTabs: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "analytics", label: "Analytics", icon: TrendingUp },
  { id: "users", label: "Users", icon: Users },
  { id: "labs", label: "Labs", icon: FlaskConical },
  { id: "catalog", label: "Master catalog", icon: ClipboardList },
  { id: "reports", label: "Reports", icon: ClipboardList },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "billing", label: "Billing", icon: CreditCard },
];

function downloadAnalyticsCsv(data: PlatformAnalytics) {
  const { summary } = data;
  const rows: (string | number)[][] = [
    ["PulseLIMS platform analytics"],
    ["Period (days)", data.period_days],
    ["Generated at (UTC)", data.generated_at],
    [],
    ["Metric", "Value"],
    ["Total users", summary.users_total],
    ["Active users", summary.users_active],
    ["New users in period", summary.new_users],
    ["Total laboratories", summary.labs_total],
    ["Active laboratories", summary.labs_active],
    ["New laboratories in period", summary.new_labs],
    ["Report versions in period", summary.report_versions],
    ["New subscriptions in period", summary.new_subscriptions],
    ["Verified subscription payments in period", summary.paid_subscription_payments],
    ["Verified subscription collections in period (INR)", summary.revenue_collected],
    ["Pending subscriptions", summary.pending_subscriptions],
    ["Pending subscription value (INR)", summary.pending_revenue],
    ["Active paid subscriptions", summary.active_paid_subscriptions],
    ["Estimated monthly recurring revenue (INR)", summary.estimated_monthly_recurring_revenue],
    [],
    ["Date", "New users", "New laboratories", "Report versions", "Subscription requests", "Verified payments", "Collections (INR)"],
    ...data.series.map((point) => [
      point.date,
      point.users,
      point.labs,
      point.reports,
      point.subscriptions,
      point.paid_payments,
      point.revenue_collected,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `pulselims-platform-analytics-${data.period_days}-days-${data.generated_at.slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function getApiErrorMessage(reason: unknown, fallback: string) {
  if (!axios.isAxiosError(reason)) return fallback;
  const detail = reason.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (typeof item === "object" && item !== null && "msg" in item ? String(item.msg) : ""))
      .filter(Boolean);
    if (messages.length) return messages.join("; ");
  }
  return fallback;
}

function normalizePlanCode(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/^[^a-z0-9]+/, "");
}

export default function PlatformBillingAdmin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [billingTab, setBillingTab] = useState<BillingTab>("subscriptions");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [users, setUsers] = useState<AdminPage<AdminUser> | null>(null);
  const [labs, setLabs] = useState<AdminPage<AdminLab> | null>(null);
  const [reports, setReports] = useState<AdminPage<AdminReport> | null>(null);
  const [activity, setActivity] = useState<AdminPage<ActivityEntry> | null>(null);
  const [analytics, setAnalytics] = useState<PlatformAnalytics | null>(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>(30);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [reportFilter, setReportFilter] = useState("all");
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    kind: "user" | "lab";
    id: string;
    name: string;
    is_active: boolean;
  } | null>(null);
  const requestSequence = useRef(0);
  const analyticsRequestSequence = useRef(0);
  const [planForm, setPlanForm] = useState({
    code: "", name: "", description: "", monthly_price: "0", yearly_price: "0", features: "",
  });
  const [editingPlanId, setEditingPlanId] = useState("");
  const [editingPlanActive, setEditingPlanActive] = useState(true);
  const [couponForm, setCouponForm] = useState({
    code: "", discount_type: "percent" as "percent" | "flat", discount_value: "", max_redemptions: "",
    plan_id: "", starts_at: "", ends_at: "",
  });
  const [editingCouponId, setEditingCouponId] = useState("");
  const [editingCouponActive, setEditingCouponActive] = useState(true);

  const request = useCallback(async <T,>(
    url: string,
    method: "get" | "post" | "put" | "patch",
    data?: unknown,
    params?: Record<string, string | number | boolean>,
  ) => {
    const response = await api.request<T>({
      url,
      method,
      data,
      params,
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    });
    return response.data;
  }, [accessToken]);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setBusy(true);
    try {
      const [nextPlans, nextCoupons, nextSubscriptions, nextAudit] = await Promise.all([
        request<Plan[]>("/platform-admin/plans", "get"),
        request<Coupon[]>("/platform-admin/coupons", "get"),
        request<Subscription[]>("/platform-admin/subscriptions", "get"),
        request<AuditEntry[]>("/platform-admin/audit", "get"),
      ]);
      setPlans(nextPlans);
      setCoupons(nextCoupons);
      setSubscriptions(nextSubscriptions);
      setAudit(nextAudit);
    } catch (reason) {
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Unable to load platform billing records.")
        : "Unable to load platform billing records.");
    } finally {
      setBusy(false);
    }
  }, [accessToken, request]);

  const loadSection = useCallback(async () => {
    if (!accessToken || tab === "billing" || tab === "analytics" || tab === "catalog") return;
    const sequence = ++requestSequence.current;
    const params: Record<string, string | number | boolean> = {
      page,
      page_size: PAGE_SIZE,
    };
    if (debouncedSearch) params.q = debouncedSearch;
    if (tab === "users" || tab === "labs") {
      if (statusFilter !== "all") params.is_active = statusFilter === "active";
    }
    if (tab === "reports" && reportFilter !== "all") params.report_status = reportFilter;
    if (tab === "activity") params.page_size = 50;

    setBusy(true);
    setError("");
    try {
      if (tab === "overview") {
        const result = await request<PlatformOverview>("/platform-admin/overview", "get");
        if (sequence === requestSequence.current) setOverview(result);
      } else if (tab === "users") {
        const result = await request<AdminPage<AdminUser>>("/platform-admin/users", "get", undefined, params);
        if (sequence === requestSequence.current) setUsers(result);
      } else if (tab === "labs") {
        const result = await request<AdminPage<AdminLab>>("/platform-admin/labs", "get", undefined, params);
        if (sequence === requestSequence.current) setLabs(result);
      } else if (tab === "reports") {
        const result = await request<AdminPage<AdminReport>>("/platform-admin/reports", "get", undefined, params);
        if (sequence === requestSequence.current) setReports(result);
      } else {
        const result = await request<AdminPage<ActivityEntry>>("/platform-admin/activity", "get", undefined, params);
        if (sequence === requestSequence.current) setActivity(result);
      }
    } catch (reason) {
      if (sequence !== requestSequence.current) return;
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Unable to load platform records.")
        : "Unable to load platform records.");
    } finally {
      if (sequence === requestSequence.current) setBusy(false);
    }
  }, [accessToken, tab, page, debouncedSearch, statusFilter, reportFilter, request]);

  const loadAnalytics = useCallback(async () => {
    if (!accessToken) return;
    const sequence = ++analyticsRequestSequence.current;
    setBusy(true);
    setError("");
    try {
      const result = await request<PlatformAnalytics>(
        "/platform-admin/analytics",
        "get",
        undefined,
        { period_days: analyticsPeriod },
      );
      if (sequence === analyticsRequestSequence.current) setAnalytics(result);
    } catch (reason) {
      if (sequence !== analyticsRequestSequence.current) return;
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Unable to load platform analytics.")
        : "Unable to load platform analytics.");
    } finally {
      if (sequence === analyticsRequestSequence.current) setBusy(false);
    }
  }, [accessToken, analyticsPeriod, request]);

  useEffect(() => {
    if (!accessToken || tab !== "billing") return;
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [accessToken, tab, loadData]);

  useEffect(() => {
    if (!accessToken || tab !== "analytics") return;
    const timer = window.setTimeout(() => void loadAnalytics(), 0);
    return () => {
      window.clearTimeout(timer);
      analyticsRequestSequence.current += 1;
    };
  }, [accessToken, tab, loadAnalytics]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (tab === "billing" || tab === "analytics" || tab === "catalog") return;
    const timer = window.setTimeout(() => void loadSection(), 0);
    return () => {
      window.clearTimeout(timer);
      requestSequence.current += 1;
    };
  }, [loadSection, tab]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api.post<{ verification_token: string }>("/platform-admin/auth/login/start", { email, password });
      setVerificationToken(result.data.verification_token);
      setNotice("Enter the one-time code sent to your administrator email.");
    } catch (reason) {
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Administrator sign-in failed.")
        : "Administrator sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api.post<{ access_token: string }>("/platform-admin/auth/login/verify", {
        email,
        otp,
        verification_token: verificationToken,
      });
      setAccessToken(result.data.access_token);
      setPassword("");
      setOtp("");
      setVerificationToken("");
      setNotice("Administrator session is active for 15 minutes. Session tokens are kept in memory only.");
    } catch (reason) {
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Code verification failed.")
        : "Code verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const features = planForm.features.split("\n").map((feature) => feature.trim()).filter(Boolean);
    if (features.length > 20) {
      setError("A pricing plan can include at most 20 features.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(editingPlanId ? `/platform-admin/plans/${editingPlanId}` : "/platform-admin/plans", editingPlanId ? "put" : "post", {
        ...planForm,
        code: normalizePlanCode(planForm.code),
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        features,
        monthly_price: Number(planForm.monthly_price),
        yearly_price: Number(planForm.yearly_price),
        is_active: editingPlanId ? editingPlanActive : true,
      });
      setPlanForm({ code: "", name: "", description: "", monthly_price: "0", yearly_price: "0", features: "" });
      setNotice(editingPlanId ? "Plan updated. Existing subscription requests retain their original price." : "Plan created and published to the public pricing page.");
      setEditingPlanId("");
      setEditingPlanActive(true);
      await loadData();
    } catch (reason) {
      setError(getApiErrorMessage(reason, editingPlanId ? "Could not update plan." : "Could not create plan."));
    } finally {
      setBusy(false);
    }
  }

  async function setPlanActive(plan: Plan, is_active: boolean) {
    setBusy(true);
    try {
      await request(`/platform-admin/plans/${plan.id}`, "put", { ...plan, is_active });
      setNotice(`Plan ${is_active ? "published" : "unpublished"}.`);
      await loadData();
    } catch (reason) {
      setError(axios.isAxiosError(reason) ? String(reason.response?.data?.detail || "Could not update plan.") : "Could not update plan.");
      setBusy(false);
    }
  }

  async function createCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await request(editingCouponId ? `/platform-admin/coupons/${editingCouponId}` : "/platform-admin/coupons", editingCouponId ? "put" : "post", {
        ...couponForm,
        discount_value: Number(couponForm.discount_value),
        max_redemptions: couponForm.max_redemptions ? Number(couponForm.max_redemptions) : null,
        plan_id: couponForm.plan_id || null,
        starts_at: couponForm.starts_at ? new Date(couponForm.starts_at).toISOString() : null,
        ends_at: couponForm.ends_at ? new Date(couponForm.ends_at).toISOString() : null,
        is_active: editingCouponId ? editingCouponActive : true,
      });
      setCouponForm({ code: "", discount_type: "percent", discount_value: "", max_redemptions: "", plan_id: "", starts_at: "", ends_at: "" });
      setNotice(editingCouponId ? "Coupon updated." : "Coupon created.");
      setEditingCouponId("");
      setEditingCouponActive(true);
      await loadData();
    } catch (reason) {
      setError(axios.isAxiosError(reason) ? String(reason.response?.data?.detail || "Could not create coupon.") : "Could not create coupon.");
    }
  }

  async function setCouponActive(coupon: Coupon, is_active: boolean) {
    setBusy(true);
    try {
      await request(`/platform-admin/coupons/${coupon.id}`, "put", {
        ...coupon,
        is_active,
        starts_at: coupon.starts_at,
        ends_at: coupon.ends_at,
      });
      setNotice(`Coupon ${is_active ? "enabled" : "disabled"}.`);
      await loadData();
    } catch (reason) {
      setError(axios.isAxiosError(reason) ? String(reason.response?.data?.detail || "Could not update coupon.") : "Could not update coupon.");
      setBusy(false);
    }
  }

  async function activateSubscription(item: Subscription) {
    const start = new Date();
    const end = new Date(start);
    if (item.billing_interval === "yearly") end.setFullYear(end.getFullYear() + 1);
    else end.setMonth(end.getMonth() + 1);
    const payment_reference = window.prompt("Enter the verified payment reference, or WAIVE: followed by the approved waiver reason:");
    if (!payment_reference?.trim()) return;
    try {
      await request(`/platform-admin/subscriptions/${item.id}`, "patch", {
        status: "active",
        payment_status: payment_reference.trim().toUpperCase().startsWith("WAIVE:") ? "waived" : "paid",
        payment_reference: payment_reference.trim(),
        period_start: start.toISOString(),
        period_end: end.toISOString(),
      });
      setNotice("Payment recorded and subscription activated.");
      await loadData();
    } catch (reason) {
      setError(axios.isAxiosError(reason) ? String(reason.response?.data?.detail || "Could not activate subscription.") : "Could not activate subscription.");
    }
  }

  async function changeSubscriptionStatus(item: Subscription, status: "past_due" | "cancelled") {
    if (!window.confirm(`Set this subscription to ${status.replace("_", " ")}?`)) return;
    try {
      await request(`/platform-admin/subscriptions/${item.id}`, "patch", {
        status,
        payment_status: item.payment_status,
        payment_reference: item.payment_reference,
        period_start: item.period_start,
        period_end: item.period_end,
      });
      setNotice(`Subscription marked ${status.replace("_", " ")}.`);
      await loadData();
    } catch (reason) {
      setError(axios.isAxiosError(reason) ? String(reason.response?.data?.detail || "Could not update subscription.") : "Could not update subscription.");
    }
  }

  async function applyStatusChange() {
    if (!pendingStatusChange) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(
        `/platform-admin/${pendingStatusChange.kind}s/${pendingStatusChange.id}/status`,
        "patch",
        { is_active: pendingStatusChange.is_active },
      );
      setNotice(
        `${pendingStatusChange.kind === "user" ? "User" : "Laboratory"} ${pendingStatusChange.is_active ? "activated" : "suspended"} successfully.`,
      );
      setPendingStatusChange(null);
      await loadSection();
    } catch (reason) {
      setError(axios.isAxiosError(reason)
        ? String(reason.response?.data?.detail || "Could not update status.")
        : "Could not update status.");
    } finally {
      setBusy(false);
    }
  }

  function changeTab(nextTab: AdminTab) {
    setTab(nextTab);
    setPage(1);
    setSearch("");
    setStatusFilter("all");
    setReportFilter("all");
    setError("");
    setNotice("");
  }

  function signOut() {
    setAccessToken("");
    setPlans([]);
    setCoupons([]);
    setSubscriptions([]);
    setAudit([]);
    setOverview(null);
    setUsers(null);
    setLabs(null);
    setReports(null);
    setActivity(null);
    setAnalytics(null);
    setPendingStatusChange(null);
    setNotice("");
  }

  function renderPagination(total: number, pageSize = PAGE_SIZE) {
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
        <p className="text-xs text-slate-500">
          {total.toLocaleString()} records · Page {page} of {pageCount}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || busy}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            <ChevronLeft size={14} /> Previous
          </button>
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
            disabled={page >= pageCount || busy}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  if (!accessToken) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
        <form onSubmit={verificationToken ? handleVerify : handleLogin} className="w-full max-w-md rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-9">
          <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-800">
            {verificationToken ? <ShieldCheck size={24} /> : <LockKeyhole size={24} />}
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">Local platform console</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">Platform administration</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Privileged access is protected by password, email verification, and a short-lived session. This console is not enabled in production builds.
          </p>
          {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
          {notice && <p role="status" className="mt-5 rounded-xl bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>}
          {!verificationToken ? (
            <div className="mt-6 space-y-4">
              <label className="block text-sm font-semibold text-slate-700">Administrator email<input required type="email" autoComplete="username" className={`${inputClass} mt-1.5`} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <label className="block text-sm font-semibold text-slate-700">Password<input required type="password" autoComplete="current-password" className={`${inputClass} mt-1.5`} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
              <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? "Verifying…" : "Continue with email verification"}</button>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <label className="block text-sm font-semibold text-slate-700">6-digit verification code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className={`${inputClass} mt-1.5 tracking-[0.3em]`} value={otp} onChange={(event) => setOtp(event.target.value)} /></label>
              <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? "Verifying…" : "Sign in"}</button>
              <button type="button" className="w-full py-2 text-sm font-semibold text-slate-600 hover:text-slate-950" onClick={() => { setVerificationToken(""); setOtp(""); setNotice(""); }}>Start over</button>
            </div>
          )}
        </form>
      </main>
    );
  }

  const billingTabs: { id: BillingTab; label: string }[] = [
    { id: "subscriptions", label: "Subscriptions" },
    { id: "plans", label: "Plans" },
    { id: "coupons", label: "Coupons" },
    { id: "audit", label: "Billing audit" },
  ];
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-teal-300">
              <ShieldCheck size={22} />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-800">Local platform console</p>
              <h1 className="text-lg font-black tracking-tight sm:text-xl">PulseLIMS control center</h1>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => tab === "billing" ? void loadData() : void loadSection()}
              disabled={busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50"
            >
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} /> Refresh
            </button>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50"
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <section className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">Platform operations</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">Administration overview</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Monitor accounts, laboratories, report workflow, billing, and audited activity across PulseLIMS.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
            <LockKeyhole size={13} /> Protected local console
          </span>
        </section>

        <nav aria-label="Platform administration sections" className="mb-6 flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {adminTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => changeTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition sm:px-4 ${
                tab === id ? "bg-slate-950 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </nav>

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>}
        {busy && <p role="status" className="mb-4 text-sm font-medium text-slate-500">Loading platform records…</p>}

        {tab === "overview" && overview && (
          <section aria-label="Platform overview" className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard title="Users" value={overview.users_total} detail={`${overview.users_active} active accounts`} icon={Users} tone="teal" />
              <MetricCard title="Laboratories" value={overview.labs_total} detail={`${overview.labs_active} active workspaces`} icon={FlaskConical} tone="blue" />
              <MetricCard title="Open report workflow" value={overview.reports_pending} detail={`${overview.reports_total} report versions tracked`} icon={ClipboardList} tone="amber" />
              <MetricCard title="Pending subscriptions" value={overview.subscriptions_pending} detail="Awaiting verified payment action" icon={CreditCard} tone="violet" />
            </div>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h3 className="font-extrabold text-slate-950">Recent platform activity</h3>
                  <p className="mt-1 text-xs text-slate-500">Administrative, report, specimen, and access events</p>
                </div>
                {overview.recent_activity.length ? (
                  <ul className="divide-y divide-slate-100">
                          {overview.recent_activity.map((entry) => (
                            <ActivityRow key={`${entry.source}-${entry.id}`} entry={entry} />
                          ))}
                  </ul>
                ) : (
                  <EmptyState title="No activity recorded yet" detail="New platform and laboratory events will appear here." />
                )}
              </article>
              <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2 text-teal-800">
                  <LockKeyhole size={17} />
                  <h3 className="font-extrabold text-slate-950">Privacy & control</h3>
                </div>
                <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
                  <li>Report monitoring contains workflow metadata only—no patient details or clinical results.</li>
                  <li>User and laboratory status changes are audited; suspending a user revokes their sessions.</li>
                  <li>Clinical reports remain immutable. No delete, impersonation, or report-edit controls are provided.</li>
                </ul>
              </aside>
            </div>
          </section>
        )}

        {tab === "overview" && !overview && !busy && (
          <EmptyState title="Overview unavailable" detail="Refresh to retry loading platform metrics." />
        )}

        {tab === "analytics" && (
          <section aria-label="Platform analytics" className="space-y-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-950">Platform performance</h3>
                <p className="mt-1 max-w-2xl text-sm text-slate-600">
                  Verified subscription collections, account growth, and operational activity across the platform.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs font-bold text-slate-600">
                  Reporting period
                  <select
                    aria-label="Analytics reporting period"
                    value={analyticsPeriod}
                    onChange={(event) => setAnalyticsPeriod(Number(event.target.value) as AnalyticsPeriod)}
                    className={`${inputClass} mt-1 min-w-36`}
                  >
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                    <option value={365}>Last 365 days</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!analytics || busy}
                  onClick={() => analytics && downloadAnalyticsCsv(analytics)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download size={15} aria-hidden="true" /> Download CSV
                </button>
              </div>
            </div>
            {analytics ? (
              <>
                <p className="text-xs text-slate-500">
                  Updated {formatDate(analytics.generated_at)} · Subscription collections include verified paid events only.
                  Patient billing is excluded; recurring revenue is an estimate based on active paid subscriptions.
                </p>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <MetricCard
                    title="Verified collections"
                    value={formatCurrency(analytics.summary.revenue_collected)}
                    detail={`${analytics.summary.paid_subscription_payments.toLocaleString()} paid subscription events in period`}
                    icon={CreditCard}
                    tone="teal"
                  />
                  <MetricCard
                    title="Pending subscription value"
                    value={formatCurrency(analytics.summary.pending_revenue)}
                    detail={`${analytics.summary.pending_subscriptions.toLocaleString()} subscriptions awaiting payment`}
                    icon={AlertTriangle}
                    tone="amber"
                  />
                  <MetricCard
                    title="Estimated monthly recurring"
                    value={formatCurrency(analytics.summary.estimated_monthly_recurring_revenue)}
                    detail={`${analytics.summary.active_paid_subscriptions.toLocaleString()} active paid subscriptions`}
                    icon={TrendingUp}
                    tone="violet"
                  />
                  <MetricCard
                    title="Users"
                    value={analytics.summary.users_total}
                    detail={`${analytics.summary.users_active.toLocaleString()} active · ${analytics.summary.new_users.toLocaleString()} new in period`}
                    icon={Users}
                    tone="blue"
                  />
                  <MetricCard
                    title="Laboratories"
                    value={analytics.summary.labs_total}
                    detail={`${analytics.summary.labs_active.toLocaleString()} active · ${analytics.summary.new_labs.toLocaleString()} new in period`}
                    icon={FlaskConical}
                    tone="teal"
                  />
                  <MetricCard
                    title="Report versions"
                    value={analytics.summary.report_versions}
                    detail={`Created in period · ${analytics.summary.new_subscriptions.toLocaleString()} subscription requests also tracked`}
                    icon={ClipboardList}
                    tone="amber"
                  />
                </div>
                <div className="grid gap-5 xl:grid-cols-2">
                  <AnalyticsTrendChart
                    title="User and laboratory growth"
                    description="New accounts and workspaces created in the selected period."
                    points={analytics.series}
                    series={[
                      { key: "users", label: "New users", color: "#0f766e" },
                      { key: "labs", label: "New laboratories", color: "#2563eb" },
                    ]}
                  />
                  <AnalyticsTrendChart
                    title="Platform activity"
                    description="Report versions and subscription requests created."
                    points={analytics.series}
                    series={[
                      { key: "reports", label: "Report versions", color: "#7c3aed" },
                      { key: "subscriptions", label: "Subscription requests", color: "#d97706" },
                    ]}
                  />
                  <div className="xl:col-span-2">
                    <AnalyticsTrendChart
                      title="Verified subscription collections"
                      description="Payments recorded as paid in the selected period; pending and waived values are not counted as collections."
                      points={analytics.series}
                      series={[
                        { key: "revenue_collected", label: "Collections (INR)", color: "#0f766e" },
                      ]}
                    />
                  </div>
                </div>
              </>
            ) : !busy ? (
              <EmptyState title="Analytics unavailable" detail="Refresh to retry loading platform performance data." />
            ) : null}
          </section>
        )}

        {tab === "users" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h3 className="font-extrabold text-slate-950">User directory</h3>
                <p className="mt-1 text-xs text-slate-500">Search accounts and manage active access. Passwords and personal clinical data are never shown.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative block min-w-56">
                  <span className="sr-only">Search users</span>
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input aria-label="Search users" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" className={`${inputClass} pl-9`} />
                </label>
                <select aria-label="Filter users by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as typeof statusFilter); setPage(1); }} className={inputClass}>
                  <option value="all">All account states</option><option value="active">Active</option><option value="inactive">Suspended</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                  <tr><th className="px-5 py-3">User</th><th className="px-5 py-3">Verification</th><th className="px-5 py-3">Access</th><th className="px-5 py-3">Created</th><th className="px-5 py-3 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users?.items.map((user) => (
                    <tr key={user.id}>
                      <td className="px-5 py-4"><p className="font-bold text-slate-900">{user.full_name}</p><p className="mt-0.5 text-xs text-slate-500">{user.email}</p>{user.is_platform_admin && <span className="mt-1 inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800">Platform admin</span>}</td>
                      <td className="px-5 py-4"><StatusBadge active={user.is_verified} activeLabel="Verified" inactiveLabel="Unverified" /></td>
                      <td className="px-5 py-4"><StatusBadge active={user.is_active} activeLabel="Active" inactiveLabel="Suspended" /></td>
                      <td className="px-5 py-4 text-xs text-slate-600">{formatDate(user.created_at)}</td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          disabled={busy || user.id === overview?.current_admin_id}
                          title={user.id === overview?.current_admin_id ? "You cannot suspend your current account." : undefined}
                          onClick={() => setPendingStatusChange({ kind: "user", id: user.id, name: user.full_name, is_active: !user.is_active })}
                          className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${user.is_active ? "border-amber-300 text-amber-900 hover:bg-amber-50" : "border-emerald-300 text-emerald-800 hover:bg-emerald-50"}`}
                        >
                          {user.is_active ? "Suspend" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!busy && !users?.items.length && <EmptyState title="No users found" detail="Try a different search or status filter." />}
            </div>
            {users && renderPagination(users.total)}
          </section>
        )}

        {tab === "catalog" && (
          <PlatformMasterCatalog
            accessToken={accessToken}
            onError={setError}
            onNotice={setNotice}
          />
        )}

        {tab === "labs" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h3 className="font-extrabold text-slate-950">Laboratory directory</h3>
                <p className="mt-1 text-xs text-slate-500">Workspace status, owner, active members, and total non-deleted intakes.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative block min-w-56">
                  <span className="sr-only">Search laboratories</span>
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input aria-label="Search laboratories" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Lab, owner, or email" className={`${inputClass} pl-9`} />
                </label>
                <select aria-label="Filter laboratories by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as typeof statusFilter); setPage(1); }} className={inputClass}>
                  <option value="all">All workspace states</option><option value="active">Active</option><option value="inactive">Suspended</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                  <tr><th className="px-5 py-3">Laboratory</th><th className="px-5 py-3">Owner</th><th className="px-5 py-3">Members</th><th className="px-5 py-3">Intakes</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {labs?.items.map((lab) => (
                    <tr key={lab.id}>
                      <td className="px-5 py-4"><p className="font-bold text-slate-900">{lab.name}</p><p className="mt-0.5 text-xs text-slate-500">{lab.license_number || "No license number"}</p></td>
                      <td className="px-5 py-4"><p className="text-xs font-semibold text-slate-800">{lab.owner_name}</p><p className="mt-0.5 text-xs text-slate-500">{lab.owner_email}</p></td>
                      <td className="px-5 py-4 tabular-nums">{lab.active_members}</td>
                      <td className="px-5 py-4 tabular-nums">{lab.intake_count.toLocaleString()}</td>
                      <td className="px-5 py-4"><StatusBadge active={lab.is_active} activeLabel="Active" inactiveLabel="Suspended" /></td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setPendingStatusChange({ kind: "lab", id: lab.id, name: lab.name, is_active: !lab.is_active })}
                          className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-40 ${lab.is_active ? "border-amber-300 text-amber-900 hover:bg-amber-50" : "border-emerald-300 text-emerald-800 hover:bg-emerald-50"}`}
                        >
                          {lab.is_active ? "Suspend workspace" : "Reactivate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!busy && !labs?.items.length && <EmptyState title="No laboratories found" detail="Try a different search or status filter." />}
            </div>
            {labs && renderPagination(labs.total)}
          </section>
        )}

        {tab === "reports" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h3 className="font-extrabold text-slate-950">Report workflow monitor</h3>
                <p className="mt-1 text-xs text-slate-500">Metadata only. Clinical content and patient details are intentionally excluded.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative block min-w-56">
                  <span className="sr-only">Search reports</span>
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input aria-label="Search reports" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Report ID or laboratory" className={`${inputClass} pl-9`} />
                </label>
                <select aria-label="Filter reports by workflow" value={reportFilter} onChange={(event) => { setReportFilter(event.target.value); setPage(1); }} className={inputClass}>
                  <option value="all">All workflow states</option><option value="draft">Draft</option><option value="reviewed">Reviewed</option><option value="approved">Approved</option><option value="released">Released</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                  <tr><th className="px-5 py-3">Report reference</th><th className="px-5 py-3">Laboratory</th><th className="px-5 py-3">Workflow</th><th className="px-5 py-3">Version</th><th className="px-5 py-3">Last updated</th><th className="px-5 py-3">Released</th><th className="px-5 py-3">Updated by</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports?.items.map((report) => (
                    <tr key={report.id}>
                      <td className="px-5 py-4"><span className="font-mono text-xs font-semibold text-slate-800">{report.id.slice(0, 8)}…</span>{report.is_amended && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">Amended</span>}</td>
                      <td className="px-5 py-4 font-semibold text-slate-800">{report.lab_name}</td>
                      <td className="px-5 py-4"><ReportStatusBadge status={report.status} /></td>
                      <td className="px-5 py-4 tabular-nums">v{report.version_number}</td>
                      <td className="px-5 py-4 text-xs text-slate-600">{formatDate(report.updated_at || report.created_at)}</td>
                      <td className="px-5 py-4 text-xs text-slate-600">{formatDate(report.released_at)}</td>
                      <td className="px-5 py-4 text-xs text-slate-600">{report.updated_by || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!busy && !reports?.items.length && <EmptyState title="No reports found" detail="Try a different report ID, lab, or workflow state." />}
            </div>
            {reports && renderPagination(reports.total)}
          </section>
        )}

        {tab === "activity" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-extrabold text-slate-950">Global activity timeline</h3>
                <p className="mt-1 text-xs text-slate-500">Admin actions, lab access changes, report versions, and specimen workflow transitions.</p>
              </div>
              <label className="relative block min-w-56">
                <span className="sr-only">Search activity</span>
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input aria-label="Search activity" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Action, actor, or lab" className={`${inputClass} pl-9`} />
              </label>
            </div>
            <ul className="divide-y divide-slate-100">
              {activity?.items.map((entry) => <ActivityRow key={`${entry.source}-${entry.id}`} entry={entry} />)}
            </ul>
            {!busy && !activity?.items.length && <EmptyState title="No activity found" detail="New events will appear here as work is performed." />}
            {activity && renderPagination(activity.total, 50)}
          </section>
        )}

        {tab === "billing" && (
          <>
            <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <p>Manual billing is enabled: no card collection or automatic recurring charge is performed. Independently verify payment before activating a subscription.</p>
            </div>
            <nav aria-label="Billing administration sections" className="mb-5 flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
              {billingTabs.map(({ id, label }) => (
                <button key={id} type="button" onClick={() => setBillingTab(id)} aria-current={billingTab === id ? "page" : undefined} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold ${billingTab === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white"}`}>
                  {label}
                </button>
              ))}
            </nav>
          </>
        )}

        {tab === "billing" && billingTab === "subscriptions" && (
          <section className="space-y-3">
            {subscriptions.map((item) => (
              <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-bold">{item.lab_name || "LabSpace"} · {item.plan_name}</h2>
                    <p className="mt-1 text-sm text-slate-600">₹{item.amount_due} · {item.billing_interval} · {item.status.replace("_", " ")} · payment {item.payment_status}</p>
                    <p className="mt-1 text-xs text-slate-500">LabSpace {item.lab_id}{item.coupon_code ? ` · coupon ${item.coupon_code}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.status === "pending_payment" && <button type="button" onClick={() => void activateSubscription(item)} className={buttonClass}>Verify payment & activate</button>}
                    {item.status === "active" && <><button type="button" onClick={() => void changeSubscriptionStatus(item, "past_due")} className="rounded-xl border border-amber-300 px-3 py-2 text-sm font-bold text-amber-900">Mark past due</button><button type="button" onClick={() => void changeSubscriptionStatus(item, "cancelled")} className="rounded-xl border border-red-300 px-3 py-2 text-sm font-bold text-red-800">Cancel</button></>}
                    {item.status === "past_due" && <button type="button" onClick={() => void changeSubscriptionStatus(item, "cancelled")} className="rounded-xl border border-red-300 px-3 py-2 text-sm font-bold text-red-800">Cancel</button>}
                  </div>
                </div>
              </article>
            ))}
            {!subscriptions.length && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No subscription requests yet.</p>}
          </section>
        )}
        {tab === "billing" && billingTab === "plans" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <form onSubmit={createPlan} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold">Create pricing plan</h2>
              <label className="block text-xs font-semibold text-slate-700">Plan code
                <input required minLength={2} maxLength={48} pattern="[a-z0-9][a-z0-9_-]*" title="Use lowercase letters, numbers, hyphens, and underscores." placeholder="e.g. starter" aria-label="Plan code" className={`${inputClass} mt-1`} value={planForm.code} onChange={(event) => setPlanForm({ ...planForm, code: normalizePlanCode(event.target.value) })} />
              </label>
              <label className="block text-xs font-semibold text-slate-700">Public plan name
                <input required minLength={2} maxLength={120} placeholder="e.g. Starter" aria-label="Public plan name" className={`${inputClass} mt-1`} value={planForm.name} onChange={(event) => setPlanForm({ ...planForm, name: event.target.value })} />
              </label>
              <label className="block text-xs font-semibold text-slate-700">Description
                <textarea maxLength={2000} placeholder="Describe who this plan is for" aria-label="Plan description" className={`${inputClass} mt-1`} value={planForm.description} onChange={(event) => setPlanForm({ ...planForm, description: event.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-3"><label className="text-xs font-semibold">Monthly INR<input required type="number" min="0" step="0.01" className={`${inputClass} mt-1`} value={planForm.monthly_price} onChange={(event) => setPlanForm({ ...planForm, monthly_price: event.target.value })} /></label><label className="text-xs font-semibold">Yearly INR<input required type="number" min="0" step="0.01" className={`${inputClass} mt-1`} value={planForm.yearly_price} onChange={(event) => setPlanForm({ ...planForm, yearly_price: event.target.value })} /></label></div>
              <label className="block text-xs font-semibold text-slate-700">Features (up to 20, one per line)
                <textarea aria-label="Plan features" placeholder="One feature per line" className={`${inputClass} mt-1`} value={planForm.features} onChange={(event) => setPlanForm({ ...planForm, features: event.target.value })} />
              </label>
              <div className="flex gap-2">
                <button disabled={busy} className={buttonClass}>{busy ? "Saving…" : editingPlanId ? "Save plan changes" : "Create plan"}</button>
                {editingPlanId && <button type="button" onClick={() => { setEditingPlanId(""); setEditingPlanActive(true); setPlanForm({ code: "", name: "", description: "", monthly_price: "0", yearly_price: "0", features: "" }); }} className="rounded-xl border border-slate-300 px-4 text-sm font-bold">Cancel edit</button>}
              </div>
            </form>
            <div className="space-y-3">{plans.map((plan) => <article key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex justify-between gap-4"><div><h3 className="font-bold">{plan.name} <span className="text-xs text-slate-400">({plan.code})</span></h3><p className="mt-1 text-sm text-slate-600">{plan.description}</p><p className="mt-2 text-sm font-semibold">₹{plan.monthly_price}/month · ₹{plan.yearly_price}/year</p></div><div className="flex h-fit gap-2"><button type="button" onClick={() => { setEditingPlanId(plan.id); setEditingPlanActive(plan.is_active); setPlanForm({ code: plan.code, name: plan.name, description: plan.description, monthly_price: plan.monthly_price, yearly_price: plan.yearly_price, features: plan.features.join("\n") }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Edit</button><button type="button" onClick={() => void setPlanActive(plan, !plan.is_active)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">{plan.is_active ? "Unpublish" : "Publish"}</button></div></div></article>)}</div>
          </div>
        )}
        {tab === "billing" && billingTab === "coupons" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <form onSubmit={createCoupon} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold">Create coupon</h2>
              <input required placeholder="Coupon code" className={inputClass} value={couponForm.code} onChange={(event) => setCouponForm({ ...couponForm, code: event.target.value })} />
              <select className={inputClass} value={couponForm.discount_type} onChange={(event) => setCouponForm({ ...couponForm, discount_type: event.target.value as "percent" | "flat" })}><option value="percent">Percentage off</option><option value="flat">Fixed INR off</option></select>
              <input required type="number" min="0.01" step="0.01" placeholder="Discount value" className={inputClass} value={couponForm.discount_value} onChange={(event) => setCouponForm({ ...couponForm, discount_value: event.target.value })} />
              <input type="number" min="1" step="1" placeholder="Maximum redemptions (optional)" className={inputClass} value={couponForm.max_redemptions} onChange={(event) => setCouponForm({ ...couponForm, max_redemptions: event.target.value })} />
              <select className={inputClass} value={couponForm.plan_id} onChange={(event) => setCouponForm({ ...couponForm, plan_id: event.target.value })}><option value="">All plans</option>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select>
              <label className="block text-xs font-semibold">Starts at (optional)<input type="datetime-local" className={`${inputClass} mt-1`} value={couponForm.starts_at} onChange={(event) => setCouponForm({ ...couponForm, starts_at: event.target.value })} /></label>
              <label className="block text-xs font-semibold">Expires at (optional)<input type="datetime-local" className={`${inputClass} mt-1`} value={couponForm.ends_at} onChange={(event) => setCouponForm({ ...couponForm, ends_at: event.target.value })} /></label>
              <div className="flex gap-2"><button disabled={busy} className={buttonClass}>{editingCouponId ? "Save coupon" : "Create coupon"}</button>{editingCouponId && <button type="button" onClick={() => { setEditingCouponId(""); setEditingCouponActive(true); setCouponForm({ code: "", discount_type: "percent", discount_value: "", max_redemptions: "", plan_id: "", starts_at: "", ends_at: "" }); }} className="rounded-xl border border-slate-300 px-4 text-sm font-bold">Cancel edit</button>}</div>
            </form>
            <div className="space-y-3">{coupons.map((coupon) => <article key={coupon.id} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5"><div><h3 className="font-bold">{coupon.code}</h3><p className="mt-1 text-sm text-slate-600">{coupon.discount_type === "percent" ? `${coupon.discount_value}%` : `₹${coupon.discount_value}`} · {coupon.redemption_count}/{coupon.max_redemptions ?? "∞"} redemptions</p></div><div className="flex gap-2"><button type="button" onClick={() => { setEditingCouponId(coupon.id); setEditingCouponActive(coupon.is_active); setCouponForm({ code: coupon.code, discount_type: coupon.discount_type, discount_value: coupon.discount_value, max_redemptions: coupon.max_redemptions ? String(coupon.max_redemptions) : "", plan_id: coupon.plan_id || "", starts_at: coupon.starts_at ? new Date(new Date(coupon.starts_at).getTime() - new Date(coupon.starts_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "", ends_at: coupon.ends_at ? new Date(new Date(coupon.ends_at).getTime() - new Date(coupon.ends_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Edit</button><button type="button" onClick={() => void setCouponActive(coupon, !coupon.is_active)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">{coupon.is_active ? "Disable" : "Enable"}</button></div></article>)}</div>
          </div>
        )}
        {tab === "billing" && billingTab === "audit" && (
          <div className="space-y-3">
            {audit.map((entry) => (
              <article key={entry.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="font-bold text-slate-900">{entry.action.replaceAll("_", " ")}</p>
                <p className="mt-1 text-xs text-slate-500">{entry.target_type} · {entry.target_id} · {formatDate(entry.created_at)}</p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-600">Audit details</summary>
                  <pre className="mt-2 overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{JSON.stringify(entry.details, null, 2)}</pre>
                </details>
              </article>
            ))}
            {!audit.length && <EmptyState title="No billing audit entries" detail="Billing changes will be recorded here." />}
          </div>
        )}
        {pendingStatusChange && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !busy) setPendingStatusChange(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="status-change-title"
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                  <AlertTriangle size={20} />
                </div>
                <button
                  type="button"
                  aria-label="Close confirmation"
                  onClick={() => setPendingStatusChange(null)}
                  disabled={busy}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                >
                  <X size={18} />
                </button>
              </div>
              <h2 id="status-change-title" className="mt-4 text-lg font-black text-slate-950">
                {pendingStatusChange.is_active ? "Reactivate" : "Suspend"} {pendingStatusChange.kind === "user" ? "user" : "laboratory"}?
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                <strong className="text-slate-900">{pendingStatusChange.name}</strong>
                {pendingStatusChange.kind === "user" && !pendingStatusChange.is_active
                  ? " will lose access immediately, and active sessions will be revoked."
                  : pendingStatusChange.kind === "lab" && !pendingStatusChange.is_active
                    ? " and its members will lose workspace access."
                    : " will be able to sign in or use the workspace again."}
                {" "}This change will be recorded in the platform audit trail.
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingStatusChange(null)}
                  disabled={busy}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700"
                >
                  Keep current status
                </button>
                <button
                  type="button"
                  onClick={() => void applyStatusChange()}
                  disabled={busy}
                  className={`${buttonClass} ${pendingStatusChange.is_active ? "" : "bg-rose-700 hover:bg-rose-800"}`}
                >
                  {busy ? "Saving…" : `Confirm ${pendingStatusChange.is_active ? "activation" : "suspension"}`}
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
