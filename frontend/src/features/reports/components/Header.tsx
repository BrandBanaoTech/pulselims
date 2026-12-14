import type { ReportLab } from "../api/report.services";
import type { ReportTemplatePreset } from "@/features/templates/reportTemplates";

interface HeaderProps {
    labData: ReportLab;
    template: ReportTemplatePreset;
}

const headerLayouts = {
  "left-aligned": "flex-row text-left",
  centered: "flex-col items-center text-center gap-3",
  split: "flex-row justify-between text-left items-center",
};

export default function Header({ labData, template }: HeaderProps) {
    const formatAddress = (address?: ReportLab["address"]) => {
        if (!address) return "Address not configured";
        const addressParts = [
        address.street_1, address.street_2, address.city,
        `${address.state || ""} ${address.postal_code || address.zip_code || ""}`.trim(), address.country,
        ];
        return addressParts.filter(Boolean).join(", ") || "Address not configured";
    };
    
  return (
  <header
    className={`report-header flex ${template.density === "compact" ? "pb-2 mb-2 border-b-2" : "pb-4 mb-4 border-b-[3px]"} ${headerLayouts[template.header_layout]}`}
    style={{ borderColor: template.primary_color, fontFamily: template.font_family }}
  >
    <div className={`${template.header_layout === "split" ? "order-1" : ""} ${template.header_layout === "centered" ? "w-full" : ""}`}>
      <h1 className="text-3xl font-black tracking-tight uppercase" style={{ color: template.primary_color }}>
        {labData?.name || "PulseLIMS Diagnostics"}
      </h1>
      {labData.report_header_text && (
        <p className="text-xs font-semibold mt-1" style={{ color: template.secondary_color }}>
          {labData.report_header_text}
        </p>
      )}
      <p className="text-[11px] font-bold text-gray-700 mt-1 uppercase tracking-wider">
        {labData?.license_number ? `License / accreditation: ${labData.license_number}` : "Laboratory diagnostics"}
      </p>
      <p className="text-[11px] mt-1 max-w-md" style={{ color: template.secondary_color }}>
        {formatAddress(labData.address)}
      </p>
      <p className="text-[11px] mt-0.5 font-medium" style={{ color: template.secondary_color }}>
        {[labData?.contact_phone, labData?.support_email, labData?.website].filter(Boolean).join(" | ")}
      </p>
    </div>
    {labData?.logo_url && (
      <div className={`${template.header_layout === "split" ? "order-2" : ""}`}>
        <img src={labData.logo_url} alt="Lab Logo" className={`${template.density === "compact" ? "h-12" : "h-16"} w-auto object-contain`} />
      </div>
    )}
  </header>
);
}