import type { DocumentationCopy } from "./types";

export const DOC_LOCALES = [
  { id: "en", languageTag: "en", name: "English", direction: "ltr", status: "source" },
  { id: "as", languageTag: "as", name: "অসমীয়া", direction: "ltr", status: "draft" },
  { id: "bn", languageTag: "bn", name: "বাংলা", direction: "ltr", status: "draft" },
  { id: "brx", languageTag: "brx", name: "बड़ो", direction: "ltr", status: "draft" },
  { id: "doi", languageTag: "doi", name: "डोगरी", direction: "ltr", status: "draft" },
  { id: "gu", languageTag: "gu", name: "ગુજરાતી", direction: "ltr", status: "draft" },
  { id: "hi", languageTag: "hi", name: "हिन्दी", direction: "ltr", status: "draft" },
  { id: "kn", languageTag: "kn", name: "ಕನ್ನಡ", direction: "ltr", status: "draft" },
  { id: "ks", languageTag: "ks", name: "کٲشُر", direction: "rtl", status: "draft" },
  { id: "kok", languageTag: "kok", name: "कोंकणी", direction: "ltr", status: "draft" },
  { id: "mai", languageTag: "mai", name: "मैथिली", direction: "ltr", status: "draft" },
  { id: "ml", languageTag: "ml", name: "മലയാളം", direction: "ltr", status: "draft" },
  { id: "mni", languageTag: "mni", name: "ꯃꯤꯇꯩꯂꯣꯟ", direction: "ltr", status: "draft" },
  { id: "mr", languageTag: "mr", name: "मराठी", direction: "ltr", status: "draft" },
  { id: "ne", languageTag: "ne", name: "नेपाली", direction: "ltr", status: "draft" },
  { id: "or", languageTag: "or", name: "ଓଡ଼ିଆ", direction: "ltr", status: "draft" },
  { id: "pa", languageTag: "pa", name: "ਪੰਜਾਬੀ", direction: "ltr", status: "draft" },
  { id: "sa", languageTag: "sa", name: "संस्कृतम्", direction: "ltr", status: "draft" },
  { id: "sat", languageTag: "sat", name: "ᱥᱟᱱᱛᱟᱲᱤ", direction: "ltr", status: "draft" },
  { id: "sd", languageTag: "sd", name: "سنڌي", direction: "rtl", status: "draft" },
  { id: "ta", languageTag: "ta", name: "தமிழ்", direction: "ltr", status: "draft" },
  { id: "te", languageTag: "te", name: "తెలుగు", direction: "ltr", status: "draft" },
  { id: "ur", languageTag: "ur", name: "اردو", direction: "rtl", status: "draft" },
  { id: "dz", languageTag: "dz", name: "རྫོང་ཁ", direction: "ltr", status: "draft" },
  { id: "si", languageTag: "si", name: "සිංහල", direction: "ltr", status: "draft" },
  { id: "my", languageTag: "my", name: "မြန်မာ", direction: "ltr", status: "draft" },
  { id: "dv", languageTag: "dv", name: "ދިވެހި", direction: "rtl", status: "draft" },
  { id: "ps", languageTag: "ps", name: "پښتو", direction: "rtl", status: "draft" },
  { id: "es", languageTag: "es", name: "Español", direction: "ltr", status: "draft" },
  { id: "fr", languageTag: "fr", name: "Français", direction: "ltr", status: "draft" },
  { id: "ar", languageTag: "ar", name: "العربية", direction: "rtl", status: "draft" },
  { id: "pt", languageTag: "pt", name: "Português", direction: "ltr", status: "draft" },
  { id: "zh-cn", languageTag: "zh-CN", name: "简体中文", direction: "ltr", status: "draft" },
  { id: "ja", languageTag: "ja", name: "日本語", direction: "ltr", status: "draft" },
  { id: "sv", languageTag: "sv", name: "Svenska", direction: "ltr", status: "draft" },
  { id: "ru", languageTag: "ru", name: "Русский", direction: "ltr", status: "draft" },
  { id: "de", languageTag: "de", name: "Deutsch", direction: "ltr", status: "draft" },
  { id: "ko", languageTag: "ko", name: "한국어", direction: "ltr", status: "draft" },
  { id: "id", languageTag: "id", name: "Bahasa Indonesia", direction: "ltr", status: "draft" },
] as const;

export type DocumentationLocaleId = (typeof DOC_LOCALES)[number]["id"];
export type DocumentationLocale = (typeof DOC_LOCALES)[number];

const catalogLoaders: Record<
  DocumentationLocaleId,
  () => Promise<{ default: DocumentationCopy }>
> = {
  en: () => import("./locales/en.json"),
  as: () => import("./locales/as.json"),
  bn: () => import("./locales/bn.json"),
  brx: () => import("./locales/brx.json"),
  doi: () => import("./locales/doi.json"),
  gu: () => import("./locales/gu.json"),
  hi: () => import("./locales/hi.json"),
  kn: () => import("./locales/kn.json"),
  ks: () => import("./locales/ks.json"),
  kok: () => import("./locales/kok.json"),
  mai: () => import("./locales/mai.json"),
  ml: () => import("./locales/ml.json"),
  mni: () => import("./locales/mni.json"),
  mr: () => import("./locales/mr.json"),
  ne: () => import("./locales/ne.json"),
  or: () => import("./locales/or.json"),
  pa: () => import("./locales/pa.json"),
  sa: () => import("./locales/sa.json"),
  sat: () => import("./locales/sat.json"),
  sd: () => import("./locales/sd.json"),
  ta: () => import("./locales/ta.json"),
  te: () => import("./locales/te.json"),
  ur: () => import("./locales/ur.json"),
  dz: () => import("./locales/dz.json"),
  si: () => import("./locales/si.json"),
  my: () => import("./locales/my.json"),
  dv: () => import("./locales/dv.json"),
  ps: () => import("./locales/ps.json"),
  es: () => import("./locales/es.json"),
  fr: () => import("./locales/fr.json"),
  ar: () => import("./locales/ar.json"),
  pt: () => import("./locales/pt.json"),
  "zh-cn": () => import("./locales/zh-cn.json"),
  ja: () => import("./locales/ja.json"),
  sv: () => import("./locales/sv.json"),
  ru: () => import("./locales/ru.json"),
  de: () => import("./locales/de.json"),
  ko: () => import("./locales/ko.json"),
  id: () => import("./locales/id.json"),
};

const supportedListTypes = new Set(["ordered", "unordered", "checklist"]);
const supportedCalloutTones = new Set(["info", "warning"]);

export function getDocumentationLocale(id: string): DocumentationLocale | undefined {
  return DOC_LOCALES.find((locale) => locale.id === id);
}

export function getDocumentationPath(id: DocumentationLocaleId): string {
  return id === "en" ? "/docs" : `/docs/${id}`;
}

export async function getDocumentationCopy(
  id: DocumentationLocaleId,
): Promise<DocumentationCopy> {
  const catalog = await catalogLoaders[id]();
  for (const section of catalog.default.sections) {
    if (section.items && !supportedListTypes.has(section.listType ?? "")) {
      throw new Error(
        `Documentation locale "${id}" has an unsupported list type in section "${section.id}".`,
      );
    }
    if (section.callout && !supportedCalloutTones.has(section.callout.tone)) {
      throw new Error(
        `Documentation locale "${id}" has an unsupported callout tone in section "${section.id}".`,
      );
    }
  }
  return catalog.default;
}

export function getDocumentationAlternateLinks():
  | { baseUrl: string; languages: Record<string, string> }
  | undefined {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!siteUrl) return undefined;

  const baseUrl = new URL(siteUrl);
  if (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_SITE_URL must use HTTP or HTTPS.");
  }

  return {
    baseUrl: baseUrl.origin,
    languages: Object.fromEntries(
      DOC_LOCALES.map(({ id, languageTag }) => [
        languageTag,
        new URL(getDocumentationPath(id), baseUrl.origin).toString(),
      ]),
    ),
  };
}
