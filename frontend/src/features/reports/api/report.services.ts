import { api } from "@/lib/axios";
import type { ReportTemplateSettings } from "@/features/templates/reportTemplates";

export type ReportIntakeStatus =
  | "registered"
  | "sample_collected"
  | "sample_received"
  | "sample_rejected"
  | "processing"
  | "verification"
  | "ready"
  | "completed"
  | "cancelled";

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
  intake_status: ReportIntakeStatus;
  accession_number: string;
  patient_name: string;
  patient_age: number;
  patient_gender: string;
  patient_phone: string;
  patient_email: string | null;
  patient_address: string | null;
  referring_doctor: string | null;
  referring_doctor_id: string | null;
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
  status: "draft" | "reviewed" | "approved" | "released";
  verification_url?: string | null;
  version_number: number;
  amended_from_id: string | null;
  clinical_notes: string;
  created_at: string | null;
  updated_at: string | null;
  updated_by: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  approved_at: string | null;
  approved_by: string | null;
  released_at: string | null;
  released_by: string | null;
  history: {
    action: string;
    actor_id: string | null;
    actor_name: string;
    created_at: string;
  }[];
  intake: ReportIntake;
  lab: ReportLab;
  groups: ReportGroup[];
}

export interface ReportVerification {
  valid: boolean;
  lab_name: string | null;
  version_number: number | null;
  released_at: string | null;
}

export interface ReportDraftPayload {
  clinical_notes: string;
  results: {
    lab_test_id: string;
    parameter_id: string;
    result_value: string;
  }[];
}

export interface ReportReviewNote {
  id: string;
  message: string;
  created_at: string;
}

export interface ReportShare {
  id: string;
  recipient_type: "patient" | "doctor";
  recipient_name: string;
  recipient_email: string;
  purpose: string;
  created_at: string;
  expires_at: string;
  accessed_at: string | null;
  revoked_at: string | null;
  review_notes: ReportReviewNote[];
}

export interface CreatedReportShare {
  message: string;
  secure_url: string;
  recipient_email: string;
  recipient_phone: string | null;
  expires_at: string;
  whatsapp_message: string;
}

export interface ActiveReportReviewer {
  user_id: string;
  full_name: string;
}

export interface PendingReportReview {
  report_id: string;
  intake_id: string;
  accession_number: string;
  patient_name: string;
  patient_age: number;
  patient_gender: string;
  pending_since: string;
  reviewers: ActiveReportReviewer[];
}

export interface PendingReviewQueue {
  items: PendingReportReview[];
  total: number;
  limit: number;
  offset: number;
}

export const reportService = {
  getPendingReviews: async (offset = 0): Promise<PendingReviewQueue> => {
    const response = await api.get<PendingReviewQueue>("/reports/pending-review", {
      params: { limit: 50, offset },
    });
    return response.data;
  },

  getReport: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.get<ReportRecord>(`/reports/${intakeId}`);
    return response.data;
  },

  heartbeatReviewPresence: async (
    intakeId: string,
    sessionId: string,
  ): Promise<{ reviewers: ActiveReportReviewer[] }> => {
    const response = await api.post<{ reviewers: ActiveReportReviewer[] }>(
      `/reports/${intakeId}/review-presence`,
      { session_id: sessionId },
    );
    return response.data;
  },

  leaveReviewPresence: async (intakeId: string, sessionId: string): Promise<void> => {
    await api.delete(`/reports/${intakeId}/review-presence/${sessionId}`);
  },

  saveDraft: async (intakeId: string, payload: ReportDraftPayload): Promise<ReportRecord> => {
    const response = await api.put<ReportRecord>(`/reports/${intakeId}`, payload);
    return response.data;
  },

  approve: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.post<ReportRecord>(`/reports/${intakeId}/approve`);
    return response.data;
  },

  review: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.post<ReportRecord>(`/reports/${intakeId}/review`);
    return response.data;
  },

  release: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.post<ReportRecord>(`/reports/${intakeId}/release`);
    return response.data;
  },

  createAmendment: async (intakeId: string): Promise<ReportRecord> => {
    const response = await api.post<ReportRecord>(`/reports/${intakeId}/amendment`);
    return response.data;
  },

  createShare: async (
    intakeId: string,
    payload: {
      recipient_type: "patient" | "doctor";
      doctor_id?: string;
      recipient_email?: string;
      patient_consent_confirmed: boolean;
    },
  ): Promise<CreatedReportShare> => {
    const response = await api.post<CreatedReportShare>(`/reports/${intakeId}/share`, payload);
    return response.data;
  },

  listShares: async (intakeId: string): Promise<ReportShare[]> => {
    const response = await api.get<ReportShare[]>(`/reports/${intakeId}/shares`);
    return response.data;
  },

  revokeShare: async (intakeId: string, shareId: string): Promise<void> => {
    await api.post(`/reports/${intakeId}/shares/${shareId}/revoke`);
  },

  verifyReleasedReport: async (
    reportId: string,
    version: number,
    signature: string,
  ): Promise<ReportVerification> => {
    const response = await api.get<ReportVerification>(
      `/reports/verify/${reportId}/${version}`,
      { params: { signature } },
    );
    return response.data;
  },
};
