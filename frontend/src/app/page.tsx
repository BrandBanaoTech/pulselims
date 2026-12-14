import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Barcode,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  History,
  LockKeyhole,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import MarketingShell from "@/components/marketing/MarketingShell";

export const metadata: Metadata = {
  title: "PulseLIMS | Lab work, from intake to report",
  description:
    "Follow patient intake, specimen handoffs, report review, and delivery in one laboratory system.",
  openGraph: {
    title: "PulseLIMS | Lab work, from intake to report",
    description:
      "Keep each order, specimen, result, and released report together in one laboratory system.",
    type: "website",
  },
};

const features = [
  {
    icon: ClipboardList,
    title: "Patient intake",
    description:
      "Register patients, requested tests, referring clinicians, and payment against one accession.",
  },
  {
    icon: Barcode,
    title: "Specimen tracking",
    description:
      "Record collection, receipt, processing, and verification, with a history of each handoff.",
  },
  {
    icon: FileCheck2,
    title: "Report review",
    description:
      "Enter results with configured units and reference intervals, then review and approve reports.",
  },
  {
    icon: QrCode,
    title: "Report delivery",
    description:
      "Print reports or share a protected link to the released version. Corrections create a new version.",
  },
  {
    icon: BarChart3,
    title: "Daily overview",
    description:
      "See work queues, turnaround information, and recorded collections from the lab dashboard.",
  },
  {
    icon: History,
    title: "Searchable history",
    description:
      "Find previous intakes by patient, accession, phone, test, clinician, or date.",
  },
];

const reportControls = [
  "Draft, review, approval, and release are separate report steps",
  "Each released version keeps its approved results, units, and intervals",
  "Corrections create an amended version; the earlier version stays unchanged",
  "Protected report links can be expired or revoked",
];

export default function LandingPage() {
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();
  const salesHref = contactEmail
    ? `mailto:${contactEmail}?subject=PulseLIMS%20sales%20enquiry`
    : "/pricing";

  return (
    <MarketingShell>
      <main id="main-content">
        <section className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-br from-[#f8fbff] via-[#f2fbff] to-[#f0fffc]">
          <div
            className="pointer-events-none absolute -left-36 top-20 h-80 w-80 rounded-full bg-cyan-100/60 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-36 top-0 h-96 w-96 rounded-full bg-teal-100/60 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-16 sm:px-6 sm:pb-20 sm:pt-20 lg:px-8 lg:pb-24 lg:pt-24">
            <div className="mx-auto max-w-4xl text-center">
              <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-white/80 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-teal-900 shadow-sm">
                <CheckCircle2 size={15} aria-hidden="true" />
                LabFlow for diagnostic labs
              </p>
              <h1 className="mt-7 text-[2.6rem] font-black leading-[1.08] tracking-tight text-slate-950 sm:text-6xl lg:text-7xl">
                A clearer flow for{" "}
                <span className="bg-gradient-to-r from-teal-700 to-blue-700 bg-clip-text text-transparent">
                  modern clinical labs
                </span>
              </h1>
              <p className="mx-auto mt-6 max-w-3xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
                Follow every order from patient intake and specimen handoff through results, report approval, and protected delivery—all under one accession.
              </p>
              <div className="mx-auto mt-9 flex max-w-xl flex-col gap-3 sm:flex-row sm:justify-center">
                <Link
                  href="/register"
                  className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-teal-700 px-7 py-4 text-base font-bold text-white shadow-lg shadow-teal-700/15 transition hover:bg-teal-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Get started <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link
                  href="#features"
                  className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white px-7 py-4 text-base font-bold text-slate-700 shadow-sm transition hover:border-teal-200 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Explore features
                </Link>
              </div>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 text-xs font-medium text-slate-600 sm:text-sm">
                <li className="inline-flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-teal-700" aria-hidden="true" />
                  Versioned reports
                </li>
                <li className="inline-flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-teal-700" aria-hidden="true" />
                  Traceable specimen handoffs
                </li>
                <li className="inline-flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-teal-700" aria-hidden="true" />
                  Protected report sharing
                </li>
              </ul>
            </div>

          </div>
        </section>

        <section id="features" className="scroll-mt-24 bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
                The day-to-day work
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
                One record from intake to delivery
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Keep the details and handoffs for each order together, so your team can see what has happened and what needs attention.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, title, description }) => (
                <article
                  key={title}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-lg sm:p-6"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-slate-950">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="report-controls"
          className="scroll-mt-24 border-y border-slate-200 bg-slate-50 px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
                Report controls
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
                Released reports stay unchanged
              </h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
                Keep review, approval, and release distinct. When a correction is needed, create an amended version instead of changing the released report.
              </p>
              <Link
                href="/docs#report-lifecycle"
                className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-900 hover:text-teal-700"
              >
                Learn about report versions <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                  <LockKeyhole size={19} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-bold text-slate-950">A clear history for each version</h3>
                  <p className="text-xs text-slate-500">The details your team can check</p>
                </div>
              </div>
              <ul className="mt-5 space-y-3">
                {reportControls.map((control) => (
                  <li key={control} className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                    <ShieldCheck className="mt-1 shrink-0 text-teal-700" size={17} aria-hidden="true" />
                    <span>{control}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="resources" className="scroll-mt-24 bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
                  Resources
                </p>
                <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
                  Get familiar with LabFlow
                </h2>
              </div>
              <Link
                href="/blog"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-900 hover:text-teal-700"
              >
                Browse field notes <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <Link
                href="/docs"
                className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-teal-300 hover:shadow-lg"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-teal-800">Documentation</p>
                <h3 className="mt-3 text-xl font-bold text-slate-950">Read the setup guide</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Configure test details, intake, specimens, report approvals, and sharing.
                </p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-teal-900 group-hover:gap-3">
                  Open the guide <ArrowRight size={16} aria-hidden="true" />
                </span>
              </Link>
              <Link
                href="/blog"
                className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-teal-300 hover:shadow-lg"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-teal-800">Field notes</p>
                <h3 className="mt-3 text-xl font-bold text-slate-950">Practical notes for lab teams</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Ideas for specimen handoffs, report history, and backup recovery.
                </p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-teal-900 group-hover:gap-3">
                  Read the articles <ArrowRight size={16} aria-hidden="true" />
                </span>
              </Link>
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-teal-800 to-cyan-800 px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8">
          <div className="pointer-events-none absolute -right-20 -top-32 h-96 w-96 rounded-full bg-cyan-300/10 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto flex max-w-7xl flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-200">A steadier way to run your lab</p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Ready to modernize your laboratory?
              </h2>
              <p className="mt-3 text-sm leading-6 text-teal-50 sm:text-base">
                Bring patient intake, specimen workflows, reports, and billing into one clear workspace.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
              <Link
                href={salesHref}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/40 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Contact Sales
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-teal-900 transition hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Create a LabSpace <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </MarketingShell>
  );
}
