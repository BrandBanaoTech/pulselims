import { api } from "@/lib/axios";

export type LabRole = "owner" | "admin" | "reviewer" | "staff";
export type MembershipStatus = "PENDING" | "ACTIVE" | "SUSPENDED";

export interface TeamMember {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string;
  role: LabRole | "restricted";
  status: MembershipStatus;
  created_at: string;
  updated_at?: string | null;
}

export interface LabAccessEvent {
  id: string;
  action: string;
  actor_name: string | null;
  target_name: string | null;
  details: Record<string, string>;
  created_at: string;
}

export interface InvitationAcceptance {
  email: string;
  otp: string;
  full_name?: string;
  mobile?: string;
  password?: string;
}

const staffPath = (labId: string) => `/labs/${labId}/staff`;

export const teamService = {
  listMembers: async (labId: string): Promise<TeamMember[]> => {
    const response = await api.get<TeamMember[]>(staffPath(labId));
    return response.data;
  },

  inviteMember: async (
    labId: string,
    payload: { email: string; role: Exclude<LabRole, "owner"> },
  ): Promise<{
    message: string;
    expires_in_minutes: number;
    team_member_limit: number;
    team_members_used: number;
  }> => {
    const response = await api.post(`${staffPath(labId)}/invite`, payload);
    return response.data;
  },

  acceptInvitation: async (
    labId: string,
    payload: InvitationAcceptance,
  ): Promise<{ message: string }> => {
    const response = await api.post(`${staffPath(labId)}/accept`, payload);
    return response.data;
  },

  updateMember: async (
    labId: string,
    userId: string,
    payload: { role?: Exclude<LabRole, "owner">; status?: MembershipStatus },
  ): Promise<TeamMember> => {
    const response = await api.patch<TeamMember>(
      `${staffPath(labId)}/${userId}`,
      payload,
    );
    return response.data;
  },

  removeMember: async (labId: string, userId: string): Promise<void> => {
    await api.delete(`${staffPath(labId)}/${userId}`);
  },

  revokeInvitation: async (labId: string, invitationId: string): Promise<void> => {
    await api.delete(`${staffPath(labId)}/invitation/${invitationId}`);
  },

  getAudit: async (labId: string): Promise<LabAccessEvent[]> => {
    const response = await api.get<LabAccessEvent[]>(`${staffPath(labId)}/audit`);
    return response.data;
  },
};
