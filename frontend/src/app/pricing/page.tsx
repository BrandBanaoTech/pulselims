import type { Metadata } from "next";
import MarketingShell from "@/components/marketing/MarketingShell";
import PricingPlans, { type PricingPlan } from "@/components/marketing/PricingPlans";

export const metadata: Metadata = {
  title: "Pricing | PulseLIMS",
  description: "Compare PulseLIMS LabSpace plans and request a subscription with transparent INR pricing.",
};

export const revalidate = 60;

function isPricingPlan(value: unknown): value is PricingPlan {
  if (typeof value !== "object" || value === null) return false;
  const plan = value as Record<string, unknown>;
  return (
    typeof plan.id === "string"
    && typeof plan.name === "string"
    && typeof plan.description === "string"
    && (typeof plan.monthly_price === "string" || typeof plan.monthly_price === "number")
    && (typeof plan.yearly_price === "string" || typeof plan.yearly_price === "number")
    && Array.isArray(plan.features)
    && plan.features.every((feature) => typeof feature === "string")
  );
}

async function getPublishedPlans(): Promise<PricingPlan[] | null> {
  const apiBase = process.env.API_SERVER_URL
    || process.env.NEXT_PUBLIC_API_URL
    || (process.env.NODE_ENV !== "production" ? "http://localhost:8000/api/v1" : "");
  if (!apiBase) return null;

  try {
    const response = await fetch(`${apiBase.replace(/\/+$/, "")}/billing/plans`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 60, tags: ["public-pricing-plans"] },
    });
    if (!response.ok) {
      throw new Error(`Pricing API returned HTTP ${response.status}.`);
    }

    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error("Pricing API returned an invalid plan list.");
    }
    const plans = payload.filter(isPricingPlan);
    if (plans.length !== payload.length) {
      throw new Error("Pricing API returned an invalid plan list.");
    }
    return plans;
  } catch (error) {
    console.error("Could not load published pricing plans.", error);
    return null;
  }
}

export default async function PricingPage() {
  const plans = await getPublishedPlans();
  const canRetryInBrowser = Boolean(
    process.env.NEXT_PUBLIC_API_URL || process.env.NODE_ENV !== "production",
  );

  return (
    <MarketingShell>
      <main id="main-content" className="min-h-[65vh] bg-slate-50">
        <section className="bg-white px-4 py-12 text-center sm:px-6 sm:py-16">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">Simple, transparent plans</p>
          <h1 className="mx-auto mt-3 max-w-3xl text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Pricing that fits your laboratory
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600">
            Review plans configured by PulseLIMS. Billing is arranged manually and subscriptions are activated after payment verification.
          </p>
        </section>
        <PricingPlans initialPlans={plans} canRetry={canRetryInBrowser} />
      </main>
    </MarketingShell>
  );
}
