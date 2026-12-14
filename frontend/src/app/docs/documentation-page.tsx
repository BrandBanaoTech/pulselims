import Link from "next/link";
import { ArrowRight, BookOpenCheck, CheckCircle2 } from "lucide-react";
import MarketingShell from "@/components/marketing/MarketingShell";
import {
  DOC_LOCALES,
  getDocumentationPath,
  type DocumentationLocale,
} from "./locales";
import type { DocumentationCopy, DocumentationSection } from "./types";

interface DocumentationPageProps {
  copy: DocumentationCopy;
  locale: DocumentationLocale;
}

function DocumentationSectionContent({
  section,
}: {
  section: DocumentationSection;
}) {
  const listClassName = "mt-4 space-y-2 text-sm leading-6 text-slate-600";
  const items = section.items;

  return (
    <section
      id={section.id}
      key={section.id}
      className={`scroll-mt-24 rounded-2xl border p-5 sm:p-7 ${
        section.id === "launch-checklist"
          ? "border-teal-200 bg-teal-50"
          : "border-slate-200 bg-white"
      }`}
    >
      <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
        {section.eyebrow}
      </p>
      <h2 className="mt-2 text-xl font-bold text-slate-950 sm:text-2xl">
        {section.title}
      </h2>
      {section.paragraphs?.map((paragraph, index) => (
        <p
          key={`${section.id}-paragraph-${index}`}
          className={`${index === 0 ? "mt-4" : "mt-3"} text-sm leading-6 text-slate-600`}
        >
          {paragraph}
        </p>
      ))}
      {section.endpoints && (
        <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-600">
          {section.endpoints.map((endpoint) => (
            <li key={endpoint.path}>
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                {endpoint.path}
              </code>{" "}
              {endpoint.description}
            </li>
          ))}
        </ul>
      )}
      {section.cards && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {section.cards.map((card) => (
            <div
              key={card.title}
              className="rounded-xl border border-slate-200 p-4"
            >
              <h3 className="text-sm font-bold text-slate-900">{card.title}</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">
                {card.description}
              </p>
            </div>
          ))}
        </div>
      )}
      {items && section.listType === "ordered" && (
        <ol className={`${listClassName} list-inside list-decimal`}>
          {items.map((item) => <li key={item}>{item}</li>)}
        </ol>
      )}
      {items && section.listType === "unordered" && (
        <ul className={`${listClassName} grid gap-2 sm:grid-cols-2`}>
          {items.map((item) => (
            <li key={item} className="rounded-lg bg-slate-50 px-3 py-2">
              {item}
            </li>
          ))}
        </ul>
      )}
      {items && section.listType === "checklist" && (
        <ul className="mt-4 grid gap-2 text-sm leading-6 text-slate-700 sm:grid-cols-2">
          {items.map((item) => (
            <li
              key={item}
              className="flex items-start gap-2 rounded-lg bg-white/80 p-3"
            >
              <CheckCircle2
                className="mt-0.5 shrink-0 text-teal-800"
                size={16}
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
      {section.afterList?.map((paragraph, index) => (
        <p
          key={`${section.id}-after-${index}`}
          className="mt-4 text-sm leading-6 text-slate-600"
        >
          {paragraph}
        </p>
      ))}
      {section.callout && (
        <div
          className={`mt-4 flex items-start gap-3 rounded-xl border p-4 text-sm leading-6 ${
            section.callout.tone === "warning"
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-slate-200 bg-slate-50 text-slate-600"
          }`}
        >
          <CheckCircle2
            size={18}
            className={`mt-0.5 shrink-0 ${
              section.callout.tone === "warning"
                ? "text-amber-700"
                : "text-teal-800"
            }`}
            aria-hidden="true"
          />
          <p>{section.callout.text}</p>
        </div>
      )}
    </section>
  );
}

export default function DocumentationPage({
  copy,
  locale,
}: DocumentationPageProps) {
  const isDraft = locale.status === "draft";
  const sectionLinks = copy.sections.map(({ id, title }) => ({ id, title }));

  return (
    <MarketingShell documentationLabel={copy.navDocumentation}>
      <main
        id="main-content"
        lang={locale.languageTag}
        dir={locale.direction}
        className="bg-slate-50"
      >
        <section className="border-b border-slate-200 bg-white px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Link
              href="/"
              className="text-xs font-semibold text-slate-500 hover:text-teal-800"
            >
              {copy.home}
            </Link>
            <div className="mt-5 flex max-w-3xl items-start gap-4">
              <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-800 sm:flex">
                <BookOpenCheck size={24} aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
                  {copy.hero.eyebrow}
                </p>
                <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl lg:text-5xl">
                  {copy.hero.title}
                </h1>
                <p className="mt-4 text-base leading-7 text-slate-600">
                  {copy.hero.description}
                </p>
              </div>
            </div>
            <div className="mt-7 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
              {copy.hero.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5"
                >
                  {tag}
                </span>
              ))}
            </div>
            <details className="mt-6 max-w-3xl rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                {copy.languagePicker}
              </summary>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {DOC_LOCALES.map((option) => (
                  <li key={option.id}>
                    <Link
                      href={getDocumentationPath(option.id)}
                      lang={option.languageTag}
                      dir={option.direction}
                      aria-current={option.id === locale.id ? "page" : undefined}
                      className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                    >
                      {option.name}
                      {option.status === "draft" ? (
                        <span className="ms-2 text-xs text-amber-700">
                          · {copy.languageDraftLabel}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </section>

        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-12 lg:px-8 lg:py-14">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-24">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {copy.contentsTitle}
            </h2>
            <nav
              aria-label={copy.contentsTitle}
              className="mt-3 grid gap-1 sm:grid-cols-2 lg:grid-cols-1"
            >
              {sectionLinks.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-teal-50 hover:text-teal-900"
                >
                  {item.title}
                </a>
              ))}
            </nav>
          </aside>

          <article className="min-w-0 space-y-5">
            {isDraft && (
              <p
                role="note"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
              >
                {copy.languageReviewNote}
              </p>
            )}
            {copy.sections.map((section) => (
              <DocumentationSectionContent
                key={section.id}
                section={section}
              />
            ))}
            <div className="flex flex-col gap-3 rounded-2xl bg-slate-950 p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <h2 className="font-bold">{copy.cta.title}</h2>
                <p className="mt-1 text-sm text-slate-300">
                  {copy.cta.description}
                </p>
              </div>
              <Link
                href="/register"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-teal-300"
              >
                {copy.cta.button} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        </div>
      </main>
    </MarketingShell>
  );
}
