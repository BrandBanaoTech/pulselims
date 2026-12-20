"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { ArrowRight, Check } from "lucide-react";

type Plan = {
  id: string;
  name: string;
  description: string;
  monthly_price: string | number;
  yearly_price: string | number;
  features: string[];
};

export type PricingPlan = Plan;

function PricingContact({ role }: { role?: "alert" | "status" }) {
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();
  return (
    <div role={role} className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <h2 className="text-xl font-bold text-slate-950">Contact us</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Contact us for current plan availability and pricing.</p>
      {contactEmail ? (
        <a
          href={`mailto:${contactEmail}?subject=PulseLIMS%20pricing%20enquiry`}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-800 px-5 py-2 text-sm font-bold text-white hover:bg-teal-900"
        >
          Email us
        </a>
      ) : (
        <p className="mt-4 text-xs text-slate-500">Contact email is not configured yet.</p>
      )}
    </div>
  );
}

export default function PricingPlans({
  initialPlans,
  canRetry,
}: {
  initialPlans: Plan[] | null;
  canRetry: boolean;
}) {
  const [plans, setPlans] = useState<Plan[]>(initialPlans ?? []);
  const [loading, setLoading] = useState(initialPlans === null && canRetry);
  const [error, setError] = useState(
    initialPlans === null && !canRetry ? "Pricing is temporarily unavailable." : "",
  );

  useEffect(() => {
    if (initialPlans !== null || !canRetry) return;
    let active = true;
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
    axios.get<Plan[]>(`${apiBase}/billing/plans`, { timeout: 10000 })
      .then(({ data }) => { if (active) setPlans(data); })
      .catch(() => { if (active) setError("Pricing is temporarily unavailable. Please try again later."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRetry, initialPlans]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      {loading && <p role="status" className="text-center text-sm text-slate-500">Loading available plans…</p>}
      {error && <PricingContact role="alert" />}
      {!loading && !error && !plans.length && <PricingContact role="status" />}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <article key={plan.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-black text-slate-950">{plan.name}</h2>
            <p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{plan.description}</p>
            <p className="mt-6 text-3xl font-black text-slate-950">₹{Number(plan.monthly_price).toLocaleString("en-IN")}<span className="text-sm font-semibold text-slate-500"> / month</span></p>
            <p className="mt-1 text-xs text-slate-500">or ₹{Number(plan.yearly_price).toLocaleString("en-IN")} billed yearly</p>
            <ul className="mt-6 flex-1 space-y-3">
              {plan.features.map((feature) => <li key={feature} className="flex gap-2 text-sm text-slate-700"><Check size={17} className="mt-0.5 shrink-0 text-teal-700" />{feature}</li>)}
            </ul>
            <Link href="/register" className="mt-7 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900">
              Create a LabSpace <ArrowRight size={16} />
            </Link>
          </article>
        ))}
      </div>
      <p className="mx-auto mt-8 max-w-3xl text-center text-xs leading-5 text-slate-500">
        Prices are in INR. Coupons apply only when valid at the time a subscription is requested. No card is charged and no invoice is generated in-app; billing and activation are confirmed manually by an administrator.
      </p>
    </section>
  );
}
