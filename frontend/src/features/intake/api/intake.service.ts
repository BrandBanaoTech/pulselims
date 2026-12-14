import { api } from "@/lib/axios";

// ==========================================
// 1. ENUMS (Exact FastAPI Backend Match)
// ==========================================
export type GenderEnum = "M" | "F" | "Other";
export type PriorityEnum = "Routine" | "Urgent" | "STAT";
export type DiscountTypeEnum = "percentage" | "flat" | "none";
export type PaymentMethodEnum = "Cash" | "UPI" | "Card" | "Net_Banking" | "Insurance" | "none";
export type PaymentStatusEnum = "Unpaid" | "Partial" | "Paid" | "Refunded";
export type IntakeStatusEnum =
  | "registered"
  | "sample_collected"
  | "sample_received"
  | "sample_rejected"
  | "processing"
  | "verification"
  | "ready"
  | "completed"
  | "cancelled";

// ==========================================
// 2. DTO INTERFACES
// ==========================================
export interface PatientPayload {
  name: string;
  age: number;
  gender: GenderEnum;
  phone: string;
  email?: string;
  address?: string;
}

export interface LabTest {
  id: string;
  code: string;
  name: string;
  department: string;
  price: number;
  tat: string;
}

export interface ClinicalPayload {
  priority: PriorityEnum;
  doctor_id?: string;
  doctor_reference?: string;
  clinical_notes?: string;
  test_ids: string[]; // UUID4 strings
}

export interface BillingPayload {
  payment_status: PaymentStatusEnum;
  payment_method: PaymentMethodEnum;
  discount_type: DiscountTypeEnum;
  discount_value: number;
  paid_amount: number;
}

export interface IntakeCreatePayload {
  patient: PatientPayload;
  clinical: ClinicalPayload;
  billing: BillingPayload;
}

export interface IntakeUpdatePayload {
  status?: IntakeStatusEnum;
  rejection_reason?: string;
  additional_payment?: number;
  payment_method?: PaymentMethodEnum;
  patient_name?: string;
  patient_phone?: string;
  patient_age?: number;
  patient_gender?: GenderEnum;
  patient_address?: string | null;
  referring_doctor_id?: string | null;
  priority?: PriorityEnum;
  clinical_notes?: string | null;
  test_ids?: string[];
  patient_email?: string | null;
  tests?: string[];
  billing?: BillingPayload;
}

export interface IntakeResponse {
  data: IntakeResponse;
  id: string; // UUID4
  lab_id: string;
  accession_number: string;
  
  patient_name: string;
  patient_phone: string;
  patient_email?: string | null;
  patient_age: number;
  patient_gender: GenderEnum;
  patient_address?: string | null;
  
  priority: PriorityEnum;
  referring_doctor?: string;
  referring_doctor_id?: string | null;
  clinical_notes?: string | null;
  test_ids: string[];
  
  status: IntakeStatusEnum;
  intake_date: string;
  sample_collection_date?: string;
  sample_received_at?: string | null;
  processing_started_at?: string | null;
  verification_started_at?: string | null;
  ready_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  report_released_at?: string | null;
  turnaround_due_at?: string | null;
  rejection_reason?: string | null;
  updated_at?: string;
  
  payment_status: PaymentStatusEnum;
  payment_method: PaymentMethodEnum;
  discount_type: DiscountTypeEnum;
  discount_value: number;
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  paid_amount: number;
  balance_due: number;
}

export interface PaymentCollectionRecord {
  id: string;
  intake_id: string;
  amount: number;
  payment_method: PaymentMethodEnum;
  collector_name: string | null;
  created_at: string;
}

export interface ListIntakesParams {
  status?: IntakeStatusEnum;
  phone?: string;
  limit?: number;
  offset?: number;
}

// ==========================================
// 3. SERVICE METHODS
// ==========================================
export const intakeService = {
  createIntake: async (payload: IntakeCreatePayload): Promise<IntakeResponse> => {
    const response = await api.post<IntakeResponse>("/intakes", payload);
    return response.data;
  },

  listIntakes: async (params?: ListIntakesParams): Promise<IntakeResponse[]> => {
    const response = await api.get<IntakeResponse[]>("/intakes", { params });
    return response.data;
  },

  updateIntake: async (intakeId: string, payload: IntakeUpdatePayload): Promise<IntakeResponse> => {
    const response = await api.put<IntakeResponse>(`/intakes/${intakeId}`, payload);
    return response.data;
  },

  collectBalance: async (
    intakeId: string,
    amount: number,
    paymentMethod: PaymentMethodEnum,
  ): Promise<IntakeResponse> => {
    const response = await api.put<IntakeResponse>(`/intakes/${intakeId}`, {
      additional_payment: amount,
      payment_method: paymentMethod,
    });
    return response.data;
  },

  listPaymentCollections: async (intakeId: string): Promise<PaymentCollectionRecord[]> => {
    const response = await api.get<PaymentCollectionRecord[]>(`/intakes/${intakeId}/payments`);
    return response.data;
  },

  cancelIntake: async (intakeId: string): Promise<void> => {
    await api.delete(`/intakes/${intakeId}`);
  }
};