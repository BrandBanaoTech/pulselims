import type { Metadata } from "next";
import MarketingShell from "@/components/marketing/MarketingShell";
import PricingPlans from "@/components/marketing/PricingPlans";

export const metadata: Metadata = {
  title: "Pricing | PulseLIMS",
  description: "Compare PulseLIMS LabSpace plans and request a subscription with transparent INR pricing.",
};

export default function PricingPage() {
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
        <PricingPlans />
      </main>
    </MarketingShell>
  );
}
