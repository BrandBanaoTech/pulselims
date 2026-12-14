import { api } from "@/lib/axios";

export type DashboardIntakeStatus =
  | "registered"
  | "sample_collected"
  | "sample_received"
  | "sample_rejected"
  | "processing"
  | "verification"
  | "ready"
  | "completed"
  | "cancelled";

export interface DashboardAnalytics {
  period_days: number;
  start_date: string;
  end_date: string;
  metrics: {
    intakes_registered: number;
    reports_released: number;
    payments_collected: number;
    outstanding_balance: number;
    active_queue: number;
    ready_queue: number;
    average_turnaround_hours: number | null;
  };
  daily_activity: {
    date: string;
    intake_count: number;
    reports_released: number;
    payments_collected: number;
  }[];
  workflow: { status: DashboardIntakeStatus; count: number }[];
  top_tests: { name: string; count: number }[];
  recent_intakes: {
    id: string;
    accession_number: string;
    patient_name: string;
    status: DashboardIntakeStatus;
    intake_date: string;
    payment_status: "Unpaid" | "Partial" | "Paid" | "Refunded";
    balance_due: number;
  }[];
}

export const dashboardService = {
  getAnalytics: async (periodDays: number): Promise<DashboardAnalytics> => {
    const response = await api.get<DashboardAnalytics>("/intakes/analytics", {
      params: { period_days: periodDays },
    });
    return response.data;
  },
};
