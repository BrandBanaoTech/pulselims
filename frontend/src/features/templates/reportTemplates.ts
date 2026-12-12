export interface ReportTemplatePreset {
  id: string;
  name: string;
  description: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  header_layout: "left-aligned" | "centered" | "split";
  font_family: string;
  density: "standard" | "compact" | "minimal";
}

export type BuiltInReportTemplateId =
  | "classic-clinical"
  | "modern-diagnostic"
  | "compact-results"
  | "preprinted-stationery";

export interface CustomReportTemplate {
  id: string;
  name: string;
  base_template_id: BuiltInReportTemplateId;
  primary_color: string;
  accent_color: string;
}

export interface ReportTemplateSettings {
  selected_template_id: string;
  print_header: boolean;
  print_footer: boolean;
  custom_templates: CustomReportTemplate[];
}

export const REPORT_TEMPLATE_PRESETS = [
  {
    id: "classic-clinical",
    name: "Classic Clinical",
    description: "Traditional, high-contrast pathology report.",
    primary_color: "#1e3a8a",
    secondary_color: "#475569",
    accent_color: "#059669",
    header_layout: "split",
    font_family: "Arial, sans-serif",
    density: "standard",
  },
  {
    id: "modern-diagnostic",
    name: "Modern Diagnostic",
    description: "Clean branded layout with a modern teal accent.",
    primary_color: "#0f766e",
    secondary_color: "#475569",
    accent_color: "#2563eb",
    header_layout: "left-aligned",
    font_family: "Arial, sans-serif",
    density: "standard",
  },
  {
    id: "compact-results",
    name: "Compact Results",
    description: "Space-efficient layout for longer result panels.",
    primary_color: "#334155",
    secondary_color: "#475569",
    accent_color: "#0f766e",
    header_layout: "centered",
    font_family: "Arial, sans-serif",
    density: "compact",
  },
  {
    id: "preprinted-stationery",
    name: "Pre-printed Stationery",
    description: "Minimal branding for reports printed on lab stationery.",
    primary_color: "#1f2937",
    secondary_color: "#475569",
    accent_color: "#1e40af",
    header_layout: "left-aligned",
    font_family: "Arial, sans-serif",
    density: "minimal",
  },
] as const satisfies readonly ReportTemplatePreset[];

export const DEFAULT_REPORT_TEMPLATE_SETTINGS: ReportTemplateSettings = {
  selected_template_id: "classic-clinical",
  print_header: true,
  print_footer: true,
  custom_templates: [],
};

export function normalizeReportTemplateSettings(
  settings?: Partial<ReportTemplateSettings> | null
): ReportTemplateSettings {
  return {
    ...DEFAULT_REPORT_TEMPLATE_SETTINGS,
    ...settings,
    custom_templates: settings?.custom_templates || [],
  };
}

export function resolveReportTemplate(
  settings?: Partial<ReportTemplateSettings> | null
): ReportTemplatePreset {
  const normalized = normalizeReportTemplateSettings(settings);
  const custom = normalized.custom_templates.find(
    (template) => template.id === normalized.selected_template_id
  );
  const base = REPORT_TEMPLATE_PRESETS.find(
    (template) => template.id === (custom?.base_template_id || normalized.selected_template_id)
  ) || REPORT_TEMPLATE_PRESETS[0];

  if (!custom) return base;

  return {
    ...base,
    id: custom.id,
    name: custom.name,
    primary_color: custom.primary_color,
    accent_color: custom.accent_color,
  };
}
