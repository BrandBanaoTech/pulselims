import type { LabAssistantCopy } from "./assistant-types";

export const ASSISTANT_LANGUAGE_OPTIONS = [
  { id: "en", name: "English", status: "source" },
  { id: "as", name: "অসমীয়া", status: "draft" },
  { id: "bn", name: "বাংলা", status: "draft" },
  { id: "brx", name: "बड़ो", status: "draft" },
  { id: "doi", name: "डोगरी", status: "draft" },
  { id: "gu", name: "ગુજરાતી", status: "draft" },
  { id: "hi", name: "हिन्दी", status: "draft" },
  { id: "kn", name: "ಕನ್ನಡ", status: "draft" },
  { id: "ks", name: "کٲشُر", status: "draft" },
  { id: "kok", name: "कोंकणी", status: "draft" },
  { id: "mai", name: "मैथिली", status: "draft" },
  { id: "ml", name: "മലയാളം", status: "draft" },
  { id: "mni", name: "ꯃꯤꯇꯩꯂꯣꯟ", status: "draft" },
  { id: "mr", name: "मराठी", status: "draft" },
  { id: "ne", name: "नेपाली", status: "draft" },
  { id: "or", name: "ଓଡ଼ିଆ", status: "draft" },
  { id: "pa", name: "ਪੰਜਾਬੀ", status: "draft" },
  { id: "sa", name: "संस्कृतम्", status: "draft" },
  { id: "sat", name: "ᱥᱟᱱᱛᱟᱲᱤ", status: "draft" },
  { id: "sd", name: "سنڌي", status: "draft" },
  { id: "ta", name: "தமிழ்", status: "draft" },
  { id: "te", name: "తెలుగు", status: "draft" },
  { id: "ur", name: "اردو", status: "draft" },
  { id: "dz", name: "རྫོང་ཁ", status: "draft" },
  { id: "si", name: "සිංහල", status: "draft" },
  { id: "my", name: "မြန်မာ", status: "draft" },
  { id: "dv", name: "ދިވެހި", status: "draft" },
  { id: "ps", name: "پښتو", status: "draft" },
  { id: "es", name: "Español", status: "draft" },
  { id: "fr", name: "Français", status: "draft" },
  { id: "ar", name: "العربية", status: "draft" },
  { id: "pt", name: "Português", status: "draft" },
  { id: "zh-cn", name: "简体中文", status: "draft" },
  { id: "ja", name: "日本語", status: "draft" },
  { id: "sv", name: "Svenska", status: "draft" },
  { id: "ru", name: "Русский", status: "draft" },
  { id: "de", name: "Deutsch", status: "draft" },
  { id: "ko", name: "한국어", status: "draft" },
  { id: "id", name: "Bahasa Indonesia", status: "draft" },
] as const;

export type LabAssistantLocaleId = (typeof ASSISTANT_LANGUAGE_OPTIONS)[number]["id"];
export type LabAssistantLocaleStatus = (typeof ASSISTANT_LANGUAGE_OPTIONS)[number]["status"];

type LocaleLoader = () => Promise<{ default: LabAssistantCopy }>;

const localeLoaders: Record<LabAssistantLocaleId, LocaleLoader> = {
  en: () => import("./assistant-locales/en.json"),
  as: () => import("./assistant-locales/as.json"),
  bn: () => import("./assistant-locales/bn.json"),
  brx: () => import("./assistant-locales/brx.json"),
  doi: () => import("./assistant-locales/doi.json"),
  gu: () => import("./assistant-locales/gu.json"),
  hi: () => import("./assistant-locales/hi.json"),
  kn: () => import("./assistant-locales/kn.json"),
  ks: () => import("./assistant-locales/ks.json"),
  kok: () => import("./assistant-locales/kok.json"),
  mai: () => import("./assistant-locales/mai.json"),
  ml: () => import("./assistant-locales/ml.json"),
  mni: () => import("./assistant-locales/mni.json"),
  mr: () => import("./assistant-locales/mr.json"),
  ne: () => import("./assistant-locales/ne.json"),
  or: () => import("./assistant-locales/or.json"),
  pa: () => import("./assistant-locales/pa.json"),
  sa: () => import("./assistant-locales/sa.json"),
  sat: () => import("./assistant-locales/sat.json"),
  sd: () => import("./assistant-locales/sd.json"),
  ta: () => import("./assistant-locales/ta.json"),
  te: () => import("./assistant-locales/te.json"),
  ur: () => import("./assistant-locales/ur.json"),
  dz: () => import("./assistant-locales/dz.json"),
  si: () => import("./assistant-locales/si.json"),
  my: () => import("./assistant-locales/my.json"),
  dv: () => import("./assistant-locales/dv.json"),
  ps: () => import("./assistant-locales/ps.json"),
  es: () => import("./assistant-locales/es.json"),
  fr: () => import("./assistant-locales/fr.json"),
  ar: () => import("./assistant-locales/ar.json"),
  pt: () => import("./assistant-locales/pt.json"),
  "zh-cn": () => import("./assistant-locales/zh-cn.json"),
  ja: () => import("./assistant-locales/ja.json"),
  sv: () => import("./assistant-locales/sv.json"),
  ru: () => import("./assistant-locales/ru.json"),
  de: () => import("./assistant-locales/de.json"),
  ko: () => import("./assistant-locales/ko.json"),
  id: () => import("./assistant-locales/id.json"),
};

export function isLabAssistantLocaleId(value: string): value is LabAssistantLocaleId {
  return Object.prototype.hasOwnProperty.call(localeLoaders, value);
}

export async function loadLabAssistantCopy(
  locale: LabAssistantLocaleId,
): Promise<LabAssistantCopy> {
  const catalog = await localeLoaders[locale]();
  return catalog.default;
}
