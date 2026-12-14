import type { ReactNode } from "react";
import Link from "next/link";
import { HeartPulse } from "lucide-react";
import MobileNavigation from "./MobileNavigation";

const navigation = [
  { label: "Product", href: "/#features" },
  { label: "Documentation", href: "/docs" },
  { label: "Blog", href: "/blog" },
  { label: "Pricing", href: "/pricing" },
];

export default function MarketingShell({
  children,
  documentationLabel = "Documentation",
}: {
  children: ReactNode;
  documentationLabel?: string;
}) {
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();
  const salesHref = contactEmail
    ? `mailto:${contactEmail}?subject=PulseLIMS%20sales%20enquiry`
    : "/pricing";

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-lg bg-white px-4 py-2 text-sm font-bold text-teal-900 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="PulseLIMS home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
              <HeartPulse size={20} aria-hidden="true" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-slate-950">PulseLIMS</span>
          </Link>

          <div className="flex items-center gap-2">
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {navigation.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-teal-50 hover:text-teal-800"
                >
                  {item.href === "/docs" ? documentationLabel : item.label}
                </Link>
              ))}
            </nav>
            <Link
              href="/login"
              className="inline-flex min-h-10 items-center justify-center rounded-xl px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 hover:text-teal-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="hidden min-h-10 items-center justify-center rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white shadow-md transition-colors hover:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:inline-flex sm:min-h-12 sm:rounded-2xl sm:px-6 sm:py-3"
            >
              Get Started
            </Link>
            <MobileNavigation documentationLabel={documentationLabel} />
          </div>
        </div>
      </header>

      {children}

      <footer className="border-t border-slate-200 bg-white text-slate-900">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="PulseLIMS home">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
                <HeartPulse size={20} aria-hidden="true" />
              </span>
              <span className="text-lg font-extrabold text-slate-950">PulseLIMS</span>
            </Link>
            <p className="mt-4 max-w-md text-sm leading-6 text-slate-600">
              Clearer laboratory operations, with sample tracking and report controls designed around accountable handoffs.
            </p>
            <p className="mt-3 max-w-md text-xs leading-5 text-slate-500">
              PulseLIMS supports laboratory operations; it does not provide diagnostic or treatment advice. Validate LabFlow and regulatory requirements for your deployment.
            </p>
          </div>

          <nav aria-label="Explore">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">Explore</h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-600">
              <li><Link href="/#features" className="hover:text-teal-800">Features</Link></li>
              <li><Link href="/#report-controls" className="hover:text-teal-800">Report controls</Link></li>
              <li><Link href="/docs" className="hover:text-teal-800">{documentationLabel}</Link></li>
              <li><Link href="/blog" className="hover:text-teal-800">Field notes</Link></li>
              <li><Link href="/pricing" className="hover:text-teal-800">Pricing</Link></li>
            </ul>
          </nav>

          <nav aria-label="Account">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">LabSpace</h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-600">
              <li><Link href="/register" className="hover:text-teal-800">Create a LabSpace</Link></li>
              <li><Link href="/login" className="hover:text-teal-800">Sign in</Link></li>
              <li><Link href="/verify-report" className="hover:text-teal-800">Verify a report</Link></li>
              <li><a href={salesHref} className="hover:text-teal-800">Contact sales</a></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-slate-100">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
            <p>© {new Date().getFullYear()} PulseLIMS. All rights reserved.</p>
            <p>Built for careful, auditable laboratory work.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
