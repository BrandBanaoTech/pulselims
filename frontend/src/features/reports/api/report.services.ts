import { api } from "@/lib/axios";

export interface ReportResult {
    groupName: string;
    parameters: {
        id: string;
        name: string;
        result: string;
        flag: string;
        unit: string;
        referenceValue: string;
    }[];
}

export const reportService = {
    
    getResults: async (intakeId: string) => {
        const response = await api.get(`/reports/${intakeId}`);
        return response.data as ReportResult[];
    }
}