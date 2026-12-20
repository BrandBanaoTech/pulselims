"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/axios";
import { useAuthStore } from "@/store/useAuthStore";

type Plan = {
  id: string;
  name: string;
  description: string;
  monthly_price: string;
  yearly_price: string;
  features: string[];
};

type Subscription = {
  id: string;
  plan_name: string;
  status: string;
  payment_status: string;
  billing_interval: string;
  list_price: string;
  discount_amount: string;
  amount_due: string;
  coupon_code: string | null;
  period_end: string | null;
  created_at: string;
};

type Quote = { list_price: string; discount_amount: string; amount_due: string; currency: string };

export default function BillingPage() {
  const canManageBilling = useAuthStore((state) => state.hasPermission("owner"));
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [selectedPlan, setSelectedPlan] = useState("");
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const [couponCode, setCouponCode] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!canManageBilling) return;
    let active = true;
    const fetchBilling = async () => {
      try {
        const [plansResponse, subscriptionsResponse] = await Promise.all([
          api.get<Plan[]>("/billing/plans"),
          api.get<Subscription[]>("/billing/subscriptions"),
        ]);
        if (!active) return;
        setPlans(plansResponse.data);
        setSubscriptions(subscriptionsResponse.data);
        setSelectedPlan((current) => current || plansResponse.data[0]?.id || "");
      } catch (reason) {
        if (!active) return;
        const detail = (reason as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
        setError(typeof detail === "string" ? detail : "Unable to load subscription details. Billing management is available to LabSpace owners.");
      } finally {
        if (active) setBusy(false);
      }
    };
    void fetchBilling();
    return () => { active = false; };
  }, [canManageBilling]);

  async function getQuote() {
    if (!canManageBilling) return;
    setBusy(true);
    setError("");
    setNotice("");
    setQuote(null);
    try {
      const { data } = await api.post<Quote>("/billing/quote", {
        plan_id: selectedPlan,
        interval,
        code: couponCode.trim(),
      });
      setQuote(data);
    } catch (reason) {
      const detail = (reason as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
      setError(typeof detail === "string" ? detail : "That coupon could not be applied.");
    } finally {
      setBusy(false);
    }
  }

  async function requestPlan() {
    if (!canManageBilling) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post<Subscription>("/billing/subscriptions", {
        plan_id: selectedPlan,
        interval,
        coupon_code: couponCode.trim() || null,
      });
      setSubscriptions((current) => [data, ...current]);
      setNotice("Subscription request recorded. Contact your PulseLIMS billing administrator for manual payment instructions; activation follows payment verification.");
      setQuote(null);
    } catch (reason) {
      const detail = (reason as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Unable to submit the subscription request.");
    } finally {
      setBusy(false);
    }
  }

  const outstanding = subscriptions.some((item) => ["pending_payment", "active", "past_due"].includes(item.status));
  const currentPlan = plans.find((plan) => plan.id === selectedPlan);

  if (!canManageBilling) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-xl font-bold text-slate-900">Owner access required</h1>
          <p className="mt-2 text-sm text-slate-600">
            Only the LabSpace owner can view or manage its billing. Contact the owner if you need subscription information.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 pb-16 sm:p-6 lg:p-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">LabSpace billing</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Plans & subscriptions</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Request a plan, apply a coupon, then follow manual payment verification and renewal dates here.</p>
      </header>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{notice}</p>}
      {busy ? <p className="text-sm text-slate-500">Loading billing…</p> : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold">Choose a subscription</h2>
            {!plans.length ? <p className="mt-3 text-sm text-slate-600">No plans are currently published. Please check back later.</p> : (
              <>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-700">Plan
                    <select value={selectedPlan} onChange={(event) => { setSelectedPlan(event.target.value); setQuote(null); }} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3">
                      {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · ₹{Number(plan.monthly_price).toLocaleString("en-IN")}/month</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-slate-700">Billing period
                    <select value={interval} onChange={(event) => { setInterval(event.target.value as "monthly" | "yearly"); setQuote(null); }} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3">
                      <option value="monthly">Monthly · ₹{currentPlan?.monthly_price ?? "—"}</option>
                      <option value="yearly">Yearly · ₹{currentPlan?.yearly_price ?? "—"}</option>
                    </select>
                  </label>
                </div>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <input aria-label="Coupon code" placeholder="Coupon code (optional)" value={couponCode} onChange={(event) => { setCouponCode(event.target.value); setQuote(null); }} className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm" />
                  <button type="button" disabled={!selectedPlan || !couponCode.trim()} onClick={() => void getQuote()} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-bold disabled:opacity-50">Apply coupon</button>
                </div>
                {quote && <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm"><p>Plan price: ₹{quote.list_price}</p><p>Discount: −₹{quote.discount_amount}</p><p className="mt-1 font-bold">Due after discount: ₹{quote.amount_due} {quote.currency}</p></div>}
                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <button type="button" disabled={outstanding} onClick={() => void requestPlan()} className="min-h-11 rounded-xl bg-teal-800 px-5 text-sm font-bold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50">
                    {outstanding ? "Resolve current subscription first" : "Request this plan"}
                  </button>
                  <p className="text-xs leading-5 text-slate-500">No automatic charge is made. An administrator confirms payment before activating the subscription.</p>
                </div>
              </>
            )}
          </section>
          <section>
            <h2 className="mb-3 text-lg font-bold">Subscription history</h2>
            <div className="space-y-3">
              {subscriptions.map((item) => (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h3 className="font-bold">{item.plan_name}</h3><p className="mt-1 text-sm text-slate-600 capitalize">{item.status.replace("_", " ")} · {item.payment_status} · {item.billing_interval}</p></div>
                    <p className="text-lg font-black">₹{item.amount_due}</p>
                  </div>
                  {Number(item.discount_amount) > 0 && <p className="mt-2 text-xs text-slate-500">Coupon {item.coupon_code ?? ""} saved ₹{item.discount_amount} on ₹{item.list_price}.</p>}
                  {item.period_end && <p className="mt-2 text-xs text-slate-500">Renews/expires on {new Date(item.period_end).toLocaleDateString()}</p>}
                </article>
              ))}
              {!subscriptions.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">No subscription history yet.</p>}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
