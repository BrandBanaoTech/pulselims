import type { ReportLab } from "../api/report.services";
import type { ReportTemplatePreset } from "@/features/templates/reportTemplates";

interface FooterProps {
  labData: ReportLab;
  approvedBy?: string | null;
  template: ReportTemplatePreset;
}

export default function Footer({ labData, approvedBy, template }: FooterProps) {
  return (
    <footer
      className={`report-footer mt-auto break-inside-avoid ${template.density === "compact" ? "pt-3" : "pt-6"} border-t-[1.5px]`}
      style={{ borderColor: template.primary_color, fontFamily: template.font_family }}
    >
      <div className="grid grid-cols-2 gap-8 items-end">
        <div className="text-[10px] text-gray-700">
          <div>
            <p className="font-bold uppercase" style={{ color: template.primary_color }}>Report approval</p>
            <p>Approved by {approvedBy || "authorized laboratory staff"}</p>
            {labData.license_number && <p>Laboratory license: {labData.license_number}</p>}
          </div>
        </div>

        <div className="flex flex-col items-end text-right">
          <div className="h-12 w-48 border-b border-dashed border-gray-400 mb-1 flex items-end justify-end pb-1">
            {labData.director_signature_url && (
              <img src={labData.director_signature_url} alt="Authorized signatory signature" className="h-10 object-contain" />
            )}
          </div>
          <p className="font-bold text-xs text-black uppercase">{labData.director_name || approvedBy || "Authorized Signatory"}</p>
          <p className="text-[10px] text-gray-600">Authorized Signatory</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col items-center justify-center border-t border-gray-300 pt-3">
        <p className="text-[11px] font-bold tracking-widest uppercase mb-1" style={{ color: template.primary_color }}>*** End of Report ***</p>
        <p className="text-[9px] text-gray-500 text-center max-w-2xl">
          {labData.report_footer_text || "This electronically generated report was approved by authorized laboratory staff."}
        </p>
      </div>
    </footer>
  );
}