import { LabResponse } from "../api/lab.service";
import { ReportTemplates } from "@/features/templates/components/ReportTemplateSelector";

interface ReportTemplateTabProps {
  labData: LabResponse;
  canManage: boolean;
}

export default function ReportTemplateTab({ labData, canManage }: ReportTemplateTabProps) {
    // Header: logo, name, address, mobile, email
    // const lablogo = labData?.logo_url || "";
    // const labName = labData?.name || "PulseLIMS";
    // const labadd = labData?.address || "";
    // const labmobile = labData?.contact_phone || "";
    // const labemail = labData?.support_email || "";

    // Footer: sign, name
    // const dirsign = labData?.director_signature_url || "";
    // const dirname = labData?.director_name || "";

  return (
    <div>
      <ReportTemplates key={labData.id} labData={labData} canManage={canManage} />
        {/* <ReportTemplate labData={labData} /> */}
        {/* Header */}
        {/* {lablogo}
        {labadd.street_1}, 
        {labadd.street_2}, 
        {labadd.city}, 
        {labadd.state}, 
        {labadd.country}, 
        {labadd.postal_code}, 
        {labName}
        {labmobile}
        {labemail} */}

        {/* Intake , Petient Info */}

        {/* Footer */}
        {/* {dirsign},
        {dirsign} */}
    </div>
  );
}