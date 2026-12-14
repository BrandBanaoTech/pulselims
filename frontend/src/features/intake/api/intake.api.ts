import { api } from "@/lib/axios";
import { IntakeRecord, CreateIntakePayload } from "../schemas/intake.schema";
import type { IntakeUpdatePayload } from "./intake.service";

export interface IntakeHistoryItem {
  intake: IntakeRecord;
  released_at: string | null;
  report_version_number: number | null;
}

export interface SpecimenEvent {
  id: string;
  actor_name: string;
  action: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  created_at: string;
}

export interface IntakeHistoryResponse {
  items: IntakeHistoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface IntakeHistoryParams {
  search?: string;
  date_from?: string;
  date_to?: string;
  record_type?: "all" | "completed" | "cancelled";
  limit: number;
  offset: number;
}

/**
 * Service orchestrating all HTTP calls for the Intakes domain.
 */
export const intakeApi = {
  
  // Get all active intakes in the queue
  getAll: async (): Promise<IntakeRecord[]> => {
    const response = await api.get<IntakeRecord[]>('/intakes', {
      params: { exclude_completed: true, limit: 200 },
    });
    return response.data;
  },

  getHistory: async (params: IntakeHistoryParams): Promise<IntakeHistoryResponse> => {
    const response = await api.get<IntakeHistoryResponse>('/intakes/history', { params });
    return response.data;
  },

  getSpecimenEvents: async (id: string): Promise<SpecimenEvent[]> => {
    const response = await api.get<SpecimenEvent[]>(`/intakes/${id}/specimen-events`);
    return response.data;
  },

  // Get a single intake by ID
  getById: async (id: string): Promise<IntakeRecord> => {
    const response = await api.get<IntakeRecord>(`/intakes/${id}`);
    return response.data;
  },

  // Create a new intake
  create: async (payload: CreateIntakePayload): Promise<IntakeRecord> => {
    const response = await api.post<IntakeRecord>('/intakes', payload);
    return response.data;
  },

  // Update workflow status
  updateIntake: async (id: string, payload: IntakeUpdatePayload): Promise<IntakeRecord> => {
    const response = await api.put<IntakeRecord>(`/intakes/${id}`, payload);
    return response.data;
  },

  // Update workflow status
  updateStatus: async (id: string, payload: IntakeUpdatePayload): Promise<IntakeRecord> => {
    const response = await api.put<IntakeRecord>(`/intakes/${id}`, payload);
    return response.data;
  },

  // Process an additional balance payment
  collectBalance: async (id: string, amount: number, method: string): Promise<IntakeRecord> => {
    const response = await api.put<IntakeRecord>(`/intakes/${id}`, {
      additional_payment: amount,
      payment_method: method
    });
    return response.data;
  },

  // Cancel/Delete an intake
  delete: async (id: string): Promise<void> => {
    await api.delete(`/intakes/${id}`);
  }
};