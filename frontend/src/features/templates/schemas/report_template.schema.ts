export interface TemplateLayoutConfig {
  header_height_mm: number;
  footer_height_mm: number;
  show_nabl_accreditation: boolean;
  signature_mode: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  header_layout: "left-aligned" | "centered" | "split";
  font_family: string;
}

export interface ReportTemplateResponse {
  id: string;
  lab_id: string;
  name: string;
  code: string;
  department: string;
  is_default: boolean;
  layout_config: TemplateLayoutConfig;
  created_at: string;
}


// import { api } from "@/lib/axios";

// export interface ReportTemplateLayoutConfig {
//   header_height_mm: number;
//   footer_height_mm: number;
//   show_nabl_accreditation: boolean;
//   signature_mode: string;
//   font_family: string;
// }

// export interface ReportTemplate {
//   id: string;
//   lab_id: string;
//   name: string;
//   code: string;
//   department: string;
//   is_default: boolean;
//   layout_config: ReportTemplateLayoutConfig;
//   created_at: string; // Serialized from ISO date string
// }


// export const reportTemplateService = {
//   async getTemplates(): Promise<ReportTemplate[]> {
//     const response = await api.get("/report-templates");
//     return response.data;
//   },
// };