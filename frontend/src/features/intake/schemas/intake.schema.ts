import { z } from "zod";

// ==========================================
// 1. ENUMS
// ==========================================
export const IntakeStatusEnum = z.enum([
  "registered",
  "sample_collected",
  "sample_received",
  "sample_rejected",
  "processing",
  "verification",
  "ready",
  "completed",
  "cancelled",
]);
export const PriorityEnum = z.enum(["Routine", "Urgent", "STAT"]);
export const GenderEnum = z.enum(["M", "F", "Other"]);
export const PaymentStatusEnum = z.enum(["Unpaid", "Partial", "Paid", "Refunded"]);
export const PaymentMethodEnum = z.enum(["Cash", "UPI", "Card", "Net_Banking", "Insurance", "none"]);
export const DiscountTypeEnum = z.enum(["percentage", "flat", "none"]);

// ==========================================
// 2. CORE RECORD SCHEMA (What the API returns)
// ==========================================
export const IntakeRecordSchema = z.object({
  id: z.uuid(),
  lab_id: z.string(),
  accession_number: z.string(),
  
  // Demographics
  patient_name: z.string(),
  patient_phone: z.string(),
  patient_email: z.email().nullable().optional(),
  patient_age: z.number().min(0).max(120),
  patient_gender: GenderEnum,
  patient_address: z.string().nullable().optional(),
  
  // Clinical
  priority: PriorityEnum,
  referring_doctor: z.string().nullable().optional(),
  referring_doctor_id: z.string().nullable().optional(),
  clinical_notes: z.string().nullable().optional(),
  test_ids: z.array(z.string()),
  tests: z.array(z.string()),
  status: IntakeStatusEnum,
  intake_date: z.iso.datetime(),
  sample_collection_date: z.iso.datetime().nullable().optional(),
  sample_received_at: z.iso.datetime().nullable().optional(),
  processing_started_at: z.iso.datetime().nullable().optional(),
  verification_started_at: z.iso.datetime().nullable().optional(),
  ready_at: z.iso.datetime().nullable().optional(),
  completed_at: z.iso.datetime().nullable().optional(),
  cancelled_at: z.iso.datetime().nullable().optional(),
  report_released_at: z.iso.datetime().nullable().optional(),
  turnaround_due_at: z.iso.datetime().nullable().optional(),
  rejection_reason: z.string().nullable().optional(),
  
  // Billing
  payment_status: PaymentStatusEnum,
  payment_method: PaymentMethodEnum,
  discount_type: DiscountTypeEnum,
  discount_value: z.number().min(0),
  gross_amount: z.number().min(0),
  discount_amount: z.number().min(0),
  net_amount: z.number().min(0),
  paid_amount: z.number().min(0),
  balance_due: z.number().min(0),
});

// ==========================================
// 3. CREATION PAYLOAD SCHEMA (What we send to the API)
// ==========================================
export const CreateIntakeSchema = z.object({
  patient: z.object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    age: z.number().min(0).max(120),
    gender: GenderEnum,
    phone: z.string().min(10, "Valid phone number required"),
    email: z.email().optional(),
  }),
  clinical: z.object({
    priority: PriorityEnum,
    doctor_id: z.uuid().optional(),
    test_ids: z.array(z.string()).min(1, "At least one test is required"),
  }),
  billing: z.object({
    payment_status: PaymentStatusEnum,
    payment_method: PaymentMethodEnum,
    discount_type: DiscountTypeEnum,
    discount_value: z.number().min(0),
    paid_amount: z.number().min(0),
  })
});

// ==========================================
// 4. INFERRED TYPESCRIPT TYPES
// ==========================================
export type IntakeRecord = z.infer<typeof IntakeRecordSchema>;
export type CreateIntakePayload = z.infer<typeof CreateIntakeSchema>;