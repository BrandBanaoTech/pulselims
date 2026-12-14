import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DocumentationPage from "../documentation-page";
import {
  DOC_LOCALES,
  getDocumentationCopy,
  getDocumentationLocale,
  getDocumentationAlternateLinks,
  getDocumentationPath,
} from "../locales";

interface LocalizedDocumentationPageProps {
  params: Promise<{ locale: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_LOCALES
    .filter(({ id }) => id !== "en")
    .map(({ id }) => ({ locale: id }));
}

export async function generateMetadata({
  params,
}: LocalizedDocumentationPageProps): Promise<Metadata> {
  const { locale: id } = await params;
  const locale = getDocumentationLocale(id);
  if (!locale) notFound();

  const copy = await getDocumentationCopy(locale.id);
  const alternateLinks = getDocumentationAlternateLinks();
  return {
    title: copy.metadata.title,
    description: copy.metadata.description,
    robots: locale.status === "draft"
      ? { index: false, follow: true }
      : { index: true, follow: true },
    ...(alternateLinks
      ? {
          alternates: {
            canonical: new URL(
              getDocumentationPath(locale.id),
              alternateLinks.baseUrl,
            ).toString(),
            languages: alternateLinks.languages,
          },
        }
      : {}),
    openGraph: {
      title: copy.metadata.openGraphTitle,
      description: copy.metadata.openGraphDescription,
      type: "website",
      locale: locale.languageTag,
    },
  };
}

export default async function LocalizedDocumentationPage({
  params,
}: LocalizedDocumentationPageProps) {
  const { locale: id } = await params;
  const locale = getDocumentationLocale(id);
  if (!locale) notFound();

  const copy = await getDocumentationCopy(locale.id);
  return <DocumentationPage copy={copy} locale={locale} />;
}
