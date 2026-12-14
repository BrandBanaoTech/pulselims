import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3, Newspaper } from "lucide-react";
import MarketingShell from "@/components/marketing/MarketingShell";
import { blogPosts } from "@/components/marketing/blogContent";

export const metadata: Metadata = {
  title: "Field Notes | PulseLIMS Blog",
  description:
    "Practical, original notes on specimen handoffs, report governance, and operational readiness for diagnostic laboratories.",
  openGraph: {
    title: "PulseLIMS field notes",
    description: "Ideas for clearer, more reliable laboratory operations.",
    type: "website",
  },
};

export default function BlogIndexPage() {
  return (
    <MarketingShell>
      <main id="main-content" className="min-h-[65vh] bg-slate-50">
        <section className="border-b border-slate-200 bg-white px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Link href="/" className="text-xs font-semibold text-slate-500 hover:text-teal-800">Home</Link>
            <div className="mt-5 max-w-3xl">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                <Newspaper size={21} aria-hidden="true" />
              </span>
              <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-teal-800">PulseLIMS field notes</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl lg:text-5xl">
                Practical ideas for a steadier lab day
              </h1>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Original, operations-focused articles about the handoffs, decisions, and recovery plans behind dependable laboratory work.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {blogPosts.map((post, index) => (
              <article key={post.slug} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-lg sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="rounded-full bg-teal-50 px-3 py-1 text-[11px] font-bold text-teal-900">{post.category}</span>
                  <span className="text-xs font-semibold text-slate-400">0{index + 1}</span>
                </div>
                <h2 className="mt-5 text-xl font-bold leading-snug text-slate-950">
                  <Link href={`/blog/${post.slug}`} className="hover:text-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700">
                    {post.title}
                  </Link>
                </h2>
                <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">{post.excerpt}</p>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Clock3 size={14} aria-hidden="true" /> {post.readTime}
                  </span>
                  <Link href={`/blog/${post.slug}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-900 hover:gap-2.5">
                    Read article <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-7">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Looking for setup steps?</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">The documentation collects LabFlow guidance and a deployment checklist in one place.</p>
            </div>
            <Link href="/docs" className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900 sm:mt-0">
              Open documentation <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
    </MarketingShell>
  );
}
