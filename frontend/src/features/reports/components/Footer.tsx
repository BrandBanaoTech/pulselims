import type { ReportLab } from "../api/report.services";
import type { ReportRecord } from "../api/report.services";
import type { ReportTemplatePreset } from "@/features/templates/reportTemplates";
import { QRCodeSVG } from "qrcode.react";

interface FooterProps {
  labData: ReportLab;
  template: ReportTemplatePreset;
  reportStatus: ReportRecord["status"];
  verificationUrl?: string | null;
  verificationOnly?: boolean;
}

export default function Footer({
  labData,
  template,
  reportStatus,
  verificationUrl,
  verificationOnly = false,
}: FooterProps) {
  const isReleased = reportStatus === "released";

  if (verificationOnly) {
    if (!isReleased || !verificationUrl) return null;
    return (
      <div className="report-verification mt-4 flex justify-end break-inside-avoid">
        <div className="text-center">
          <QRCodeSVG
            value={verificationUrl}
            size={76}
            level="H"
            includeMargin
            title="QR code to verify this released report"
          />
          <p className="mt-1 text-[7px] font-bold uppercase tracking-wide text-gray-600">
            Scan to verify
          </p>
        </div>
      </div>
    );
  }

  return (
    <footer
      className={`report-footer mt-auto break-inside-avoid ${template.density === "compact" ? "pt-3" : "pt-6"} border-t-[1.5px]`}
      style={{ borderColor: template.primary_color, fontFamily: template.font_family }}
    >
      <div className="grid grid-cols-2 gap-8 items-end">
        <div className="flex items-end gap-3 text-[10px] text-gray-700">
          {isReleased && verificationUrl && (
            <div className="shrink-0 text-center">
              <QRCodeSVG
                value={verificationUrl}
                size={76}
                level="H"
                includeMargin
                title="QR code to verify this released report"
              />
              <p className="mt-1 text-[7px] font-bold uppercase tracking-wide text-gray-600">
                Scan to verify
              </p>
            </div>
          )}
          {!isReleased && (
            <p className="max-w-44">Not released; do not share or use for clinical decisions.</p>
          )}
        </div>

        <div className="flex flex-col items-end text-right">
          <div className="h-12 w-48 border-b border-dashed border-gray-400 mb-1 flex items-end justify-end pb-1">
            {labData.director_signature_url && (
              <img src={labData.director_signature_url} alt="Authorized signatory signature" className="h-10 object-contain" />
            )}
          </div>
          <p className="font-bold text-xs text-black uppercase">{labData.director_name || "Authorized Signatory"}</p>
          <p className="text-[10px] text-gray-600">Authorized Signatory</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col items-center justify-center border-t border-gray-300 pt-3">
        <p className="text-[11px] font-bold tracking-widest uppercase mb-1" style={{ color: template.primary_color }}>*** End of Report ***</p>
        <p className="text-[9px] text-gray-500 text-center max-w-2xl">
          {labData.report_footer_text || (isReleased
            ? "This electronically generated report reflects results approved and released by authorized laboratory staff."
            : "This report is not released and is not for clinical use.")}
        </p>
      </div>
    </footer>
  );
}