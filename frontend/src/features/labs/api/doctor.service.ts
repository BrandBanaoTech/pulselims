import { api } from "@/lib/axios";

export interface DoctorRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  registration_number: string | null;
  clinic_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface DoctorPayload {
  name: string;
  email: string;
  phone?: string;
  registration_number?: string;
  clinic_name?: string;
}

export const doctorService = {
  list: async (includeInactive = false): Promise<DoctorRecord[]> => {
    const response = await api.get<DoctorRecord[]>("/doctors", {
      params: includeInactive ? { include_inactive: true } : undefined,
    });
    return response.data;
  },

  create: async (payload: DoctorPayload): Promise<DoctorRecord> => {
    const response = await api.post<DoctorRecord>("/doctors", payload);
    return response.data;
  },

  update: async (
    doctorId: string,
    payload: Partial<DoctorPayload> & { is_active?: boolean },
  ): Promise<DoctorRecord> => {
    const response = await api.patch<DoctorRecord>(`/doctors/${doctorId}`, payload);
    return response.data;
  },

  remove: async (doctorId: string): Promise<void> => {
    await api.delete(`/doctors/${doctorId}`);
  },
};
