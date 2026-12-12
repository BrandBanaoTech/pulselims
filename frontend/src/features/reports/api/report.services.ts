import { api } from "@/lib/axios";
import type { ReportTemplateSettings } from "@/features/templates/reportTemplates";

export interface ReportParameter {
  id: string;
  lab_test_id: string;
  name: string;
  unit: string;
  reference_value: string;
  reference_low: string | null;
  reference_high: string | null;
  value_type: "numeric" | "text";
  is_required: boolean;
  result_value: string;
  flag: "" | "Low" | "High" | "Normal";
}

export interface ReportGroup {
  lab_test_id: string;
  code: string;
  name: string;
  department: string;
  sample_type: string;
  parameters: ReportParameter[];
}

export interface ReportIntake {
  id: string;
  accession_number: string;
  patient_name: string;
  patient_age: number;
  patient_gender: string;
  patient_phone: string;
  patient_address: string | null;
  referring_doctor: string | null;
  clinical_notes: string | null;
  intake_date: string | null;
  sample_collection_date: string | null;
}

export interface ReportLab {
  id: string;
  name: string;
  license_number: string | null;
  support_email: string;
  contact_phone: string;
  website: string | null;
  logo_url: string | null;
  report_header_text: string | null;
  report_footer_text: string | null;
  report_template_settings?: ReportTemplateSettings | null;
  director_name: string | null;
  director_signature_url: string | null;
  address: {
    street_1?: string;
    street_2?: string | null;
    city?: string;
    state?: string;
    postal_code?: string;
    zip_code?: string;
    country?: string;
  } | null;
}

export interface ReportRecord {
  id: string | null;
  status: "draft" | "approved";
  clinical_notes: string;
  created_at: string | null;
  updated_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  intake: ReportIntake;
  lab: ReportLab;
  groups: ReportGroup[];
}

export interface ReportDraftPayload {
  clinical_notes: string;
  results: {
    lab_test_id: string;
    parameter_id: string;
    result_value: string;
  }[];
}

export const reportService = {
  getReport: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.get<ReportRecord>(`/reports/${intakeId}`);
    return response.data;
  },

  saveDraft: async (intakeId: string, payload: ReportDraftPayload): Promise<ReportRecord> => {
    const response = await api.put<ReportRecord>(`/reports/${intakeId}`, payload);
    return response.data;
  },

  approve: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.post<ReportRecord>(`/reports/${intakeId}/approve`);
    return response.data;
  },
};
