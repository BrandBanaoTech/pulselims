import type { Metadata } from "next";
import DocumentationPage from "./documentation-page";
import {
  getDocumentationCopy,
  getDocumentationAlternateLinks,
} from "./locales";

export async function generateMetadata(): Promise<Metadata> {
  const copy = await getDocumentationCopy("en");
  const alternateLinks = getDocumentationAlternateLinks();
  return {
    title: copy.metadata.title,
    description: copy.metadata.description,
    ...(alternateLinks
      ? {
          alternates: {
            canonical: new URL("/docs", alternateLinks.baseUrl).toString(),
            languages: alternateLinks.languages,
          },
        }
      : {}),
    openGraph: {
      title: copy.metadata.openGraphTitle,
      description: copy.metadata.openGraphDescription,
      type: "website",
    },
  };
}

export default async function EnglishDocumentationPage() {
  const copy = await getDocumentationCopy("en");
  const locale = { id: "en", languageTag: "en", name: "English", direction: "ltr", status: "source" } as const;
  return <DocumentationPage copy={copy} locale={locale} />;
}
