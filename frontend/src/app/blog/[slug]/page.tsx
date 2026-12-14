import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Clock3 } from "lucide-react";
import MarketingShell from "@/components/marketing/MarketingShell";
import { blogPosts } from "@/components/marketing/blogContent";

interface BlogArticlePageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return blogPosts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: BlogArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = blogPosts.find((item) => item.slug === slug);
  if (!post) return { title: "Article not found | PulseLIMS" };
  return {
    title: `${post.title} | PulseLIMS Field Notes`,
    description: post.excerpt,
    openGraph: {
      title: post.title,
      description: post.excerpt,
      type: "article",
    },
  };
}

export default async function BlogArticlePage({ params }: BlogArticlePageProps) {
  const { slug } = await params;
  const post = blogPosts.find((item) => item.slug === slug);
  if (!post) notFound();

  return (
    <MarketingShell>
      <main id="main-content" className="bg-white">
        <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <Link href="/blog" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-teal-900">
            <ArrowLeft size={16} aria-hidden="true" /> All field notes
          </Link>
          <header className="mt-8 border-b border-slate-200 pb-8">
            <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900">{post.category}</span>
            <h1 className="mt-5 text-3xl font-black leading-tight tracking-tight text-slate-950 sm:text-4xl lg:text-5xl">
              {post.title}
            </h1>
            <p className="mt-5 text-lg leading-8 text-slate-600">{post.introduction}</p>
            <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Clock3 size={14} aria-hidden="true" /> {post.readTime}
            </p>
          </header>

          <div className="mx-auto max-w-3xl py-8">
            {post.sections.map((section) => (
              <section key={section.heading} className="mb-9">
                <h2 className="text-xl font-bold text-slate-950 sm:text-2xl">{section.heading}</h2>
                <div className="mt-3 space-y-4">
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph} className="text-base leading-7 text-slate-700">{paragraph}</p>
                  ))}
                </div>
                {section.bullets && (
                  <ul className="mt-4 space-y-2 border-l-2 border-teal-600 pl-4 text-sm leading-6 text-slate-700">
                    {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                  </ul>
                )}
              </section>
            ))}

            <aside className="rounded-2xl border border-teal-200 bg-teal-50 p-5 sm:p-6">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900">In short</h2>
              <p className="mt-2 text-base font-semibold leading-7 text-slate-900">{post.takeaway}</p>
            </aside>

            <div className="mt-8 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-slate-600">Explore LabFlow and the launch checklist.</p>
              <Link href="/docs" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900">
                Read documentation <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </article>
      </main>
    </MarketingShell>
  );
}
