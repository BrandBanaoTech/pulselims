import { useEffect, useState } from "react";

// --- TypeScript Interfaces ---
interface TemplateLayoutConfig {
  header_height_mm: number;
  footer_height_mm: number;
  show_nabl_accreditation: boolean;
  signature_mode: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  header_layout: "left-aligned" | "centered" | "split" | "sidebar-left";
  font_family: string;
  layout_variant?: "clinical_report" | "standard_invoice" | "sidebar_invoice";
  tax_display_mode?: string;
  bank_details_visible?: boolean;
}

interface ReportTemplateResponse {
  id: string;
  lab_id: string;
  name: string;
  code: string;
  department: string;
  is_default: boolean;
  layout_variant?: "clinical_report" | "standard_invoice" | "sidebar_invoice";
  layout_config: TemplateLayoutConfig;
  created_at: string;
}

interface LabAddress {
  street_1?: string;
  street_2?: string;
  city?: string;
  state?: string;
  zip_code?: string;
  country?: string;
}

interface ReportTemplateTabProps {
  labData?: {
    name?: string;
    logo_url?: string;
    address?: LabAddress;
    contact_phone?: string;
    mobile_2?: string;
    support_email?: string;
    website?: string;
    accreditation?: string;
  };
}

export function ReportTemplates({ labData }: ReportTemplateTabProps) {
  const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  useEffect(() => {
    fetch("http://localhost:8000/api/v1/templates", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch templates");
        return res.json();
      })
      .then((data: ReportTemplateResponse[]) => {
        setTemplates(data);
        if (data.length > 0) {
          const defaultTpl = data.find((t) => t.is_default) || data[0];
          setActiveTemplateId(defaultTpl.id);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load templates", err);
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const formatAddress = (address?: LabAddress) => {
    if (!address) return "123 Health Avenue, Medical District, Cityville, 100021";
    const addressParts = [
      address.street_1,
      address.street_2,
      address.city,
      `${address.state || ""} ${address.zip_code || ""}`.trim(),
      address.country,
    ];
    return addressParts.filter(Boolean).join(", ");
  };

  // --- ROBUST VARIANT RESOLVER & AUTO-DETECTOR ---
  const resolveVariant = (tpl: ReportTemplateResponse): "clinical_report" | "standard_invoice" | "sidebar_invoice" => {
    // 1. Check explicit configuration keys first
    if (tpl.layout_variant) return tpl.layout_variant;
    if (tpl.layout_config?.layout_variant) return tpl.layout_config.layout_variant;

    // 2. Intelligent Auto-Detection based on Code, Department, or Name keywords
    const code = (tpl.code || "").toUpperCase();
    const dept = (tpl.department || "").toLowerCase();
    const name = (tpl.name || "").toLowerCase();

    if (code.includes("INV") || dept.includes("billing") || dept.includes("accounts") || name.includes("invoice")) {
      return "standard_invoice";
    }
    if (code.includes("CORP") || dept.includes("corporate") || name.includes("corporate") || name.includes("sidebar")) {
      return "sidebar_invoice";
    }

    return "clinical_report";
  };

  // --- RENDER VARIANT 1: CLINICAL PATHOLOGY REPORT ---
  const renderClinicalReport = (tpl: ReportTemplateResponse, primary: string, accent: string) => (
    <div className="flex flex-col justify-between h-full text-[4.5px]">
      <div>
        {/* Patient Meta Block */}
        <div className="bg-slate-50 p-1.5 rounded border border-slate-200 text-slate-700 grid grid-cols-2 gap-1 mb-2">
          <div>
            <p><strong className="text-slate-900">Patient:</strong> John Doe (34Y/M)</p>
            <p><strong className="text-slate-900">Ref By:</strong> Dr. R. Sharma</p>
          </div>
          <div>
            <p><strong className="text-slate-900">Sample:</strong> Blood / Serum</p>
            <p><strong className="text-slate-900">Date:</strong> 12-Oct-2026</p>
          </div>
        </div>

        {/* Test Department Table */}
        <div className="space-y-1">
          <div
            className="text-[5px] font-bold uppercase tracking-wider px-1 py-0.5 border-l-2 text-slate-900 flex justify-between bg-slate-50"
            style={{ borderColor: primary }}
          >
            <span>{tpl.department}</span>
            <span className="text-slate-500 font-mono">{tpl.code}</span>
          </div>

          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600 font-bold">
                <th className="py-1">Test Name</th>
                <th className="py-1">Result</th>
                <th className="py-1">Unit</th>
                <th className="py-1">Biological Ref.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              <tr>
                <td className="py-1 font-medium">Hemoglobin</td>
                <td className="py-1 font-bold" style={{ color: accent }}>14.2</td>
                <td className="py-1 text-slate-500">g/dL</td>
                <td className="py-1 text-slate-500">13.0 - 17.0</td>
              </tr>
              <tr>
                <td className="py-1 font-medium">Total WBC</td>
                <td className="py-1">7,500</td>
                <td className="py-1 text-slate-500">/cumm</td>
                <td className="py-1 text-slate-500">4k - 11k</td>
              </tr>
              <tr>
                <td className="py-1 font-medium">Platelets</td>
                <td className="py-1">250k</td>
                <td className="py-1 text-slate-500">/cumm</td>
                <td className="py-1 text-slate-500">150k - 450k</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Clinical Footer */}
      <footer className="pt-2 border-t border-slate-200">
        <div className="flex justify-between items-end">
          <div className="w-4 h-4 border border-slate-300 bg-slate-50 flex items-center justify-center text-[3px] text-slate-400">
            QR
          </div>
          <div className="text-center">
            <div className="w-12 border-b border-dashed border-slate-400 mb-0.5"></div>
            <p className="font-bold text-[3.5px] text-slate-900">Dr. Sarah Jenkins, MD</p>
          </div>
        </div>
        {tpl.layout_config.show_nabl_accreditation && (
          <p className="text-[3px] text-center text-slate-500 mt-1">ISO 15189:2022 & NABL Accredited</p>
        )}
      </footer>
    </div>
  );

  // --- RENDER VARIANT 2: STANDARD TAX INVOICE ---
  const renderStandardInvoice = (tpl: ReportTemplateResponse, primary: string, accent: string) => (
    <div className="flex flex-col justify-between h-full text-[4.5px]">
      <div>
        {/* Invoice Top Details */}
        <div className="flex justify-between items-start mb-2 bg-slate-50 p-1.5 rounded border border-slate-200">
          <div>
            <p className="font-bold text-[5px] text-slate-900">INVOICE #AB2324-01</p>
            <p className="text-slate-500">Date: 12 Oct 2026</p>
          </div>
          <div className="text-right">
            <p className="font-bold text-slate-800">Billed To:</p>
            <p className="text-slate-600">Acme Healthcare Ltd.</p>
          </div>
        </div>

        {/* Invoice Services Table */}
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-300 text-slate-600 font-bold">
              <th className="py-1">Services / Tests</th>
              <th className="py-1 text-right">Qty</th>
              <th className="py-1 text-right">Rate</th>
              <th className="py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            <tr>
              <td className="py-1">Full Body Panel</td>
              <td className="py-1 text-right">1</td>
              <td className="py-1 text-right">$150.00</td>
              <td className="py-1 text-right">$150.00</td>
            </tr>
            <tr>
              <td className="py-1">RT-PCR Assay</td>
              <td className="py-1 text-right">2</td>
              <td className="py-1 text-right">$75.00</td>
              <td className="py-1 text-right">$150.00</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Invoice Totals & Payment Info */}
      <footer className="pt-2 border-t border-slate-200">
        <div className="flex justify-between font-bold text-[5px] mb-1">
          <span>Total Due:</span>
          <span style={{ color: accent }}>US$ 300.00</span>
        </div>
        <p className="text-[3px] text-slate-500 text-center">Payment terms: Net 15 days. Thank you for your business.</p>
      </footer>
    </div>
  );

  // --- RENDER VARIANT 3: CORPORATE SIDEBAR INVOICE ---
  const renderSidebarInvoice = (tpl: ReportTemplateResponse, primary: string, accent: string) => (
    <div className="flex h-full text-[4.5px]">
      {/* Left Sidebar Accent Panel */}
      <div className="w-[30%] bg-slate-900 text-white p-2 flex flex-col justify-between rounded-l-[1px]">
        <div>
          <p className="font-bold text-[5.5px] mb-1">INVOICE</p>
          <p className="text-[3.5px] text-slate-300">B2B Corporate Account</p>
        </div>
        <div className="text-[3px] text-slate-400">
          <p>Lab Branch #4</p>
          <p>Tax ID: US99281</p>
        </div>
      </div>

      {/* Right Main Content */}
      <div className="w-[70%] p-2 flex flex-col justify-between">
        <div>
          <div className="flex justify-between mb-2">
            <div>
              <p className="font-bold text-slate-800">Client: City Hospital</p>
              <p className="text-slate-500">Ref: CORP-INV-99</p>
            </div>
            <div className="text-right">
              <span className="bg-emerald-100 text-emerald-800 px-1 py-0.5 rounded text-[3px] font-bold">PAID</span>
            </div>
          </div>

          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600 font-bold">
                <th className="py-1">Description</th>
                <th className="py-1 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              <tr>
                <td className="py-1">Diagnostic Batch A</td>
                <td className="py-1 text-right">$1,200.00</td>
              </tr>
              <tr>
                <td className="py-1">Pathology Consultation</td>
                <td className="py-1 text-right">$350.00</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 pt-1 flex justify-between font-bold text-[5px]">
          <span>Grand Total:</span>
          <span style={{ color: accent }}>$1,550.00</span>
        </div>
      </div>
    </div>
  );

  // Router for selecting preview layout
  const renderTemplatePreview = (tpl: ReportTemplateResponse, primary: string, accent: string) => {
    const variant = resolveVariant(tpl);
    switch (variant) {
      case "standard_invoice":
        return renderStandardInvoice(tpl, primary, accent);
      case "sidebar_invoice":
        return renderSidebarInvoice(tpl, primary, accent);
      case "clinical_report":
      default:
        return renderClinicalReport(tpl, primary, accent);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 text-xs font-medium">
        Loading professional report templates...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs">
        <strong>Error:</strong> {error}
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-7xl mx-auto font-sans p-4">
      {/* --- Section Header --- */}
      <div className="flex justify-between items-center border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
            Professional Pathology Templates & Invoices ({templates.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-variant layouts for clinical diagnostics, patient bills, and corporate invoices
          </p>
        </div>
      </div>

      {/* --- Templates Grid --- */}
      {templates.length === 0 ? (
        <div className="text-center py-16 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-400 text-xs">
          No templates registered in the system.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {templates.map((tpl) => {
            const isSelected = activeTemplateId === tpl.id;
            const primary = tpl.layout_config.primary_color || "#1e40af";
            const accent = tpl.layout_config.accent_color || "#059669";
            const currentVariant = resolveVariant(tpl);

            return (
              <div
                key={tpl.id}
                onClick={() => setActiveTemplateId(tpl.id)}
                className={`group relative flex flex-col items-center bg-white p-5 rounded-2xl border transition-all duration-300 cursor-pointer ${
                  isSelected
                    ? "border-blue-600 shadow-lg ring-2 ring-blue-500/20"
                    : "border-slate-200 hover:border-slate-300 hover:shadow-md"
                }`}
              >
                {/* Default Template Badge */}
                {tpl.is_default && (
                  <span className="absolute top-3 right-3 bg-emerald-100 text-emerald-800 text-[9px] font-bold px-2 py-0.5 rounded-full z-10">
                    DEFAULT
                  </span>
                )}

                {/* --- A4 Paper Card Preview Container --- */}
                <div className="w-full max-w-[260px] my-2">
                  <div
                    className="relative w-full aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-3 transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
                    style={{ fontFamily: tpl.layout_config.font_family }}
                  >
                    {/* --- HEADER --- */}
                    <header
                      className="flex pb-2 mb-2 border-b-2 items-center justify-between"
                      style={{ borderColor: primary }}
                    >
                      <div>
                        <h1
                          className="text-[7.5px] font-black tracking-tight uppercase leading-tight"
                          style={{ color: primary }}
                        >
                          {labData?.name || "PulseLIMS Diagnostics"}
                        </h1>
                        <p className="text-[4px] text-slate-500">{formatAddress(labData?.address)}</p>
                      </div>
                      {labData?.logo_url && (
                        <img src={labData.logo_url} alt="Logo" className="h-4 w-auto object-contain" />
                      )}
                    </header>

                    {/* --- DYNAMIC VARIANT PREVIEW CONTENT --- */}
                    <div className="flex-1 flex flex-col justify-between">
                      {renderTemplatePreview(tpl, primary, accent)}
                    </div>
                  </div>
                </div>

                {/* --- TEMPLATE METADATA BADGES --- */}
                <div className="w-full mt-3 pt-3 border-t border-slate-200/80 flex flex-col gap-1">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-slate-800 truncate">{tpl.name}</span>
                  </div>
                  <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
                    <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{tpl.code}</span>
                    <span className="uppercase text-[9px] font-semibold text-blue-600">
                      {currentVariant}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
// import { useEffect, useState } from "react";

// // --- TypeScript Interfaces ---
// interface TemplateLayoutConfig {
//   header_height_mm: number;
//   footer_height_mm: number;
//   show_nabl_accreditation: boolean;
//   signature_mode: string;
//   primary_color: string;
//   secondary_color: string;
//   accent_color: string;
//   header_layout: "left-aligned" | "centered" | "split";
//   font_family: string;
// }

// interface ReportTemplateResponse {
//   id: string;
//   lab_id: string;
//   name: string;
//   code: string;
//   department: string;
//   is_default: boolean;
//   layout_config: TemplateLayoutConfig;
//   created_at: string;
// }

// interface LabAddress {
//   street_1?: string;
//   street_2?: string;
//   city?: string;
//   state?: string;
//   zip_code?: string;
//   country?: string;
// }

// interface ReportTemplateTabProps {
//   labData?: {
//     name?: string;
//     logo_url?: string;
//     address?: LabAddress;
//     contact_phone?: string;
//     mobile_2?: string;
//     support_email?: string;
//     website?: string;
//     accreditation?: string;
//   };
// }

// export function ReportTemplates({ labData }: ReportTemplateTabProps) {
//   const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
//   const [loading, setLoading] = useState<boolean>(true);
//   const [error, setError] = useState<string | null>(null);
//   const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

//   useEffect(() => {
//     fetch("http://localhost:8000/api/v1/templates", {
//       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
//     })
//       .then((res) => {
//         if (!res.ok) throw new Error("Failed to fetch templates");
//         return res.json();
//       })
//       .then((data: ReportTemplateResponse[]) => {
//         setTemplates(data);
//         if (data.length > 0) {
//           const defaultTpl = data.find((t) => t.is_default) || data[0];
//           setActiveTemplateId(defaultTpl.id);
//         }
//         setLoading(false);
//       })
//       .catch((err) => {
//         console.error("Failed to load templates", err);
//         setError(err.message);
//         setLoading(false);
//       });
//   }, []);

//   const formatAddress = (address?: LabAddress) => {
//     if (!address) return "123 Health Avenue, Medical District, Cityville, 100021";
//     const addressParts = [
//       address.street_1,
//       address.street_2,
//       address.city,
//       `${address.state || ""} ${address.zip_code || ""}`.trim(),
//       address.country,
//     ];
//     return addressParts.filter(Boolean).join(", ");
//   };

//   const getHeaderFlexClass = (layout: "left-aligned" | "centered" | "split") => {
//     switch (layout) {
//       case "centered":
//         return "flex-col items-center text-center justify-center";
//       case "split":
//         return "flex-row justify-between items-start text-left";
//       case "left-aligned":
//       default:
//         return "flex-row justify-start items-start text-left gap-3";
//     }
//   };

//   if (loading) {
//     return (
//       <div className="flex items-center justify-center py-20 text-slate-500 text-xs font-medium">
//         Loading professional report templates...
//       </div>
//     );
//   }

//   if (error) {
//     return (
//       <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs">
//         <strong>Error:</strong> {error}
//       </div>
//     );
//   }

//   return (
//     <div className="space-y-4 max-w-7xl mx-auto font-sans p-4">
//       {/* --- Section Header --- */}
//       <div className="flex justify-between items-center border-b border-slate-200 pb-4">
//         <div>
//           <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
//             Professional Pathology Templates ({templates.length})
//           </h2>
//           <p className="text-xs text-slate-500 mt-0.5">
//             Ink-optimized, printer-friendly diagnostic report layouts
//           </p>
//         </div>
//       </div>

//       {/* --- Templates Grid --- */}
//       {templates.length === 0 ? (
//         <div className="text-center py-16 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-400 text-xs">
//           No clinical templates registered in the system.
//         </div>
//       ) : (
//         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
//           {templates.map((tpl) => {
//             const isSelected = activeTemplateId === tpl.id;
//             const primary = tpl.layout_config.primary_color || "#1e40af";
//             const secondary = tpl.layout_config.secondary_color || "#4b5563";
//             const accent = tpl.layout_config.accent_color || "#059669";

//             return (
//               <div
//                 key={tpl.id}
//                 onClick={() => setActiveTemplateId(tpl.id)}
//                 className={`group relative flex flex-col items-center bg-slate-20/80 p-5 rounded-2xl border transition-all duration-300 cursor-pointer ${
//                   isSelected
//                     ? "border-blue-600 shadow-lg ring-2 ring-blue-500/20"
//                     : "border-slate-200 hover:border-slate-300 hover:shadow-md"
//                 }`}
//               >
//                 {/* Default Template Badge */}
//                 {tpl.is_default && (
//                   <span className="absolute top-3 right-3 bg-emerald-100 text-emerald-800 text-[9px] font-bold px-2 py-0.5 rounded-full z-10">
//                     DEFAULT
//                   </span>
//                 )}

//                 {/* --- A4 Paper Card Preview Container --- */}
//                 <div className="w-full max-w-[260px] my-2">
//                   <div
//                   className="relative w-full aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-4 cursor-pointer transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
//                     // className="relative w-full aspect-[1/1.414] bg-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.08)] rounded-[2px] p-3 transition-transform duration-300 flex flex-col justify-between border border-slate-200 overflow-hidden"
//                     style={{ fontFamily: tpl.layout_config.font_family }}
//                   >
//                     {/* --- HEADER (Printer Optimized: Zero Ink Fills, Clean Border Accent) --- */}
//                     <div>
//                       <header
//                         className={`flex pb-2 mb-2 border-b-2 ${getHeaderFlexClass(
//                           tpl.layout_config.header_layout
//                         )}`}
//                         style={{ borderColor: primary }}
//                       >
//                         {labData?.logo_url && tpl.layout_config.header_layout !== "split" && (
//                           <img
//                             src={labData.logo_url}
//                             alt="Lab Logo"
//                             className="h-5 w-auto object-contain mb-1"
//                           />
//                         )}

//                         <div className="flex-1">
//                           <h1
//                             className="text-[8px] font-black tracking-tight uppercase leading-tight"
//                             style={{ color: primary }}
//                           >
//                             {labData?.name || "PulseLIMS Diagnostics"}
//                           </h1>
//                           <p className="text-[4.5px] text-slate-600 max-w-full leading-tight mt-0.5">
//                             {formatAddress(labData?.address)}
//                           </p>
//                           <p className="text-[4px] text-slate-500 mt-0.5">
//                             {[
//                               labData?.contact_phone,
//                               labData?.support_email,
//                               labData?.website,
//                             ]
//                               .filter(Boolean)
//                               .join(" | ")}
//                           </p>
//                         </div>

//                         {labData?.logo_url && tpl.layout_config.header_layout === "split" && (
//                           <img
//                             src={labData.logo_url}
//                             alt="Lab Logo"
//                             className="h-5 w-auto object-contain"
//                           />
//                         )}
//                       </header>

//                       {/* --- PATIENT META INFO BLOCK --- */}
//                       <div className="bg-slate-50/50 p-1.5 rounded border border-slate-200 text-[4px] text-slate-700 grid grid-cols-2 gap-1 mb-2">
//                         <div>
//                           <p><strong className="text-slate-900">Patient:</strong> John Doe</p>
//                           <p><strong className="text-slate-900">Age/Gender:</strong> 34Y / Male</p>
//                         </div>
//                         <div>
//                           <p><strong className="text-slate-900">Ref By:</strong> Dr. R. Sharma</p>
//                           <p><strong className="text-slate-900">Date:</strong> 12-Oct-2026</p>
//                         </div>
//                       </div>

//                       {/* --- TEST DEPARTMENT & RESULTS PREVIEW TABLE --- */}
//                       <div className="space-y-1">
//                         <div
//                           className="text-[5px] font-bold uppercase tracking-wider px-1 py-0.5 border-l-2 text-slate-900 flex justify-between items-center bg-slate-50"
//                           style={{ borderColor: primary }}
//                         >
//                           <span>{tpl.department}</span>
//                           <span className="text-[4px] text-slate-500 font-mono">{tpl.code}</span>
//                         </div>

//                         {/* Clean Minimalist Result Rows */}
//                         <table className="w-full text-[4.5px] text-left border-collapse">
//                           <thead>
//                             <tr className="border-b border-slate-300 text-slate-600 font-bold">
//                               <th className="py-1">Test Name</th>
//                               <th className="py-1">Result</th>
//                               <th className="py-1">Unit</th>
//                               <th className="py-1">Biological Ref. Interval</th>
//                             </tr>
//                           </thead>
//                           <tbody className="divide-y divide-slate-100 text-slate-800">
//                             <tr>
//                               <td className="py-1 font-medium">Hemoglobin</td>
//                               <td className="py-1 font-bold" style={{ color: accent }}>14.2</td>
//                               <td className="py-1 text-slate-500">g/dL</td>
//                               <td className="py-1 text-slate-500">13.0 - 17.0</td>
//                             </tr>
//                             <tr>
//                               <td className="py-1 font-medium">Total WBC Count</td>
//                               <td className="py-1">7,500</td>
//                               <td className="py-1 text-slate-500">/cumm</td>
//                               <td className="py-1 text-slate-500">4,000 - 11,000</td>
//                             </tr>
//                             <tr>
//                               <td className="py-1 font-medium">Platelet Count</td>
//                               <td className="py-1">250,000</td>
//                               <td className="py-1 text-slate-500">/cumm</td>
//                               <td className="py-1 text-slate-500">150,000 - 450,000</td>
//                             </tr>
//                           </tbody>
//                         </table>
//                       </div>
//                     </div>

//                     {/* --- FOOTER & SIGNATURES --- */}
//                     <footer className="pt-2 border-t border-slate-200">
//                       <div className="grid grid-cols-2 gap-2 items-end">
//                         <div className="flex flex-col items-center">
//                           <div className="w-5 h-5 border border-slate-300 bg-slate-50 flex items-center justify-center text-[3.5px] text-slate-500 mb-0.5">
//                             QR CODE
//                           </div>
//                           <p className="text-[3.5px] text-slate-500">Scan to Verify</p>
//                         </div>

//                         {/* Pathologist Signature */}
//                         <div className="flex flex-col items-center text-center">
//                           <div
//                             className="w-14 border-b border-dashed mb-0.5"
//                             style={{ borderColor: secondary }}
//                           ></div>
//                           <p className="font-bold text-[4px] text-slate-900 leading-none">
//                             Dr. Sarah Jenkins
//                           </p>
//                           <p className="text-[3.5px] text-slate-600 leading-tight">
//                             MD Pathologist
//                           </p>
//                         </div>
//                       </div>

//                       {/* Footer Disclaimer */}
//                       <div className="mt-2 text-center text-[3.5px] text-slate-500 border-t border-slate-100 pt-1">
//                         <p className="font-bold tracking-wider">*** END OF REPORT ***</p>
//                         {tpl.layout_config.show_nabl_accreditation && (
//                           <p className="text-[3px] text-slate-500 mt-0.5">
//                             ISO 15189:2012 & NABL Accredited Laboratory Diagnostic Report
//                           </p>
//                         )}
//                       </div>
//                     </footer>
//                   </div>
//                 </div>

//                 {/* --- TEMPLATE METADATA BADGES --- */}
//                 <div className="w-full mt-3 pt-3 border-t border-slate-200/80 flex flex-col gap-1">
//                   <div className="flex justify-between items-center">
//                     <span className="text-xs font-bold text-slate-800 truncate">
//                       {tpl.name}
//                     </span>
//                   </div>

//                   <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
//                     <span className="bg-slate-200/60 px-1.5 py-0.5 rounded text-slate-700">
//                       {tpl.code}
//                     </span>
//                     <span className="capitalize">{tpl.layout_config.header_layout}</span>
//                   </div>
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}
//     </div>
//   );
// }
// // import { useEffect, useState } from "react";

// // // --- TypeScript Interfaces ---
// // interface TemplateLayoutConfig {
// //   header_height_mm: number;
// //   footer_height_mm: number;
// //   show_nabl_accreditation: boolean;
// //   signature_mode: string;
// //   primary_color: string;
// //   secondary_color: string;
// //   accent_color: string;
// //   header_layout: "left-aligned" | "centered" | "split";
// //   font_family: string;
// // }

// // interface ReportTemplateResponse {
// //   id: string;
// //   lab_id: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config: TemplateLayoutConfig;
// //   created_at: string;
// // }

// // interface LabAddress {
// //   street_1?: string;
// //   street_2?: string;
// //   city?: string;
// //   state?: string;
// //   zip_code?: string;
// //   country?: string;
// // }

// // interface ReportTemplateTabProps {
// //   labData?: {
// //     name?: string;
// //     logo_url?: string;
// //     address?: LabAddress;
// //     contact_phone?: string;
// //     mobile_2?: string;
// //     support_email?: string;
// //     website?: string;
// //     accreditation?: string;
// //   };
// // }

// // export function ReportTemplates({ labData }: ReportTemplateTabProps) {
// //   const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
// //   const [loading, setLoading] = useState<boolean>(true);
// //   const [error, setError] = useState<string | null>(null);
// //   const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => {
// //         if (!res.ok) throw new Error("Failed to fetch templates");
// //         return res.json();
// //       })
// //       .then((data: ReportTemplateResponse[]) => {
// //         setTemplates(data);
// //         if (data.length > 0) {
// //           const defaultTpl = data.find((t) => t.is_default) || data[0];
// //           setActiveTemplateId(defaultTpl.id);
// //         }
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setError(err.message);
// //         setLoading(false);
// //       });
// //   }, []);

// //   const formatAddress = (address?: LabAddress) => {
// //     if (!address) return "123 Health Avenue, Medical District, Cityville, 100021";
// //     const addressParts = [
// //       address.street_1,
// //       address.street_2,
// //       address.city,
// //       `${address.state || ""} ${address.zip_code || ""}`.trim(),
// //       address.country,
// //     ];
// //     return addressParts.filter(Boolean).join(", ");
// //   };

// //   const getHeaderFlexClass = (layout: "left-aligned" | "centered" | "split") => {
// //     switch (layout) {
// //       case "centered":
// //         return "flex-col items-center text-center justify-center";
// //       case "split":
// //         return "flex-row justify-between items-start text-left";
// //       case "left-aligned":
// //       default:
// //         return "flex-row justify-start items-start text-left gap-3";
// //     }
// //   };

// //   if (loading) {
// //     return (
// //       <div className="flex items-center justify-center py-20 text-slate-500 text-xs font-medium">
// //         Loading pathology report templates...
// //       </div>
// //     );
// //   }

// //   if (error) {
// //     return (
// //       <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs">
// //         <strong>Error:</strong> {error}
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="space-y-6 max-w-7xl mx-auto font-sans p-4">
// //       {/* --- Section Header --- */}
// //       <div className="flex justify-between items-center border-b border-slate-200 pb-4">
// //         <div>
// //           <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
// //             Clinical Report Templates ({templates.length})
// //           </h2>
// //           <p className="text-xs text-slate-500 mt-0.5">
// //             Select and preview layout definitions for laboratory reports
// //           </p>
// //         </div>
// //       </div>

// //       {/* --- Templates Grid --- */}
// //       {templates.length === 0 ? (
// //         <div className="text-center py-16 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-400 text-xs">
// //           No clinical templates registered in the system.
// //         </div>
// //       ) : (
// //         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
// //           {templates.map((tpl) => {
// //             const isSelected = activeTemplateId === tpl.id;
// //             const primary = tpl.layout_config.primary_color || "#1e40af";
// //             const secondary = tpl.layout_config.secondary_color || "#4b5563";
// //             const accent = tpl.layout_config.accent_color || "#059669";

// //             return (
// //               <div
// //                 key={tpl.id}
// //                 onClick={() => setActiveTemplateId(tpl.id)}
// //                 className={`group relative flex flex-col items-center bg-slate-50/80 p-5 rounded-2xl border transition-all duration-300 cursor-pointer ${
// //                   isSelected
// //                     ? "border-blue-600 bg-white shadow-lg ring-2 ring-blue-500/20"
// //                     : "border-slate-200 hover:border-slate-300 hover:bg-white hover:shadow-md"
// //                 }`}
// //               >
// //                 {/* Default Template Badge */}
// //                 {tpl.is_default && (
// //                   <span className="absolute top-3 right-3 bg-emerald-100 text-emerald-800 text-[9px] font-bold px-2 py-0.5 rounded-full z-10">
// //                     DEFAULT
// //                   </span>
// //                 )}

// //                 {/* --- A4 Paper Card Preview Container --- */}
// //                 <div className="w-full max-w-[260px] my-2">
// //                   <div
// //                     className="relative w-full aspect-[1/1.414] bg-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.08)] rounded-[2px] p-3 transition-transform duration-300 flex flex-col justify-between border border-slate-200 overflow-hidden"
// //                     style={{ fontFamily: tpl.layout_config.font_family }}
// //                   >
// //                     {/* --- HEADER --- */}
// //                     <div>
// //                       <header
// //                         className={`flex pb-1.5 mb-1.5 border-b-2 ${getHeaderFlexClass(
// //                           tpl.layout_config.header_layout
// //                         )}`}
// //                         style={{ borderColor: primary }}
// //                       >
// //                         {/* Logo rendering for left-aligned/centered */}
// //                         {labData?.logo_url && tpl.layout_config.header_layout !== "split" && (
// //                           <img
// //                             src={labData.logo_url}
// //                             alt="Lab Logo"
// //                             className="h-5 w-auto object-contain mb-1"
// //                           />
// //                         )}

// //                         <div className="flex-1">
// //                           <h1
// //                             className="text-[8px] font-black tracking-tight uppercase leading-tight"
// //                             style={{ color: primary }}
// //                           >
// //                             {labData?.name || "PulseLIMS Diagnostics"}
// //                           </h1>
// //                           <p className="text-[4.5px] text-slate-500 max-w-full leading-tight mt-0.5">
// //                             {formatAddress(labData?.address)}
// //                           </p>
// //                           <p className="text-[4px] text-slate-400 mt-0.5">
// //                             {[
// //                               labData?.contact_phone,
// //                               labData?.support_email,
// //                               labData?.website,
// //                             ]
// //                               .filter(Boolean)
// //                               .join(" | ")}
// //                           </p>
// //                         </div>

// //                         {/* Logo rendering for split layout */}
// //                         {labData?.logo_url && tpl.layout_config.header_layout === "split" && (
// //                           <img
// //                             src={labData.logo_url}
// //                             alt="Lab Logo"
// //                             className="h-5 w-auto object-contain"
// //                           />
// //                         )}
// //                       </header>

// //                       {/* --- PATIENT META INFO BLOCK --- */}
// //                       <div className="bg-slate-50 p-1 rounded border border-slate-100 text-[4px] text-slate-600 grid grid-cols-2 gap-1 mb-2">
// //                         <div>
// //                           <p><strong className="text-slate-800">Patient:</strong> John Doe</p>
// //                           <p><strong className="text-slate-800">Age/Gender:</strong> 34Y / Male</p>
// //                         </div>
// //                         <div>
// //                           <p><strong className="text-slate-800">Ref By:</strong> Dr. R. Sharma</p>
// //                           <p><strong className="text-slate-800">Date:</strong> 12-Oct-2026</p>
// //                         </div>
// //                       </div>

// //                       {/* --- TEST DEPARTMENT & RESULTS PREVIEW TABLE --- */}
// //                       <div className="space-y-1">
// //                         <div
// //                           className="text-[5px] font-bold uppercase tracking-wider px-1 py-0.5 rounded text-white flex justify-between items-center"
// //                           style={{ backgroundColor: primary }}
// //                         >
// //                           <span>{tpl.department}</span>
// //                           <span className="text-[4px] opacity-80">{tpl.code}</span>
// //                         </div>

// //                         {/* Dummy Result Rows */}
// //                         <table className="w-full text-[4.5px] text-left border-collapse">
// //                           <thead>
// //                             <tr className="border-b border-slate-200 text-slate-500 font-semibold">
// //                               <th className="py-0.5">Test Name</th>
// //                               <th className="py-0.5">Result</th>
// //                               <th className="py-0.5">Unit</th>
// //                               <th className="py-0.5">Reference Interval</th>
// //                             </tr>
// //                           </thead>
// //                           <tbody className="divide-y divide-slate-100 text-slate-700">
// //                             <tr>
// //                               <td className="py-0.5 font-medium">Hemoglobin</td>
// //                               <td className="py-0.5 font-bold" style={{ color: accent }}>14.2</td>
// //                               <td className="py-0.5 text-slate-400">g/dL</td>
// //                               <td className="py-0.5 text-slate-400">13.0 - 17.0</td>
// //                             </tr>
// //                             <tr>
// //                               <td className="py-0.5 font-medium">Total WBC Count</td>
// //                               <td className="py-0.5">7,500</td>
// //                               <td className="py-0.5 text-slate-400">/cumm</td>
// //                               <td className="py-0.5 text-slate-400">4,000 - 11,000</td>
// //                             </tr>
// //                             <tr>
// //                               <td className="py-0.5 font-medium">Platelet Count</td>
// //                               <td className="py-0.5">250,000</td>
// //                               <td className="py-0.5 text-slate-400">/cumm</td>
// //                               <td className="py-0.5 text-slate-400">150,000 - 450,000</td>
// //                             </tr>
// //                           </tbody>
// //                         </table>
// //                       </div>
// //                     </div>

// //                     {/* --- FOOTER & SIGNATURES --- */}
// //                     <footer className="pt-1.5 border-t border-slate-200">
// //                       <div className="grid grid-cols-2 gap-2 items-end">
// //                         <div className="flex flex-col items-center">
// //                           <div className="w-5 h-5 border border-slate-300 bg-slate-50 flex items-center justify-center text-[3.5px] text-slate-400 mb-0.5">
// //                             QR CODE
// //                           </div>
// //                           <p className="text-[3.5px] text-slate-400">Scan to Verify</p>
// //                         </div>

// //                         {/* Pathologist Signature */}
// //                         <div className="flex flex-col items-center text-center">
// //                           <div
// //                             className="w-12 border-b border-dashed mb-0.5"
// //                             style={{ borderColor: secondary }}
// //                           ></div>
// //                           <p className="font-bold text-[4px] text-slate-800 leading-none">
// //                             Dr. Sarah Jenkins
// //                           </p>
// //                           <p className="text-[3.5px] text-slate-500 leading-tight">
// //                             MD Pathologist
// //                           </p>
// //                         </div>
// //                       </div>

// //                       {/* Footer Disclaimer */}
// //                       <div className="mt-1.5 text-center text-[3.5px] text-slate-400 border-t border-slate-100 pt-0.5">
// //                         <p className="font-semibold tracking-wider">*** END OF REPORT ***</p>
// //                         {tpl.layout_config.show_nabl_accreditation && (
// //                           <p className="text-[3px] text-slate-400 mt-0.5">
// //                             NABL Accredited Laboratory Diagnostic Report
// //                           </p>
// //                         )}
// //                       </div>
// //                     </footer>
// //                   </div>
// //                 </div>

// //                 {/* --- TEMPLATE METADATA BADGES --- */}
// //                 <div className="w-full mt-3 pt-3 border-t border-slate-200/80 flex flex-col gap-1">
// //                   <div className="flex justify-between items-center">
// //                     <span className="text-xs font-bold text-slate-800 truncate">
// //                       {tpl.name}
// //                     </span>
// //                   </div>

// //                   <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
// //                     <span className="bg-slate-200/60 px-1.5 py-0.5 rounded text-slate-700">
// //                       {tpl.code}
// //                     </span>
// //                     <span className="capitalize">{tpl.layout_config.header_layout}</span>
// //                   </div>
// //                 </div>
// //               </div>
// //             );
// //           })}
// //         </div>
// //       )}
// //     </div>
// //   );
// // }
// // import { useEffect, useState } from "react";


// // // --- TypeScript Interfaces ---
// // interface TemplateLayoutConfig {
// //   header_height_mm: number;
// //   footer_height_mm: number;
// //   show_nabl_accreditation: boolean;
// //   signature_mode: string;
// //   primary_color: string;
// //   secondary_color: string;
// //   accent_color: string;
// //   header_layout: "left-aligned" | "centered" | "split";
// //   font_family: string;
// // }

// // interface ReportTemplateResponse {
// //   id: string;
// //   lab_id: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config: TemplateLayoutConfig;
// //   created_at: string;
// // }

// // interface ReportTemplate {
// //   primary_color: string;
// //   secondary_color: string;
// //   accent_color: string;
// //   header_layout: "left-aligned" | "centered" | "split";
// //   font_family: string;
// // }

// // interface LabAddress {
// //   street_1?: string;
// //   street_2?: string;
// //   city?: string;
// //   state?: string;
// //   zip_code?: string;
// //   country?: string;
// // }

// // interface ReportTemplateTabProps {
// //   labData: {
// //     name: string;
// //     logo_url?: string;
// //     address?: LabAddress;
// //     contact_phone?: string;
// //     mobile_2?: string;
// //     support_email?: string;
// //     website?: string;
// //     accreditation?: string;
// //     template?: ReportTemplate;
// //   };
// // }

// // export function ReportTemplates({ labData }: ReportTemplateTabProps) {
// //   const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
// //   const [loading, setLoading] = useState(true);
// //   const [error, setError] = useState<string | null>(null);

// //   const headerLayouts = {
// //     "left-aligned": "flex-row text-left",
// //     "centered": "flex-col items-center text-center gap-4",
// //     "split": "flex-row justify-between text-left",
// //   };

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => {
// //         if (!res.ok) throw new Error("Failed to fetch templates");
// //         return res.json();
// //       })
// //       .then((data) => {
// //         console.log(data);
// //         setTemplates(data);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setError(err.message);
// //         setLoading(false);
// //       });
// //   }, []);

// //   const formatAddress = (address?: LabAddress) => {
// //     if (!address) return "123 Health Avenue, Medical District, Cityville, 100021"; 
// //     const addressParts = [
// //       address.street_1,
// //       address.street_2,
// //       address.city,
// //       `${address.state || ''} ${address.zip_code || ''}`.trim(),
// //       address.country
// //     ];
// //     return addressParts.filter(Boolean).join(", ");
// //   };
  
// //   return (
// //     <div className="space-y-6 max-w-7xl mx-auto font-sans">
// //       <h2 className="text-sm font-black uppercase tracking-widest text-slate-800">
// //         Premium Report Templates ({templates.length})
// //       </h2>

// //       {templates.length == 0 ? (
// //         <div className="text-center py-12 text-slate-400 text-xs">
// //           No clinical templates registered in the system.
// //         </div>
// //       ) : (
// //         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
// //           {templates.map((tpl) => {
// //             return (
// //               <div
// //                 key={tpl.id}
// //                 className="group flex flex-col items-center bg-slate-100/70 p-6 rounded-2xl border border-slate-200/80 hover:bg-slate-100 transition-all duration-300"
// //               >
// //                 {/* A4 Paper Card Preview */}
// //                 <div className="w-full max-w-[260px]">
// //                   <div
// //                     // onClick={() => setActiveTemplate(tpl)}
// //                     className="relative w-full aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-4 cursor-pointer transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
// //                   >
// //                     <div className="space-y-1.5">

// //                       {/* --- HEADER --- */}
// //                       <header className={`flex items-center pb-2 mb-2 border-b-2 border-${tpl.layout_config.primary_color} ${headerLayouts[tpl.layout_config.header_layout]}`}>
// //                         <div className={`${tpl.layout_config.header_layout === 'split' ? 'order-1' : ''}`}>
// //                           <h1 className={`text-[9px] font-black tracking-tight uppercase`} style={{color: tpl.layout_config.primary_color}}>
// //                             {labData?.name || "PulseLIMS Diagnostics"}
// //                           </h1>
// //                           {/* <p className="text-xs font-bold text-gray-600 mt-1 uppercase tracking-wider">
// //                             {labData?.accreditation || "ISO 15189:2012 & NABL Accredited Laboratory"}
// //                           </p> */}
// //                           <p className="text-[5.3px] text-gray-500 max-w-sm">
// //                             {formatAddress(labData?.address)}
// //                             {/* {labData?.address.street_1 || "123 Health Avenue, Medical District, Cityville, 100021"} */}
// //                           </p>
// //                           <p className="text-[5.3px] text-gray-500">
// //                             {labData?.contact_phone || ""}  {labData?.mobile_2 || ""}  {labData?.support_email || ""}  {labData?.website || ""}
// //                           </p>
// //                         </div>
                        
// //                         {labData?.logo_url && (
// //                           <div className={`${tpl.layout_config.header_layout === 'split' ? 'order-2' : ''}`}>
// //                             <img src={labData.logo_url} alt="Lab Logo" className="h-8 w-auto object-contain" />
// //                           </div>
// //                         )}
// //                       </header>

// //                       {/* --- FOOTER & SIGNATURES --- */}
// //                       <footer className="mb-0 border-gray-300 page-break-inside-avoid">
// //                         <div className="grid grid-cols-2 gap-4 text-center">
// //                           <div className="flex flex-col items-center justify-end">
// //                             <div className="w-6 h-6 border-1 border-gray-200 bg-gray-50 flex items-center justify-start text-[4px] text-gray-400 mb-1">
// //                               [QR CODE]
// //                             </div>
// //                             <p className="text-[4px] text-gray-400">Scan to verify</p>
// //                           </div>

// //                           {/* Pathologist Signature */}
// //                           <div className="flex flex-col items-center justify-end">
// //                             <div className="h-2"></div>
// //                             <p className="font-bold text-[4px] text-gray-800">Dr. Sarah Jenkins</p>
// //                             <p className="text-[4px] text-gray-500">MD Pathologist (Reg No: 88219)</p>
// //                           </div>
// //                         </div>
                        
// //                         <div className="mt-2 text-center text-[4px] text-gray-400 border-t border-gray-200">
// //                           <p>*** END OF REPORT ***</p>
// //                           <p>This report is electronically generated and verified. Not valid for medico-legal purposes without physical stamp/signature.</p>
// //                         </div>
// //                       </footer>

// //                       {/* <div
// //                         className="text-xs rounded-sm"
// //                         style={{ color: tpl.layout_config.primary_color, fontFamily: tpl.layout_config.font_family }}
// //                       >
// //                         {labData?.name || "PulseLIMS Diagnostics"}
// //                       </div>
// //                       <div className="w-full h-1 bg-slate-100 rounded"></div>
// //                       <div className="w-2/3 h-1 bg-slate-100 rounded"></div> */}
                    
// //                     </div>

// //                   </div>

// //                   <div className="flex justify-between items-center text-[9px] text-slate-400 font-mono select-none pt-2 border-t border-slate-100">
// //                       <span>{tpl.code}</span>
// //                       <span className="truncate max-w-[100px]" style={{ color: tpl.layout_config.secondary_color }}>
// //                         {tpl.layout_config.header_layout}
// //                       </span>
// //                   </div>

// //                 </div>
// //               </div>
// //             )
// //           })}
// //         </div>
// //       )}

// //     </div>
// //   )
// // }

// // "use client";

// // import { useEffect, useState } from "react";

// // // --- TypeScript Interfaces ---
// // interface TemplateLayoutConfig {
// //   header_height_mm: number;
// //   footer_height_mm: number;
// //   show_nabl_accreditation: boolean;
// //   signature_mode: string;
// //   primary_color: string;
// //   secondary_color: string;
// //   accent_color: string;
// //   header_layout: "left-aligned" | "centered" | "split";
// //   font_family: string;
// // }

// // interface ReportTemplateResponse {
// //   id: string;
// //   lab_id: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config: TemplateLayoutConfig;
// //   created_at: string;
// // }

// // interface LabAddress {
// //   street_1?: string;
// //   street_2?: string;
// //   city?: string;
// //   state?: string;
// //   zip_code?: string;
// //   country?: string;
// // }

// // // --- Full A4 Report Renderer Component ---
// // function ReportTemplatePreviewDocument({ 
// //   templateConfig, 
// //   labName, 
// //   department 
// // }: { 
// //   templateConfig: TemplateLayoutConfig; 
// //   labName: string;
// //   department: string;
// // }) {
// //   const headerLayouts = {
// //     "left-aligned": "flex-row text-left",
// //     "centered": "flex-col items-center text-center gap-4",
// //     "split": "flex-row justify-between text-left",
// //   };

// //   const currentLayout = templateConfig.header_layout || "split";

// //   return (
// //     <div
// //       className="relative mx-auto bg-white shadow-lg w-full max-w-[210mm] min-h-[297mm] p-[10mm] sm:p-[12mm] text-gray-900 text-xs leading-snug rounded-sm border border-slate-200"
// //       style={{
// //         "--primary-color": templateConfig.primary_color || "#1e40af",
// //         "--secondary-color": templateConfig.secondary_color || "#4b5563",
// //         "--accent-color": templateConfig.accent_color || "#059669",
// //         fontFamily: templateConfig.font_family || "Inter, sans-serif",
// //       } as React.CSSProperties}
// //     >
// //       <div className="relative z-10 flex flex-col h-full">
        
// //         {/* --- HEADER --- */}
// //         <header className={`flex items-center pb-3 mb-3 border-b-4 border-[var(--primary-color)] ${headerLayouts[currentLayout] || headerLayouts["split"]}`}>
// //           <div className={`${currentLayout === 'split' ? 'order-1' : ''}`}>
// //             <h1 className="text-2xl font-black text-[var(--primary-color)] tracking-tight uppercase">
// //               {labName || "PulseLIMS Diagnostics"}
// //             </h1>
// //             {templateConfig.show_nabl_accreditation && (
// //               <p className="text-[10px] font-bold text-emerald-700 mt-0.5 uppercase tracking-wider">
// //                 ISO 15189:2012 & NABL Accredited Laboratory
// //               </p>
// //             )}
// //             <p className="text-[10px] text-gray-500 mt-1 max-w-sm">
// //               123 Health Avenue, Medical District, Cityville, 100021
// //             </p>
// //             <p className="text-[10px] text-gray-500 mt-0.5">
// //               Ph: +1 (555) 019-2833 | Email: support@pulselims.com
// //             </p>
// //           </div>
          
// //           <div className={`${currentLayout === 'split' ? 'order-2' : ''}`}>
// //             <div className="h-12 px-3 bg-slate-100 border border-slate-200 rounded flex items-center justify-center font-bold text-slate-700 text-[10px]">
// //               [ LAB LOGO ]
// //             </div>
// //           </div>
// //         </header>

// //         {/* --- PATIENT DEMOGRAPHICS --- */}
// //         <section className="border border-gray-300 rounded-sm mb-4 text-[11px]">
// //           <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-gray-200 bg-slate-50/50">
// //             <div className="p-2 space-y-0.5">
// //               <div className="flex justify-between"><span className="text-gray-500">Patient:</span> <span className="font-bold">Mr. JOHN DOE</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">Age / Sex:</span> <span className="font-semibold">34 Y / Male</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">UHID:</span> <span className="font-semibold">UHID-2026-8891</span></div>
// //             </div>
// //             <div className="p-2 space-y-0.5">
// //               <div className="flex justify-between"><span className="text-gray-500">Referred By:</span> <span className="font-bold">Dr. A. SMITH</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">Client / Ward:</span> <span className="font-semibold">OPD - General</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">Sample ID:</span> <span className="font-semibold">SID-992811</span></div>
// //             </div>
// //             <div className="p-2 space-y-0.5 md:col-span-2 bg-gray-50/80">
// //               <div className="flex justify-between"><span className="text-gray-500">Registered On:</span> <span className="font-semibold">24 Oct 2026, 08:30 AM</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">Collected On:</span> <span className="font-semibold">24 Oct 2026, 08:45 AM</span></div>
// //               <div className="flex justify-between"><span className="text-gray-500">Reported On:</span> <span className="font-semibold">24 Oct 2026, 02:15 PM</span></div>
// //             </div>
// //           </div>
// //         </section>

// //         {/* --- REPORT TITLE --- */}
// //         <div className="text-center mb-3">
// //           <h2 className="inline-block px-3 py-0.5 text-xs font-bold uppercase tracking-widest border-b-2 border-gray-800">
// //             Department of {department || "Hematology"}
// //           </h2>
// //         </div>

// //         {/* --- RESULTS TABLE --- */}
// //         <main className="flex-grow">
// //           <table className="w-full text-left text-xs border-b border-gray-200">
// //             <thead>
// //               <tr className="border-y border-gray-800 bg-gray-100 text-gray-800">
// //                 <th className="py-1.5 pl-2 font-bold w-1/3">Investigation</th>
// //                 <th className="py-1.5 font-bold">Result</th>
// //                 <th className="py-1.5 font-bold text-center">Flag</th>
// //                 <th className="py-1.5 font-bold">Unit</th>
// //                 <th className="py-1.5 pr-2 font-bold">Reference Value</th>
// //               </tr>
// //             </thead>
// //             <tbody className="divide-y divide-gray-100">
// //               <tr>
// //                 <td colSpan={5} className="py-1.5 pl-2 font-bold bg-gray-50 text-[var(--primary-color)]">
// //                   COMPLETE BLOOD COUNT (CBC)
// //                 </td>
// //               </tr>
// //               <tr>
// //                 <td className="py-1.5 pl-2 font-medium text-gray-700">Hemoglobin (Hb)</td>
// //                 <td className="py-1.5 font-bold">14.2</td>
// //                 <td className="py-1.5 text-center text-gray-400">-</td>
// //                 <td className="py-1.5 text-gray-500">g/dL</td>
// //                 <td className="py-1.5 pr-2 text-gray-600">13.0 - 17.0</td>
// //               </tr>
// //               <tr>
// //                 <td className="py-1.5 pl-2 font-medium text-gray-700">Total Leukocyte Count (TLC)</td>
// //                 <td className="py-1.5 font-bold text-red-600">11,500</td>
// //                 <td className="py-1.5 text-center font-bold text-red-600">High</td>
// //                 <td className="py-1.5 text-gray-500">cells/cu.mm</td>
// //                 <td className="py-1.5 pr-2 text-gray-600">4,000 - 10,000</td>
// //               </tr>
// //               <tr>
// //                 <td className="py-1.5 pl-2 font-medium text-gray-700">Platelet Count</td>
// //                 <td className="py-1.5 font-bold">250</td>
// //                 <td className="py-1.5 text-center text-gray-400">-</td>
// //                 <td className="py-1.5 text-gray-500">x10^3/µL</td>
// //                 <td className="py-1.5 pr-2 text-gray-600">150 - 450</td>
// //               </tr>
// //             </tbody>
// //           </table>

// //           <div className="mt-4 text-[10px] text-gray-600 space-y-1">
// //             <p><span className="font-bold text-gray-800">Methodology:</span> Automated Flow Cytometry.</p>
// //             <p><span className="font-bold text-gray-800">Note:</span> Clinical correlation is recommended for abnormal parameters.</p>
// //           </div>
// //         </main>

// //         {/* --- FOOTER & SIGNATURES --- */}
// //         <footer className="mt-8 pt-3 border-t border-gray-300">
// //           <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
// //             <div className="flex flex-col items-center justify-end">
// //               <div className="h-6"></div> 
// //               <p className="font-bold text-gray-800">Mr. Robert Chen</p>
// //               <p className="text-[9px] text-gray-500">Senior Technician</p>
// //             </div>
            
// //             <div className="flex flex-col items-center justify-end">
// //               <div className="w-10 h-10 border border-gray-300 bg-gray-50 flex items-center justify-center text-[8px] text-gray-400 mb-1">
// //                 [QR]
// //               </div>
// //               <p className="text-[8px] text-gray-400">Verified</p>
// //             </div>

// //             <div className="flex flex-col items-center justify-end">
// //               <div className="h-6"></div>
// //               <p className="font-bold text-gray-800">Dr. Sarah Jenkins</p>
// //               <p className="text-[9px] text-gray-500">MD Pathologist</p>
// //             </div>
// //           </div>
          
// //           <div className="mt-4 text-center text-[8px] text-gray-400 border-t border-gray-200 pt-1.5">
// //             <p>*** END OF REPORT ***</p>
// //           </div>
// //         </footer>

// //       </div>
// //     </div>
// //   );
// // }

// // // --- Main Template Selector Component ---
// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
// //   const [loading, setLoading] = useState(true);
// //   const [error, setError] = useState<string | null>(null);
// //   const [activeTemplate, setActiveTemplate] = useState<ReportTemplateResponse | null>(null);

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => {
// //         if (!res.ok) throw new Error("Failed to fetch templates");
// //         return res.json();
// //       })
// //       .then((data) => {
// //         setTemplates(data);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setError(err.message);
// //         setLoading(false);
// //       });
// //   }, []);

// //   if (loading) {
// //     return (
// //       <div className="p-6 flex items-center justify-center min-h-[300px]">
// //         <div className="text-slate-400 font-medium animate-pulse text-xs tracking-wider uppercase">
// //           Loading clinical templates...
// //         </div>
// //       </div>
// //     );
// //   }

// //   if (error) {
// //     return (
// //       <div className="p-6 max-w-7xl mx-auto">
// //         <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs">
// //           Failed to load templates: {error}
// //         </div>
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="p-6 space-y-6 max-w-7xl mx-auto font-sans">
// //       <h2 className="text-sm font-black uppercase tracking-widest text-slate-800">
// //         Reports ({templates.length})
// //       </h2>

// //       {templates.length === 0 ? (
// //         <div className="text-center py-12 text-slate-400 text-xs">
// //           No clinical templates registered in the system.
// //         </div>
// //       ) : (
// //         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
// //           {templates.map((tpl) => {
// //             const config = tpl.layout_config || {
// //               header_height_mm: 32,
// //               footer_height_mm: 20,
// //               show_nabl_accreditation: true,
// //               signature_mode: "digital_seal",
// //               primary_color: "#1e40af",
// //               secondary_color: "#4b5563",
// //               accent_color: "#059669",
// //               header_layout: "split",
// //               font_family: "Inter, sans-serif",
// //             };

// //             return (
// //               <div
// //                 key={tpl.id}
// //                 className="group flex flex-col items-center bg-slate-100/70 p-6 rounded-2xl border border-slate-200/80 hover:bg-slate-100 transition-all duration-300"
// //               >
// //                 {/* A4 Paper Card Preview */}
// //                 <div className="w-full max-w-[260px]">
// //                   <div
// //                     onClick={() => setActiveTemplate(tpl)}
// //                     className="relative w-full aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-4 cursor-pointer transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
// //                   >
// //                     <div className="space-y-1.5">
// //                       <div
// //                         className="w-10 h-2 rounded-sm"
// //                         style={{ backgroundColor: config.primary_color }}
// //                       ></div>
// //                       <div className="w-full h-1 bg-slate-100 rounded"></div>
// //                       <div className="w-2/3 h-1 bg-slate-100 rounded"></div>
// //                     </div>

// //                     <div className="my-auto opacity-0 group-hover:opacity-100 transition-opacity duration-300 text-center">
// //                       <span
// //                         className="inline-block px-3 py-1.5 text-white text-xs font-medium rounded-lg shadow-md"
// //                         style={{ backgroundColor: config.accent_color }}
// //                       >
// //                         Preview Live Report
// //                       </span>
// //                     </div>

// //                     <div className="flex justify-between items-center text-[9px] text-slate-400 font-mono select-none pt-2 border-t border-slate-100">
// //                       <span>{tpl.code}</span>
// //                       <span className="truncate max-w-[100px]" style={{ color: config.secondary_color }}>
// //                         {config.header_layout}
// //                       </span>
// //                     </div>
// //                   </div>
// //                 </div>

// //                 <div className="w-full mt-5 text-left space-y-1">
// //                   <div className="flex items-center justify-between">
// //                     <h3 className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
// //                       {tpl.name}
// //                     </h3>
// //                     <span className="text-[10px] font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-600 uppercase shrink-0">
// //                       {tpl.department}
// //                     </span>
// //                   </div>
// //                   <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
// //                     <span>Code: <strong className="text-slate-700">{tpl.code}</strong></span>
// //                     {tpl.is_default && (
// //                       <span className="text-[9px] bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded font-bold">
// //                         DEFAULT
// //                       </span>
// //                     )}
// //                   </div>
// //                 </div>
// //               </div>
// //             );
// //           })}
// //         </div>
// //       )}

// //       {/* Full Live Report Preview Modal */}
// //       {activeTemplate && (
// //         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto">
// //           <div className="bg-slate-100 rounded-2xl max-w-4xl w-full p-6 shadow-2xl animate-in fade-in zoom-in duration-200 max-h-[92vh] flex flex-col">
            
// //             {/* Modal Top Bar */}
// //             <div className="flex justify-between items-center mb-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm shrink-0">
// //               <div>
// //                 <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
// //                   {activeTemplate.department} Department • {activeTemplate.code}
// //                 </span>
// //                 <h3 className="text-lg font-bold text-slate-900">
// //                   {activeTemplate.name} — Live Report Preview
// //                 </h3>
// //               </div>
// //               <div className="flex items-center gap-3">
// //                 <button
// //                   onClick={() => {
// //                     alert(`Template "${activeTemplate.name}" applied successfully!`);
// //                     setActiveTemplate(null);
// //                   }}
// //                   className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium py-2 px-4 rounded-lg transition-colors shadow-sm"
// //                 >
// //                   Use This Template
// //                 </button>
// //                 <button
// //                   onClick={() => setActiveTemplate(null)}
// //                   className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors font-bold text-sm"
// //                 >
// //                   ✕
// //                 </button>
// //               </div>
// //             </div>

// //             {/* Scrollable Document Preview Area */}
// //             <div className="flex-grow overflow-y-auto p-4 bg-slate-200/60 rounded-xl border border-slate-300 flex justify-center">
// //               <ReportTemplatePreviewDocument
// //                 templateConfig={activeTemplate.layout_config}
// //                 labName="PulseLIMS Diagnostics"
// //                 department={activeTemplate.department}
// //               />
// //             </div>

// //           </div>
// //         </div>
// //       )}
// //     </div>
// //   );
// // }
// // "use client";

// // import { useEffect, useState } from "react";

// // interface TemplateLayoutConfig {
// //   header_height_mm: number;
// //   footer_height_mm: number;
// //   show_nabl_accreditation: boolean;
// //   signature_mode: string;
// //   primary_color: string;
// //   secondary_color: string;
// //   accent_color: string;
// //   header_layout: string;
// //   font_family: string;
// // }

// // interface ReportTemplateResponse {
// //   id: string;
// //   lab_id: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config: TemplateLayoutConfig;
// //   created_at: string;
// // }

// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState<ReportTemplateResponse[]>([]);
// //   const [loading, setLoading] = useState(true);
// //   const [error, setError] = useState<string | null>(null);
// //   const [activeTemplate, setActiveTemplate] = useState<ReportTemplateResponse | null>(null);

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => {
// //         if (!res.ok) throw new Error("Failed to fetch clinical report templates");
// //         return res.json();
// //       })
// //       .then((data) => {
// //         setTemplates(data);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setError(err.message);
// //         setLoading(false);
// //       });
// //   }, []); // 🚀 FIXED: Empty dependency array prevents infinite loops

// //   if (loading) {
// //     return (
// //       <div className="p-6 flex items-center justify-center min-h-[300px]">
// //         <div className="text-slate-400 font-medium animate-pulse text-xs tracking-wider uppercase">
// //           Loading clinical templates...
// //         </div>
// //       </div>
// //     );
// //   }

// //   if (error) {
// //     return (
// //       <div className="p-6 max-w-7xl mx-auto">
// //         <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs">
// //           Failed to load templates: {error}
// //         </div>
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="p-6 space-y-6 max-w-7xl mx-auto font-sans">
// //       {/* Reports Count Header */}
// //       <h2 className="text-sm font-black uppercase tracking-widest text-slate-800">
// //         Reports ({templates.length})
// //       </h2>

// //       {templates.length === 0 ? (
// //         <div className="text-center py-12 text-slate-400 text-xs">
// //           No clinical templates registered in the system.
// //         </div>
// //       ) : (
// //         /* Grid of A4 Clinical Printout Sheets */
// //         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
// //           {templates.map((tpl) => {
// //             const config = tpl.layout_config || {
// //               header_height_mm: 32,
// //               footer_height_mm: 20,
// //               show_nabl_accreditation: true,
// //               signature_mode: "digital_seal",
// //               primary_color: "#1e40af",
// //               secondary_color: "#4b5563",
// //               accent_color: "#059669",
// //               header_layout: "left-aligned",
// //               font_family: "Inter, sans-serif",
// //             };

// //             return (
// //               <div
// //                 key={tpl.id}
// //                 className="group flex flex-col items-center bg-slate-100/70 p-6 rounded-2xl border border-slate-200/80 hover:bg-slate-100 transition-all duration-300"
// //               >
// //                 {/* A4 Paper Card Container (Aspect Ratio: 1 / 1.414) */}
// //                 <div className="w-full max-w-[260px]">
// //                   <div
// //                     onClick={() => setActiveTemplate(tpl)}
// //                     className="relative w-full aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-4 cursor-pointer transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
// //                   >
// //                     {/* Simulated Clinical Header Block */}
// //                     <div className="space-y-2">
// //                       <div className="flex items-center justify-between">
// //                         <div
// //                           className="w-10 h-2.5 rounded-sm"
// //                           style={{ backgroundColor: config.primary_color }}
// //                         ></div>
// //                         {config.show_nabl_accreditation && (
// //                           <span className="text-[8px] font-bold px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded border border-slate-200">
// //                             NABL
// //                           </span>
// //                         )}
// //                       </div>
// //                       <div className="w-full h-1 bg-slate-100 rounded"></div>
// //                       <div className="w-3/5 h-1 bg-slate-100 rounded"></div>
// //                     </div>

// //                     {/* Hover Select Action */}
// //                     <div className="my-auto opacity-0 group-hover:opacity-100 transition-opacity duration-300 text-center">
// //                       <span
// //                         className="inline-block px-3 py-1.5 text-white text-xs font-medium rounded-lg shadow-md"
// //                         style={{ backgroundColor: config.accent_color }}
// //                       >
// //                         Inspect Template
// //                       </span>
// //                     </div>

// //                     {/* Paper Footer / Meta info */}
// //                     <div className="flex justify-between items-center text-[9px] text-slate-400 font-mono select-none pt-2 border-t border-slate-100">
// //                       <span>{tpl.code}</span>
// //                       <span className="truncate max-w-[100px]" style={{ color: config.secondary_color }}>
// //                         {config.font_family.split(",")[0]}
// //                       </span>
// //                     </div>
// //                   </div>
// //                 </div>

// //                 {/* Template Meta Info */}
// //                 <div className="w-full mt-5 text-left space-y-1">
// //                   <div className="flex items-center justify-between">
// //                     <h3 className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
// //                       {tpl.name}
// //                     </h3>
// //                     <span className="text-[10px] font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-600 uppercase shrink-0">
// //                       {tpl.department}
// //                     </span>
// //                   </div>
// //                   <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
// //                     <span>Code: <strong className="text-slate-700">{tpl.code}</strong></span>
// //                     {tpl.is_default && (
// //                       <span className="text-[9px] bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded font-bold">
// //                         DEFAULT
// //                       </span>
// //                     )}
// //                   </div>
// //                 </div>
// //               </div>
// //             );
// //           })}
// //         </div>
// //       )}

// //       {/* Detailed Template Inspector Modal */}
// //       {activeTemplate && (
// //         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
// //           <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
// //             <div className="flex justify-between items-start mb-4">
// //               <div>
// //                 <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
// //                   {activeTemplate.department} Department
// //                 </span>
// //                 <h3 className="text-lg font-bold text-slate-900 mt-0.5">
// //                   {activeTemplate.name}
// //                 </h3>
// //                 <p className="text-xs text-slate-400 font-mono mt-0.5">Code: {activeTemplate.code}</p>
// //               </div>
// //               <button
// //                 onClick={() => setActiveTemplate(null)}
// //                 className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
// //               >
// //                 ✕
// //               </button>
// //             </div>

// //             {/* Modal Mini Paper Preview */}
// //             <div className="my-4 flex justify-center bg-slate-50 p-5 rounded-xl border border-slate-100">
// //               <div className="w-32 aspect-[1/1.414] bg-white shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08)] rounded-[2px] p-3 flex flex-col justify-between border border-black/[0.06]">
// //                 <div
// //                   className="w-8 h-2 rounded-sm"
// //                   style={{ backgroundColor: activeTemplate.layout_config.primary_color }}
// //                 ></div>
// //                 <div className="space-y-1">
// //                   <div className="w-full h-0.5 bg-slate-100"></div>
// //                   <div className="w-2/3 h-0.5 bg-slate-100"></div>
// //                 </div>
// //                 <div className="text-[7px] text-slate-400 font-mono">A4 Printout</div>
// //               </div>
// //             </div>

// //             {/* Configuration Specs Table */}
// //             <div className="space-y-2 text-xs text-slate-600 mb-6 bg-slate-50 p-4 rounded-xl border border-slate-100">
// //               <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-200/60">
// //                 <p><span className="text-slate-400 block text-[10px] uppercase font-semibold">Header Height</span> <span className="font-bold text-slate-800">{activeTemplate.layout_config.header_height_mm} mm</span></p>
// //                 <p><span className="text-slate-400 block text-[10px] uppercase font-semibold">Footer Height</span> <span className="font-bold text-slate-800">{activeTemplate.layout_config.footer_height_mm} mm</span></p>
// //               </div>
// //               <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-200/60">
// //                 <p><span className="text-slate-400 block text-[10px] uppercase font-semibold">Signature Mode</span> <span className="font-bold text-slate-800">{activeTemplate.layout_config.signature_mode}</span></p>
// //                 <p><span className="text-slate-400 block text-[10px] uppercase font-semibold">NABL Badge</span> <span className="font-bold text-slate-800">{activeTemplate.layout_config.show_nabl_accreditation ? 'Enabled' : 'Disabled'}</span></p>
// //               </div>
// //               <div className="grid grid-cols-2 gap-2 pt-1">
// //                 <p className="flex items-center gap-2">
// //                   <span className="w-3 h-3 rounded-full inline-block border border-slate-300" style={{ backgroundColor: activeTemplate.layout_config.primary_color }}></span>
// //                   <span className="font-mono text-[11px]">{activeTemplate.layout_config.primary_color}</span>
// //                 </p>
// //                 <p className="flex items-center gap-2">
// //                   <span className="w-3 h-3 rounded-full inline-block border border-slate-300" style={{ backgroundColor: activeTemplate.layout_config.accent_color }}></span>
// //                   <span className="font-mono text-[11px]">{activeTemplate.layout_config.accent_color}</span>
// //                 </p>
// //               </div>
// //             </div>

// //             <div className="flex gap-3">
// //               <button
// //                 onClick={() => {
// //                   alert(`Activated template: ${activeTemplate.name} (${activeTemplate.code})`);
// //                   setActiveTemplate(null);
// //                 }}
// //                 className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 px-4 rounded-xl transition-colors shadow-sm text-xs"
// //               >
// //                 Use Template
// //               </button>
// //               <button
// //                 onClick={() => setActiveTemplate(null)}
// //                 className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl transition-colors text-xs"
// //               >
// //                 Close
// //               </button>
// //             </div>
// //           </div>
// //         </div>
// //       )}
// //     </div>
// //   );
// // }

// // "use client";

// // import { useEffect, useState } from "react";

// // interface ReportTemplate {
// //   id?: string | number;
// //   name?: string;
// //   description?: string;
// //   primary_color?: string;
// //   secondary_color?: string;
// //   accent_color?: string;
// //   font_family?: string;
// //   header_layout?: string;
// // }

// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState<ReportTemplate[]>([]);
// //   const [loading, setLoading] = useState(true);
// //   const [error, setError] = useState<string | null>(null);
// //   const [activeTemplate, setActiveTemplate] = useState<ReportTemplate | null>(null);

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => {
// //         if (!res.ok) throw new Error("Failed to fetch templates");
// //         return res.json();
// //       })
// //       .then((data) => {
// //         setTemplates(data);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setError(err.message);
// //         setLoading(false);
// //       });
// //   }, []); // 🚀 FIXED: Empty dependency array prevents infinite loops

// //   if (loading) {
// //     return (
// //       <div className="p-6 flex items-center justify-center min-h-[300px]">
// //         <div className="text-slate-400 font-medium animate-pulse text-sm">
// //           Loading templates...
// //         </div>
// //       </div>
// //     );
// //   }

// //   if (error) {
// //     return (
// //       <div className="p-6">
// //         <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs">
// //           Failed to load templates: {error}
// //         </div>
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="p-6 space-y-6 max-w-7xl mx-auto">
// //       {/* Title Count Header */}
// //       <h2 className="text-sm font-black uppercase tracking-widest text-slate-800">
// //         Reports ({templates.length})
// //       </h2>

// //       {templates.length === 0 ? (
// //         <div className="text-center py-12 text-slate-400 text-xs">
// //           No report templates available.
// //         </div>
// //       ) : (
// //         /* Grid of A4 Paper Templates */
// //         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
// //           {templates.map((tpl, index) => {
// //             const primaryColor = tpl.primary_color || "#ffffff";
// //             const accentColor = tpl.accent_color || "#4f46e5";
// //             const secondaryColor = tpl.secondary_color || "#64748b";
// //             const templateName = tpl.name || `Report Template #${index + 1}`;
// //             const templateDesc = tpl.description || "Professional unruled layout sheet.";

// //             return (
// //               <div
// //                 key={tpl.id || index}
// //                 className="group flex flex-col items-center bg-slate-100/60 p-6 rounded-2xl border border-slate-200/80 hover:bg-slate-100 transition-all duration-300"
// //               >
// //                 {/* A4 Paper Card Container (Aspect Ratio: 1 / 1.414) */}
// //                 <div className="w-full max-w-[260px]">
// //                   <div
// //                     onClick={() => setActiveTemplate(tpl)}
// //                     style={{ backgroundColor: primaryColor }}
// //                     className="relative w-full aspect-[1/1.414] shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-6 cursor-pointer transform group-hover:-translate-y-1.5 group-hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between border border-black/[0.06]"
// //                   >
// //                     {/* Dynamic Header preview indicator */}
// //                     <div className="space-y-2">
// //                       <div
// //                         className="w-8 h-2 rounded-sm"
// //                         style={{ backgroundColor: accentColor }}
// //                       ></div>
// //                       <div className="w-full h-1 bg-slate-200/60 rounded"></div>
// //                       <div className="w-2/3 h-1 bg-slate-200/60 rounded"></div>
// //                     </div>

// //                     {/* Center Hover Action Button */}
// //                     <div className="my-auto opacity-0 group-hover:opacity-100 transition-opacity duration-300 text-center">
// //                       <span
// //                         className="inline-block px-3 py-1.5 text-white text-xs font-medium rounded-lg shadow-md"
// //                         style={{ backgroundColor: accentColor }}
// //                       >
// //                         Select Sheet
// //                       </span>
// //                     </div>

// //                     {/* Paper Footer info mapping API font_family */}
// //                     <div className="flex justify-between items-center text-[9px] text-slate-400 font-mono select-none pt-2 border-t border-slate-100">
// //                       <span>A4 Sheet</span>
// //                       <span className="truncate max-w-[110px]" style={{ color: secondaryColor }}>
// //                         {tpl.font_family ? `Font: ${tpl.font_family}` : 'Unruled'}
// //                       </span>
// //                     </div>
// //                   </div>
// //                 </div>

// //                 {/* Template API Attributes Info */}
// //                 <div className="w-full mt-5 text-left space-y-1">
// //                   <div className="flex items-center justify-between">
// //                     <h3 className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
// //                       {templateName}
// //                     </h3>
// //                     {tpl.header_layout && (
// //                       <span className="text-[10px] font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-600 uppercase">
// //                         {tpl.header_layout}
// //                       </span>
// //                     )}
// //                   </div>
// //                   <p className="text-[11px] text-slate-500 line-clamp-2">
// //                     {templateDesc}
// //                   </p>
// //                 </div>
// //               </div>
// //             );
// //           })}
// //         </div>
// //       )}

// //       {/* Interactive Modal Preview when a paper is clicked */}
// //       {activeTemplate && (
// //         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
// //           <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
// //             <div className="flex justify-between items-start mb-4">
// //               <div>
// //                 <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
// //                   {activeTemplate.header_layout || 'Report'} Layout
// //                 </span>
// //                 <h3 className="text-lg font-bold text-slate-900 mt-0.5">
// //                   {activeTemplate.name || 'Template Details'}
// //                 </h3>
// //               </div>
// //               <button
// //                 onClick={() => setActiveTemplate(null)}
// //                 className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
// //               >
// //                 ✕
// //               </button>
// //             </div>

// //             {/* Modal Paper Preview */}
// //             <div className="my-6 flex justify-center bg-slate-50 p-6 rounded-xl border border-slate-100">
// //               <div
// //                 style={{ backgroundColor: activeTemplate.primary_color || '#ffffff' }}
// //                 className="w-36 aspect-[1/1.414] shadow-[0_12px_32px_-4px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.04)] rounded-[2px] p-4 flex flex-col justify-between border border-black/[0.06]"
// //               >
// //                 <div
// //                   className="w-6 h-1.5 rounded-sm"
// //                   style={{ backgroundColor: activeTemplate.accent_color || '#4f46e5' }}
// //                 ></div>
// //                 <div className="space-y-1.5">
// //                   <div className="w-full h-1 bg-slate-100 rounded"></div>
// //                   <div className="w-3/4 h-1 bg-slate-100 rounded"></div>
// //                 </div>
// //                 <div className="text-[8px] text-slate-400 font-mono">A4 Blank</div>
// //               </div>
// //             </div>

// //             {/* API Config Properties Table */}
// //             <div className="space-y-1.5 text-xs text-slate-600 mb-6 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
// //               <p className="flex justify-between"><span className="font-medium text-slate-500">Font Family:</span> <span className="font-bold text-slate-800">{activeTemplate.font_family || 'Default'}</span></p>
// //               <p className="flex justify-between"><span className="font-medium text-slate-500">Header Layout:</span> <span className="font-bold text-slate-800">{activeTemplate.header_layout || 'Standard'}</span></p>
// //               <p className="flex justify-between"><span className="font-medium text-slate-500">Accent Color:</span> <span className="font-mono font-bold" style={{ color: activeTemplate.accent_color }}>{activeTemplate.accent_color || 'N/A'}</span></p>
// //             </div>

// //             <div className="flex gap-3">
// //               <button
// //                 onClick={() => {
// //                   alert(`Selected template: ${activeTemplate.name || 'Template'}`);
// //                   setActiveTemplate(null);
// //                 }}
// //                 className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 px-4 rounded-xl transition-colors shadow-sm text-xs"
// //               >
// //                 Apply Template
// //               </button>
// //               <button
// //                 onClick={() => setActiveTemplate(null)}
// //                 className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl transition-colors text-xs"
// //               >
// //                 Close
// //               </button>
// //             </div>
// //           </div>
// //         </div>
// //       )}
// //     </div>
// //   );
// // }


// // "use client";

// // import { useEffect, useState } from "react";

// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState([]);
// //   const [loading, setLoading] = useState(true);
  
// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => res.json())
// //       .then((data) => {
// //         setTemplates(data);
// //         console.log(data);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setLoading(false);
// //       });
// //   }, []); // 🚀 FIXED: Empty dependency array prevents infinite loops

// //   if (loading) {
// //     return <div className="p-6 text-slate-400">Loading templates...</div>;
// //   }

// //   return (
// //     <div className="p-6 space-y-4">
// //       <h2 className="text-sm font-black uppercase tracking-widest text-slate-800">
// //         Reports ({templates.length})
// //       </h2>
      
// //       {/* 🚀 FIXED: Used parentheses () for implicit return */}
      
// //       {/* {templates.map((tpl, index) => (
// //         <div key={index} className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
// //           <p className="text-xs font-bold text-slate-900">accent_color: {tpl.accent_color}</p>
// //           <p className="text-xs font-`${tpl.font_family}` text-slate-900">font_family: {tpl.font_family}</p>
// //           <p className="text-xs font-bold text-slate-900">header_layout: {tpl.header_layout}</p>
// //           <p className="text-xs font-bold text-slate-900">primary_color: {tpl.primary_color}</p>
// //           <p className="text-xs font-bold text-slate-900">secondary_color: {tpl.secondary_color}</p>
// //         </div>
// //       ))} */}
// //     </div>
// //   );
// // }

// // "use client";

// // import { useEffect, useState } from "react";
// // import { 
// //   FileCheck, Sliders, Printer, ShieldCheck, 
// //   X, Building2, Eye, Settings2, FileText, Check 
// // } from "lucide-react";
// // import { toast } from "@/lib/toast"; // Adjust to your toast import path

// // interface LayoutConfig {
// //   header_height_mm: number;
// //   footer_height_mm: number;
// //   show_nabl_accreditation: boolean;
// //   signature_mode: string;
// //   font_family: string;
// // }

// // interface ReportTemplate {
// //   id: string;
// //   lab_id: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config: LayoutConfig;
// //   created_at: string;
// // }

// // const DEFAULT_CONFIG: LayoutConfig = {
// //   header_height_mm: 32,
// //   footer_height_mm: 20,
// //   show_nabl_accreditation: true,
// //   signature_mode: "digital_seal",
// //   font_family: "Inter, sans-serif",
// // };

// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState<ReportTemplate[]>([]);
// //   const [loading, setLoading] = useState(true);
  
// //   // Modal & Configuration State
// //   const [activeModalTemplate, setActiveModalTemplate] = useState<ReportTemplate | null>(null);
// //   const [modalTab, setModalTab] = useState<"preview" | "configure">("preview");
// //   const [editableConfig, setEditableConfig] = useState<LayoutConfig>(DEFAULT_CONFIG);

// //   useEffect(() => {
// //     // Fetch from your FastAPI backend route
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => res.json())
// //       .then((data) => {
// //         setTemplates(Array.isArray(data) ? data : []);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         toast?.error?.("Failed to load report templates.");
// //         setLoading(false);
// //       });
// //   }, []);

// //   const handleSetDefault = (templateId: string, e: React.MouseEvent | React.ChangeEvent) => {
// //     e.stopPropagation();
// //     setTemplates(prev => prev.map(t => ({
// //       ...t,
// //       is_default: t.id === templateId
// //     })));
// //     toast?.success?.("Default Layout Updated", "New default report template selected.");
// //   };

// //   const handleOpenModal = (tpl: ReportTemplate, tab: "preview" | "configure" = "preview") => {
// //     setActiveModalTemplate(tpl);
// //     setEditableConfig({ ...DEFAULT_CONFIG, ...(tpl.layout_config || {}) });
// //     setModalTab(tab);
// //   };

// //   if (loading) {
// //     return (
// //       <div className="flex h-64 items-center justify-center text-slate-400 font-medium text-xs">
// //         Loading accreditation-ready templates...
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="space-y-6 p-6 max-w-7xl mx-auto">
      
// //       {/* Section Header */}
// //       <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
// //         <div>
// //           <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
// //             <FileCheck size={18} className="text-teal-600" /> Report Layout & NABL Templates
// //           </h3>
// //           <p className="text-xs font-medium text-slate-500 mt-0.5">
// //             Manage accredited diagnostic report formats, header configurations, and default printing rules.
// //           </p>
// //         </div>
// //         <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1 rounded-lg shadow-2xs">
// //           {templates.length} Active Layouts
// //         </span>
// //       </div>

// //       {/* Template Grid */}
// //       <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
// //         {templates.map((tpl, index) => {
// //           const config = tpl.layout_config || DEFAULT_CONFIG;
// //           const uniqueKey = tpl.id || `template-${index}`; // 🚀 Guaranteed unique key fallback

// //           return (
// //             <div
// //               key={uniqueKey}
// //               onClick={() => handleOpenModal(tpl, "preview")}
// //               className={`group relative flex flex-col justify-between rounded-2xl border transition-all duration-300 cursor-pointer overflow-hidden bg-white ${
// //                 tpl.is_default
// //                   ? "border-teal-600 shadow-md ring-2 ring-teal-600/10"
// //                   : "border-slate-200 hover:border-slate-300 hover:shadow-lg"
// //               }`}
// //             >
              
// //               {/* Card Header & Radio Default Toggle */}
// //               <div className="p-5 pb-3">
// //                 <div className="flex items-center justify-between gap-2 mb-3">
// //                   <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-700">
// //                     {tpl.department}
// //                   </span>

// //                   {/* Radio Selection for Default Layout */}
// //                   <label 
// //                     onClick={(e) => e.stopPropagation()}
// //                     className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
// //                       tpl.is_default 
// //                         ? "bg-teal-50 border-teal-200 text-teal-800" 
// //                         : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
// //                     }`}
// //                   >
// //                     <input 
// //                       type="radio" 
// //                       name="default_template_radio"
// //                       checked={tpl.is_default}
// //                       onChange={(e) => handleSetDefault(tpl.id, e)}
// //                       className="accent-teal-600 w-3.5 h-3.5"
// //                     />
// //                     {tpl.is_default ? "Default Layout" : "Set Default"}
// //                   </label>
// //                 </div>

// //                 <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-teal-900 transition-colors line-clamp-1">
// //                   {tpl.name}
// //                 </h3>
// //                 <p className="font-mono text-[10.5px] text-slate-400 mt-0.5">
// //                   Code: <span className="text-slate-600 font-semibold">{tpl.code}</span>
// //                 </p>
// //               </div>

// //               {/* 📄 LIVE REPORT MINI-PREVIEW PAPER CANVAS SNAPSHOT */}
// //               <div className="px-5 py-2">
// //                 <div className="relative w-full h-36 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-inner overflow-hidden group-hover:border-slate-300 transition-colors">
// //                   <div className="absolute inset-0 opacity-[0.03] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:8px_8px] pointer-events-none" />

// //                   {/* Paper Header */}
// //                   <div className="border-b border-slate-200 pb-1.5 flex items-center justify-between">
// //                     <div className="flex items-center gap-1.5">
// //                       <div className="w-3.5 h-3.5 bg-teal-600 rounded-xs flex items-center justify-center text-white">
// //                         <Building2 size={8} />
// //                       </div>
// //                       <div className="space-y-0.5">
// //                         <div className="w-16 h-1.5 bg-slate-800 rounded-2xs" />
// //                         <div className="w-10 h-1 bg-slate-300 rounded-2xs" />
// //                       </div>
// //                     </div>
// //                     {config.show_nabl_accreditation && (
// //                       <div className="flex items-center gap-0.5 bg-blue-50 border border-blue-200 px-1 py-0.5 rounded-[3px]">
// //                         <ShieldCheck size={8} className="text-blue-600" />
// //                         <span className="text-[7px] font-bold text-blue-700 uppercase">NABL</span>
// //                       </div>
// //                     )}
// //                   </div>

// //                   {/* Patient Stub */}
// //                   <div className="grid grid-cols-2 gap-1 py-1 bg-white/70 px-1.5 rounded border border-slate-200/50">
// //                     <div className="space-y-0.5">
// //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-16 h-1.5 bg-slate-700 rounded-2xs" />
// //                     </div>
// //                     <div className="space-y-0.5 text-right flex flex-col items-end">
// //                       <div className="w-10 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-12 h-1.5 bg-slate-700 rounded-2xs" />
// //                     </div>
// //                   </div>

// //                   {/* Wireframe Table */}
// //                   <div className="space-y-1">
// //                     <div className="flex justify-between bg-slate-200/70 px-1 py-0.5 rounded-[2px]">
// //                       <div className="w-10 h-1 bg-slate-600 rounded-2xs" />
// //                       <div className="w-6 h-1 bg-slate-600 rounded-2xs" />
// //                       <div className="w-8 h-1 bg-slate-600 rounded-2xs" />
// //                     </div>
// //                     <div className="flex justify-between px-1">
// //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-5 h-1 bg-teal-600 rounded-2xs" />
// //                       <div className="w-7 h-1 bg-slate-300 rounded-2xs" />
// //                     </div>
// //                   </div>

// //                   {/* Footer & Signature */}
// //                   <div className="border-t border-slate-200 pt-1 flex justify-between items-end text-[7px] font-mono text-slate-400">
// //                     <span>{config.font_family}</span>
// //                     <span>Sig: {config.signature_mode}</span>
// //                   </div>
// //                 </div>
// //               </div>

// //               {/* Compliance Tag */}
// //               <div className="px-5 py-2">
// //                 <div className="flex items-center gap-2 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
// //                   <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
// //                   <span className="line-clamp-1 font-medium">
// //                     Header: {config.header_height_mm}mm | Footer: {config.footer_height_mm}mm
// //                   </span>
// //                 </div>
// //               </div>

// //               {/* Card Footer Actions */}
// //               <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 mt-1">
// //                 <button
// //                   type="button"
// //                   onClick={(e) => {
// //                     e.stopPropagation();
// //                     handleOpenModal(tpl, "preview");
// //                   }}
// //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-teal-700 transition-colors shadow-2xs"
// //                 >
// //                   <Printer size={14} /> Full Preview
// //                 </button>
// //                 <button
// //                   type="button"
// //                   onClick={(e) => {
// //                     e.stopPropagation();
// //                     handleOpenModal(tpl, "configure");
// //                   }}
// //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-2xs"
// //                 >
// //                   <Sliders size={14} /> Configure
// //                 </button>
// //               </div>

// //             </div>
// //           );
// //         })}
// //       </div>

// //       {/* ================= MODAL FOR PREVIEW & CONFIGURE ================= */}
// //       {activeModalTemplate && (
// //         <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
// //           <div 
// //             className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
// //             onClick={() => setActiveModalTemplate(null)}
// //           />

// //           <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            
// //             {/* Modal Header */}
// //             <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
// //               <div className="flex items-center gap-3">
// //                 <div className="w-10 h-10 bg-teal-900 text-white rounded-xl flex items-center justify-center shadow-xs">
// //                   <FileText size={20} />
// //                 </div>
// //                 <div>
// //                   <h2 className="text-sm font-extrabold text-slate-900">{activeModalTemplate.name}</h2>
// //                   <p className="text-[10px] font-mono font-bold text-slate-400 uppercase">
// //                     {activeModalTemplate.code} • {activeModalTemplate.department}
// //                   </p>
// //                 </div>
// //               </div>

// //               {/* Modal Tabs */}
// //               <div className="flex bg-slate-200/70 p-1 rounded-xl border border-slate-300/60">
// //                 <button
// //                   type="button"
// //                   onClick={() => setModalTab("preview")}
// //                   className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
// //                     modalTab === "preview" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
// //                   }`}
// //                 >
// //                   <Eye size={14} /> Live Preview
// //                 </button>
// //                 <button
// //                   type="button"
// //                   onClick={() => setModalTab("configure")}
// //                   className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
// //                     modalTab === "configure" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
// //                   }`}
// //                 >
// //                   <Settings2 size={14} /> Layout Rules
// //                 </button>
// //               </div>

// //               <button 
// //                 onClick={() => setActiveModalTemplate(null)}
// //                 className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-200 rounded-xl transition-colors"
// //               >
// //                 <X size={20} />
// //               </button>
// //             </div>

// //             {/* Modal Body */}
// //             <div className="p-6 overflow-y-auto flex-1 bg-slate-100/50">
// //               {modalTab === "preview" ? (
// //                 /* FULL PRINT PREVIEW CANVA */
// //                 <div className="max-w-2xl mx-auto bg-white border border-slate-300 rounded-2xl shadow-xl p-8 space-y-6 font-sans">
                  
// //                   {/* Document Header */}
// //                   <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-start">
// //                     <div className="flex items-center gap-3">
// //                       <div className="w-12 h-12 bg-teal-900 text-white rounded-xl flex items-center justify-center font-bold text-xl">
// //                         L
// //                       </div>
// //                       <div>
// //                         <h1 className="text-base font-black text-slate-900">PULSELIMS ACCREDITED LABORATORY</h1>
// //                         <p className="text-[10px] font-mono text-slate-500">NABL Accreditation No: TC-12345 | ISO 15189:2022</p>
// //                       </div>
// //                     </div>
// //                     {editableConfig.show_nabl_accreditation && (
// //                       <div className="border border-blue-600 bg-blue-50 text-blue-700 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
// //                         NABL Certified
// //                       </div>
// //                     )}
// //                   </div>

// //                   {/* Patient Info Block */}
// //                   <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
// //                     <div>
// //                       <span className="text-slate-400 uppercase text-[9px] font-bold block">Patient Details</span>
// //                       <p className="font-bold text-slate-900 text-sm mt-0.5">Rahul Sharma (26y / Male)</p>
// //                       <p className="text-slate-500 font-mono text-[11px]">Accession: ACC-2026-9982</p>
// //                     </div>
// //                     <div className="text-right">
// //                       <span className="text-slate-400 uppercase text-[9px] font-bold block">Collection Date</span>
// //                       <p className="font-semibold text-slate-800 mt-0.5">Oct 12, 2026 - 08:30 AM</p>
// //                       <p className="text-teal-700 font-bold text-[11px]">Priority: ROUTINE</p>
// //                     </div>
// //                   </div>

// //                   {/* Sample Test Results Table */}
// //                   <div className="space-y-2">
// //                     <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
// //                       Department: {activeModalTemplate.department}
// //                     </h4>
// //                     <table className="w-full text-left text-xs border-collapse">
// //                       <thead>
// //                         <tr className="border-b border-slate-300 text-slate-500 font-bold bg-slate-50">
// //                           <th className="py-2 px-3">Test Investigation</th>
// //                           <th className="py-2 px-3">Result</th>
// //                           <th className="py-2 px-3">Biological Ref. Interval</th>
// //                           <th className="py-2 px-3">Units</th>
// //                         </tr>
// //                       </thead>
// //                       <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
// //                         <tr>
// //                           <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">Hemoglobin (Hb)</td>
// //                           <td className="py-2.5 px-3 font-bold text-teal-700">14.2</td>
// //                           <td className="py-2.5 px-3 text-slate-600">13.0 - 17.0</td>
// //                           <td className="py-2.5 px-3 text-slate-500">g/dL</td>
// //                         </tr>
// //                         <tr>
// //                           <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">Total Leucocyte Count (TLC)</td>
// //                           <td className="py-2.5 px-3 font-bold text-teal-700">7,400</td>
// //                           <td className="py-2.5 px-3 text-slate-600">4,000 - 11,000</td>
// //                           <td className="py-2.5 px-3 text-slate-500">cells/cumm</td>
// //                         </tr>
// //                       </tbody>
// //                     </table>
// //                   </div>

// //                   {/* Document Footer & Signatures */}
// //                   <div className="border-t border-slate-300 pt-6 mt-8 flex justify-between items-end text-xs">
// //                     <div>
// //                       <p className="text-[10px] font-mono text-slate-400">Font Family: {editableConfig.font_family}</p>
// //                       <p className="text-[10px] font-mono text-slate-400">Header: {editableConfig.header_height_mm}mm | Footer: {editableConfig.footer_height_mm}mm</p>
// //                     </div>
// //                     <div className="text-center space-y-1">
// //                       <div className="w-32 border-b border-dashed border-slate-400 pb-2 font-serif italic font-bold text-slate-700">
// //                         Dr. A. Verma
// //                       </div>
// //                       <p className="text-[10px] font-bold text-slate-600 uppercase">
// //                         Mode: {editableConfig.signature_mode}
// //                       </p>
// //                     </div>
// //                   </div>

// //                 </div>
// //               ) : (
// //                 /* LAYOUT CONFIGURATION FORM */
// //                 <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-5">
// //                   <h4 className="text-xs font-black uppercase tracking-widest text-slate-800 border-b border-slate-100 pb-3">
// //                     Edit Layout Parameters
// //                   </h4>

// //                   <div className="grid grid-cols-2 gap-4">
// //                     <div>
// //                       <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Header Height (mm)</label>
// //                       <input 
// //                         type="number"
// //                         value={editableConfig.header_height_mm}
// //                         onChange={(e) => setEditableConfig(prev => ({ ...prev, header_height_mm: Number(e.target.value) }))}
// //                         className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold"
// //                       />
// //                     </div>
// //                     <div>
// //                       <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Footer Height (mm)</label>
// //                       <input 
// //                         type="number"
// //                         value={editableConfig.footer_height_mm}
// //                         onChange={(e) => setEditableConfig(prev => ({ ...prev, footer_height_mm: Number(e.target.value) }))}
// //                         className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold"
// //                       />
// //                     </div>
// //                   </div>

// //                   <div>
// //                     <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Typography Font Family</label>
// //                     <select
// //                       value={editableConfig.font_family}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, font_family: e.target.value }))}
// //                       className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
// //                     >
// //                       <option value="Inter, sans-serif">Inter, sans-serif</option>
// //                       <option value="Roboto, sans-serif">Roboto, sans-serif</option>
// //                       <option value="Times New Roman, serif">Times New Roman, serif</option>
// //                     </select>
// //                   </div>

// //                   <div>
// //                     <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Signature Mode</label>
// //                     <select
// //                       value={editableConfig.signature_mode}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, signature_mode: e.target.value }))}
// //                       className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
// //                     >
// //                       <option value="digital_seal">Digital Seal</option>
// //                       <option value="dual_pathologist">Dual Pathologist</option>
// //                       <option value="single_microbiologist">Single Microbiologist</option>
// //                     </select>
// //                   </div>

// //                   <div className="flex items-center justify-between pt-2">
// //                     <span className="text-xs font-bold text-slate-700">Show NABL Accreditation Badge</span>
// //                     <input 
// //                       type="checkbox"
// //                       checked={editableConfig.show_nabl_accreditation}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, show_nabl_accreditation: e.target.checked }))}
// //                       className="w-4 h-4 accent-teal-600 rounded"
// //                     />
// //                   </div>

// //                   <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
// //                     <button 
// //                       type="button" 
// //                       onClick={() => setActiveModalTemplate(null)}
// //                       className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
// //                     >
// //                       Cancel
// //                     </button>
// //                     <button 
// //                       type="button" 
// //                       onClick={() => {
// //                         toast.success("Configuration Saved", "Layout settings applied successfully.");
// //                         setActiveModalTemplate(null);
// //                       }}
// //                       className="px-4 py-2 text-xs font-bold text-white bg-teal-600 rounded-xl hover:bg-teal-700 transition-colors shadow-sm"
// //                     >
// //                       Save Configuration
// //                     </button>
// //                   </div>
// //                 </div>
// //               )}
// //             </div>

// //             {/* Modal Footer */}
// //             {modalTab === "preview" && (
// //               <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end gap-3">
// //                 <button
// //                   type="button"
// //                   onClick={() => window.print()}
// //                   className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors"
// //                 >
// //                   <Printer size={15} /> Print Sample Report
// //                 </button>
// //               </div>
// //             )}

// //           </div>
// //         </div>
// //       )}

// //     </div>
// //   );
// // }




// // "use client";

// // import { useEffect, useState } from "react";
// // import { 
// //   FileCheck, Sliders, Printer, ShieldCheck, 
// //   X, Building2, Eye, Settings2, FileText 
// // } from "lucide-react";

// // interface LayoutConfig {
// //   header_height_mm?: number;
// //   footer_height_mm?: number;
// //   show_nabl_accreditation?: boolean;
// //   signature_mode?: string;
// //   font_family?: string;
// // }

// // interface ReportTemplate {
// //   id: string;
// //   lab_id?: string;
// //   name: string;
// //   code: string;
// //   department: string;
// //   is_default: boolean;
// //   layout_config?: LayoutConfig; // 🚀 Marked optional for safety
// //   created_at?: string;
// // }

// // // Fallback default config if layout_config is null or missing from backend
// // const DEFAULT_CONFIG: LayoutConfig = {
// //   header_height_mm: 32,
// //   footer_height_mm: 20,
// //   show_nabl_accreditation: true,
// //   signature_mode: "digital_seal",
// //   font_family: "Inter, sans-serif",
// // };

// // export function ReportTemplateSelector() {
// //   const [templates, setTemplates] = useState<ReportTemplate[]>([]);
// //   const [loading, setLoading] = useState(true);
  
// //   // Modal & Configuration State
// //   const [activeModalTemplate, setActiveModalTemplate] = useState<ReportTemplate | null>(null);
// //   const [modalTab, setModalTab] = useState<"preview" | "configure">("preview");
// //   const [editableConfig, setEditableConfig] = useState<LayoutConfig>(DEFAULT_CONFIG);

// //   useEffect(() => {
// //     fetch("http://localhost:8000/api/v1/templates", {
// //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// //     })
// //       .then((res) => res.json())
// //       .then((data) => {
// //         setTemplates(Array.isArray(data) ? data : []);
// //         setLoading(false);
// //       })
// //       .catch((err) => {
// //         console.error("Failed to load templates", err);
// //         setLoading(false);
// //       });
// //   }, []);

// //   const handleSetDefault = (templateId: string, e: React.MouseEvent | React.ChangeEvent) => {
// //     e.stopPropagation();
// //     setTemplates(prev => prev.map(t => ({
// //       ...t,
// //       is_default: t.id === templateId
// //     })));
// //   };

// //   const handleOpenModal = (tpl: ReportTemplate, tab: "preview" | "configure" = "preview") => {
// //     setActiveModalTemplate(tpl);
// //     // 🚀 Safe fallback merge if template's layout_config is undefined
// //     setEditableConfig({ ...DEFAULT_CONFIG, ...(tpl.layout_config || {}) });
// //     setModalTab(tab);
// //   };

// //   if (loading) {
// //     return (
// //       <div className="flex h-64 items-center justify-center text-slate-400 font-medium text-xs">
// //         Loading accreditation-ready templates...
// //       </div>
// //     );
// //   }

// //   return (
// //     <div className="space-y-6 p-6 max-w-7xl mx-auto">
      
// //       {/* Section Header */}
// //       <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
// //         <div>
// //           <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
// //             <FileCheck size={18} className="text-teal-600" /> Report Layout & NABL Templates
// //           </h3>
// //           <p className="text-xs font-medium text-slate-500 mt-0.5">
// //             Manage accredited diagnostic report formats, header configurations, and default printing rules.
// //           </p>
// //         </div>
// //         <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1 rounded-lg shadow-2xs">
// //           {templates.length} Active Layouts
// //         </span>
// //       </div>

// //       {/* Template Grid */}
// //       <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
// //         {templates.map((tpl) => {
// //           // 🚀 Guarded safely against undefined layout_config
// //           const config = tpl.layout_config || DEFAULT_CONFIG;

// //           return (
// //             <div
// //               key={tpl.id}
// //               onClick={() => handleOpenModal(tpl, "preview")}
// //               className={`group relative flex flex-col justify-between rounded-2xl border transition-all duration-300 cursor-pointer overflow-hidden bg-white ${
// //                 tpl.is_default
// //                   ? "border-teal-600 shadow-md ring-2 ring-teal-600/10"
// //                   : "border-slate-200 hover:border-slate-300 hover:shadow-lg"
// //               }`}
// //             >
              
// //               {/* Card Header & Radio Default Toggle */}
// //               <div className="p-5 pb-3">
// //                 <div className="flex items-center justify-between gap-2 mb-3">
// //                   <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-700">
// //                     {tpl.department}
// //                   </span>

// //                   <label 
// //                     onClick={(e) => e.stopPropagation()}
// //                     className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
// //                       tpl.is_default 
// //                         ? "bg-teal-50 border-teal-200 text-teal-800" 
// //                         : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
// //                     }`}
// //                   >
// //                     <input 
// //                       type="radio" 
// //                       name="default_template_radio"
// //                       checked={tpl.is_default}
// //                       onChange={(e) => handleSetDefault(tpl.id, e)}
// //                       className="accent-teal-600 w-3.5 h-3.5"
// //                     />
// //                     {tpl.is_default ? "Default Layout" : "Set as Default"}
// //                   </label>
// //                 </div>

// //                 <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-teal-900 transition-colors line-clamp-1">
// //                   {tpl.name}
// //                 </h3>
// //                 <p className="font-mono text-[10.5px] text-slate-400 mt-0.5">
// //                   Code: <span className="text-slate-600 font-semibold">{tpl.code}</span>
// //                 </p>
// //               </div>

// //               {/* LIVE REPORT MINI-PREVIEW PAPER CANVAS SNAPSHOT */}
// //               <div className="px-5 py-2">
// //                 <div className="relative w-full h-36 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-inner overflow-hidden group-hover:border-slate-300 transition-colors">
// //                   <div className="absolute inset-0 opacity-[0.03] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:8px_8px] pointer-events-none" />

// //                   {/* Paper Header */}
// //                   <div className="border-b border-slate-200 pb-1.5 flex items-center justify-between">
// //                     <div className="flex items-center gap-1.5">
// //                       <div className="w-3.5 h-3.5 bg-teal-600 rounded-xs flex items-center justify-center text-white">
// //                         <Building2 size={8} />
// //                       </div>
// //                       <div className="space-y-0.5">
// //                         <div className="w-16 h-1.5 bg-slate-800 rounded-2xs" />
// //                         <div className="w-10 h-1 bg-slate-300 rounded-2xs" />
// //                       </div>
// //                     </div>
// //                     {config.show_nabl_accreditation && (
// //                       <div className="flex items-center gap-0.5 bg-blue-50 border border-blue-200 px-1 py-0.5 rounded-[3px]">
// //                         <ShieldCheck size={8} className="text-blue-600" />
// //                         <span className="text-[7px] font-bold text-blue-700 uppercase">NABL</span>
// //                       </div>
// //                     )}
// //                   </div>

// //                   {/* Patient Stub */}
// //                   <div className="grid grid-cols-2 gap-1 py-1 bg-white/70 px-1.5 rounded border border-slate-200/50">
// //                     <div className="space-y-0.5">
// //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-16 h-1.5 bg-slate-700 rounded-2xs" />
// //                     </div>
// //                     <div className="space-y-0.5 text-right flex flex-col items-end">
// //                       <div className="w-10 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-12 h-1.5 bg-slate-700 rounded-2xs" />
// //                     </div>
// //                   </div>

// //                   {/* Wireframe Table */}
// //                   <div className="space-y-1">
// //                     <div className="flex justify-between bg-slate-200/70 px-1 py-0.5 rounded-[2px]">
// //                       <div className="w-10 h-1 bg-slate-600 rounded-2xs" />
// //                       <div className="w-6 h-1 bg-slate-600 rounded-2xs" />
// //                       <div className="w-8 h-1 bg-slate-600 rounded-2xs" />
// //                     </div>
// //                     <div className="flex justify-between px-1">
// //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// //                       <div className="w-5 h-1 bg-teal-600 rounded-2xs" />
// //                       <div className="w-7 h-1 bg-slate-300 rounded-2xs" />
// //                     </div>
// //                   </div>

// //                   {/* Footer & Signature */}
// //                   <div className="border-t border-slate-200 pt-1 flex justify-between items-end text-[7px] font-mono text-slate-400">
// //                     <span>{config.font_family ?? "Inter, sans-serif"}</span>
// //                     <span>Sig: {config.signature_mode ?? "digital_seal"}</span>
// //                   </div>
// //                 </div>
// //               </div>

// //               {/* Compliance Tag */}
// //               <div className="px-5 py-2">
// //                 <div className="flex items-center gap-2 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
// //                   <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
// //                   <span className="line-clamp-1 font-medium">
// //                     Header: {config.header_height_mm ?? 32}mm | Footer: {config.footer_height_mm ?? 20}mm
// //                   </span>
// //                 </div>
// //               </div>

// //               {/* Card Footer Actions */}
// //               <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 mt-1">
// //                 <button
// //                   type="button"
// //                   onClick={(e) => {
// //                     e.stopPropagation();
// //                     handleOpenModal(tpl, "preview");
// //                   }}
// //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-teal-700 transition-colors shadow-2xs"
// //                 >
// //                   <Printer size={14} /> Full Preview
// //                 </button>
// //                 <button
// //                   type="button"
// //                   onClick={(e) => {
// //                     e.stopPropagation();
// //                     handleOpenModal(tpl, "configure");
// //                   }}
// //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-2xs"
// //                 >
// //                   <Sliders size={14} /> Configure
// //                 </button>
// //               </div>

// //             </div>
// //           );
// //         })}
// //       </div>

// //       {/* ================= MODAL ================= */}
// //       {activeModalTemplate && (
// //         <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
// //           <div 
// //             className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
// //             onClick={() => setActiveModalTemplate(null)}
// //           />

// //           <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            
// //             {/* Modal Header */}
// //             <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
// //               <div className="flex items-center gap-3">
// //                 <div className="w-10 h-10 bg-teal-900 text-white rounded-xl flex items-center justify-center shadow-xs">
// //                   <FileText size={20} />
// //                 </div>
// //                 <div>
// //                   <h2 className="text-sm font-extrabold text-slate-900">{activeModalTemplate.name}</h2>
// //                   <p className="text-[10px] font-mono font-bold text-slate-400 uppercase">
// //                     {activeModalTemplate.code} • {activeModalTemplate.department}
// //                   </p>
// //                 </div>
// //               </div>

// //               {/* Modal Tabs */}
// //               <div className="flex bg-slate-200/70 p-1 rounded-xl border border-slate-300/60">
// //                 <button
// //                   type="button"
// //                   onClick={() => setModalTab("preview")}
// //                   className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
// //                     modalTab === "preview" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
// //                   }`}
// //                 >
// //                   <Eye size={14} /> Live Preview
// //                 </button>
// //                 <button
// //                   type="button"
// //                   onClick={() => setModalTab("configure")}
// //                   className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
// //                     modalTab === "configure" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
// //                   }`}
// //                 >
// //                   <Settings2 size={14} /> Layout Rules
// //                 </button>
// //               </div>

// //               <button 
// //                 onClick={() => setActiveModalTemplate(null)}
// //                 className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-200 rounded-xl transition-colors"
// //               >
// //                 <X size={20} />
// //               </button>
// //             </div>

// //             {/* Modal Body */}
// //             <div className="p-6 overflow-y-auto flex-1 bg-slate-100/50">
// //               {modalTab === "preview" ? (
// //                 /* FULL PRINT PREVIEW */
// //                 <div className="max-w-2xl mx-auto bg-white border border-slate-300 rounded-2xl shadow-xl p-8 space-y-6 font-sans">
                  
// //                   {/* Document Header */}
// //                   <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-start">
// //                     <div className="flex items-center gap-3">
// //                       <div className="w-12 h-12 bg-teal-900 text-white rounded-xl flex items-center justify-center font-bold text-xl">
// //                         L
// //                       </div>
// //                       <div>
// //                         <h1 className="text-base font-black text-slate-900">PULSELIMS ACCREDITED LABORATORY</h1>
// //                         <p className="text-[10px] font-mono text-slate-500">NABL Accreditation No: TC-12345 | ISO 15189:2022</p>
// //                       </div>
// //                     </div>
// //                     {editableConfig.show_nabl_accreditation && (
// //                       <div className="border border-blue-600 bg-blue-50 text-blue-700 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
// //                         NABL Certified
// //                       </div>
// //                     )}
// //                   </div>

// //                   {/* Patient Info Block */}
// //                   <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
// //                     <div>
// //                       <span className="text-slate-400 uppercase text-[9px] font-bold block">Patient Details</span>
// //                       <p className="font-bold text-slate-900 text-sm mt-0.5">Rahul Sharma (26y / Male)</p>
// //                       <p className="text-slate-500 font-mono text-[11px]">Accession: ACC-2026-9982</p>
// //                     </div>
// //                     <div className="text-right">
// //                       <span className="text-slate-400 uppercase text-[9px] font-bold block">Collection Date</span>
// //                       <p className="font-semibold text-slate-800 mt-0.5">Oct 12, 2026 - 08:30 AM</p>
// //                       <p className="text-teal-700 font-bold text-[11px]">Priority: ROUTINE</p>
// //                     </div>
// //                   </div>

// //                   {/* Sample Test Results Table */}
// //                   <div className="space-y-2">
// //                     <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
// //                       Department: {activeModalTemplate.department}
// //                     </h4>
// //                     <table className="w-full text-left text-xs border-collapse">
// //                       <thead>
// //                         <tr className="border-b border-slate-300 text-slate-500 font-bold bg-slate-50">
// //                           <th className="py-2 px-3">Test Investigation</th>
// //                           <th className="py-2 px-3">Result</th>
// //                           <th className="py-2 px-3">Biological Ref. Interval</th>
// //                           <th className="py-2 px-3">Units</th>
// //                         </tr>
// //                       </thead>
// //                       <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
// //                         <tr>
// //                           <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">Hemoglobin (Hb)</td>
// //                           <td className="py-2.5 px-3 font-bold text-teal-700">14.2</td>
// //                           <td className="py-2.5 px-3 text-slate-600">13.0 - 17.0</td>
// //                           <td className="py-2.5 px-3 text-slate-500">g/dL</td>
// //                         </tr>
// //                         <tr>
// //                           <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">Total Leucocyte Count (TLC)</td>
// //                           <td className="py-2.5 px-3 font-bold text-teal-700">7,400</td>
// //                           <td className="py-2.5 px-3 text-slate-600">4,000 - 11,000</td>
// //                           <td className="py-2.5 px-3 text-slate-500">cells/cumm</td>
// //                         </tr>
// //                       </tbody>
// //                     </table>
// //                   </div>

// //                   {/* Document Footer & Signatures */}
// //                   <div className="border-t border-slate-300 pt-6 mt-8 flex justify-between items-end text-xs">
// //                     <div>
// //                       <p className="text-[10px] font-mono text-slate-400">Font Family: {editableConfig.font_family}</p>
// //                       <p className="text-[10px] font-mono text-slate-400">Header: {editableConfig.header_height_mm}mm | Footer: {editableConfig.footer_height_mm}mm</p>
// //                     </div>
// //                     <div className="text-center space-y-1">
// //                       <div className="w-32 border-b border-dashed border-slate-400 pb-2 font-serif italic font-bold text-slate-700">
// //                         Dr. A. Verma
// //                       </div>
// //                       <p className="text-[10px] font-bold text-slate-600 uppercase">
// //                         Mode: {editableConfig.signature_mode}
// //                       </p>
// //                     </div>
// //                   </div>

// //                 </div>
// //               ) : (
// //                 /* LAYOUT CONFIGURATION FORM */
// //                 <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-5">
// //                   <h4 className="text-xs font-black uppercase tracking-widest text-slate-800 border-b border-slate-100 pb-3">
// //                     Edit Layout Parameters
// //                   </h4>

// //                   <div className="grid grid-cols-2 gap-4">
// //                     <div>
// //                       <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Header Height (mm)</label>
// //                       <input 
// //                         type="number"
// //                         value={editableConfig.header_height_mm ?? 32}
// //                         onChange={(e) => setEditableConfig(prev => ({ ...prev, header_height_mm: Number(e.target.value) }))}
// //                         className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold"
// //                       />
// //                     </div>
// //                     <div>
// //                       <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Footer Height (mm)</label>
// //                       <input 
// //                         type="number"
// //                         value={editableConfig.footer_height_mm ?? 20}
// //                         onChange={(e) => setEditableConfig(prev => ({ ...prev, footer_height_mm: Number(e.target.value) }))}
// //                         className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold"
// //                       />
// //                     </div>
// //                   </div>

// //                   <div>
// //                     <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Typography Font Family</label>
// //                     <select
// //                       value={editableConfig.font_family ?? "Inter, sans-serif"}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, font_family: e.target.value }))}
// //                       className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
// //                     >
// //                       <option value="Inter, sans-serif">Inter, sans-serif</option>
// //                       <option value="Roboto, sans-serif">Roboto, sans-serif</option>
// //                       <option value="Times New Roman, serif">Times New Roman, serif</option>
// //                     </select>
// //                   </div>

// //                   <div>
// //                     <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Signature Mode</label>
// //                     <select
// //                       value={editableConfig.signature_mode ?? "digital_seal"}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, signature_mode: e.target.value }))}
// //                       className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
// //                     >
// //                       <option value="digital_seal">Digital Seal</option>
// //                       <option value="dual_pathologist">Dual Pathologist</option>
// //                       <option value="single_microbiologist">Single Microbiologist</option>
// //                     </select>
// //                   </div>

// //                   <div className="flex items-center justify-between pt-2">
// //                     <span className="text-xs font-bold text-slate-700">Show NABL Accreditation Badge</span>
// //                     <input 
// //                       type="checkbox"
// //                       checked={editableConfig.show_nabl_accreditation ?? true}
// //                       onChange={(e) => setEditableConfig(prev => ({ ...prev, show_nabl_accreditation: e.target.checked }))}
// //                       className="w-4 h-4 accent-teal-600 rounded"
// //                     />
// //                   </div>

// //                   <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
// //                     <button 
// //                       type="button" 
// //                       onClick={() => setActiveModalTemplate(null)}
// //                       className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
// //                     >
// //                       Cancel
// //                     </button>
// //                     <button 
// //                       type="button" 
// //                       onClick={() => {
// //                         setActiveModalTemplate(null);
// //                       }}
// //                       className="px-4 py-2 text-xs font-bold text-white bg-teal-600 rounded-xl hover:bg-teal-700 transition-colors shadow-sm"
// //                     >
// //                       Save Configuration
// //                     </button>
// //                   </div>
// //                 </div>
// //               )}
// //             </div>

// //             {/* Modal Footer */}
// //             {modalTab === "preview" && (
// //               <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end gap-3">
// //                 <button
// //                   type="button"
// //                   onClick={() => window.print()}
// //                   className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors"
// //                 >
// //                   <Printer size={15} /> Print Sample Report
// //                 </button>
// //               </div>
// //             )}

// //           </div>
// //         </div>
// //       )}

// //     </div>
// //   );
// // }

// // // "use client";
// // // import { useEffect, useState } from "react";
// // // import { FileText, CheckCircle, Sliders, Printer, ShieldCheck, Check, Building2, FileCheck } from "lucide-react";

// // // interface ReportTemplate {
// // //   id: string;
// // //   name: string;
// // //   code: string;
// // //   department: string;
// // //   is_default: boolean;
// // //   created_at: string;
// // // }

// // // export function ReportTemplateSelector() {
// // //   const [templates, setTemplates] = useState<ReportTemplate[]>([]);
// // //   const [loading, setLoading] = useState(true);
// // //   const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");

// // //   useEffect(() => {
// // //     // Fetch from your FastAPI endpoint
// // //     fetch("http://localhost:8000/api/v1/templates", {
// // //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// // //     })
// // //       .then((res) => res.json())
// // //       .then((data) => {
// // //         setTemplates(data);
// // //         // Automatically select the default template on load
// // //         const defaultTpl = data.find((t: ReportTemplate) => t.is_default) || data[0];
// // //         if (defaultTpl) setSelectedTemplateId(defaultTpl.id);
// // //         setLoading(false);
// // //       })
// // //       .catch((err) => console.error("Failed to load templates", err));
// // //   }, []);

// // //   if (loading) {
// // //     return (
// // //       <div className="flex h-64 items-center justify-center text-slate-400">
// // //         Loading accreditation-ready templates...
// // //       </div>
// // //     );
// // //   }

// // //   return (
// // //     <div className="space-y-6 p-6">
      
// // //       {/* Section Header */}
// // //       <div className="flex items-center justify-between">
// // //         <div>
// // //           <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
// // //             <FileCheck size={16} className="text-teal-600" /> Report Layout Templates
// // //           </h3>
// // //           <p className="text-[11px] font-medium text-slate-400 mt-0.5">
// // //             Select and customize NABL/CAP compliant laboratory report formats.
// // //           </p>
// // //         </div>
// // //         <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-1 rounded-md shadow-2xs">
// // //           {templates.length} Templates Configured
// // //         </span>
// // //       </div>

// // //       {/* Template Grid */}
// // //       <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
// // //         {templates.map((tpl) => {
// // //           const isSelected = selectedTemplateId === tpl.id;

// // //           return (
// // //             <div
// // //               key={tpl.id}
// // //               onClick={() => setSelectedTemplateId(tpl.id)}
// // //               className={`relative flex flex-col justify-between rounded-2xl border transition-all duration-300 cursor-pointer overflow-hidden ${
// // //                 isSelected
// // //                   ? "bg-white border-teal-600 shadow-md ring-2 ring-teal-600/20"
// // //                   : "bg-white border-slate-200/90 hover:border-slate-300 hover:shadow-lg"
// // //               }`}
// // //             >
              
// // //               {/* Card Header Info */}
// // //               <div className="p-5 pb-3 bg-white">
// // //                 <div className="flex items-center justify-between gap-2 mb-3">
// // //                   <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200/60 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-700">
// // //                     {tpl.department}
// // //                   </span>

// // //                   <div className="flex items-center gap-1.5">
// // //                     {tpl.is_default && (
// // //                       <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
// // //                         <CheckCircle className="h-3.5 w-3.5" /> Default
// // //                       </span>
// // //                     )}

// // //                     {isSelected && (
// // //                       <span className="w-5 h-5 bg-teal-600 text-white rounded-full flex items-center justify-center shadow-2xs animate-in zoom-in-75">
// // //                         <Check size={12} strokeWidth={3} />
// // //                       </span>
// // //                     )}
// // //                   </div>
// // //                 </div>

// // //                 <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-teal-900 transition-colors line-clamp-1">
// // //                   {tpl.name}
// // //                 </h3>
// // //                 <p className="font-mono text-[10.5px] text-slate-400 mt-0.5">
// // //                   Code: <span className="text-slate-600 font-semibold">{tpl.code}</span>
// // //                 </p>
// // //               </div>

// // //               {/* 📄 LIVE REPORT MINI-PREVIEW PAPER CANVAS */}
// // //               <div className="px-5 py-2">
// // //                 <div className="relative w-full h-36 bg-slate-50 border border-slate-200/70 rounded-xl p-3 flex flex-col justify-between shadow-inner overflow-hidden">
                  
// // //                   {/* Subtle Paper Watermark Grid */}
// // //                   <div className="absolute inset-0 opacity-[0.03] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:8px_8px] pointer-events-none" />

// // //                   {/* 1. Paper Header Skeleton */}
// // //                   <div className="border-b border-slate-200/80 pb-1.5 flex items-center justify-between">
// // //                     <div className="flex items-center gap-1.5">
// // //                       <div className="w-3.5 h-3.5 bg-teal-600 rounded-xs flex items-center justify-center text-white shrink-0">
// // //                         <Building2 size={8} />
// // //                       </div>
// // //                       <div className="space-y-0.5">
// // //                         <div className="w-16 h-1.5 bg-slate-800 rounded-2xs" />
// // //                         <div className="w-10 h-1 bg-slate-300 rounded-2xs" />
// // //                       </div>
// // //                     </div>
// // //                     <div className="flex items-center gap-0.5 bg-blue-50 border border-blue-200/60 px-1 py-0.5 rounded-[3px]">
// // //                       <ShieldCheck size={8} className="text-blue-600 shrink-0" />
// // //                       <span className="text-[7px] font-bold text-blue-700 tracking-tighter uppercase">NABL</span>
// // //                     </div>
// // //                   </div>

// // //                   {/* 2. Patient Info Grid Stub */}
// // //                   <div className="grid grid-cols-2 gap-1 py-1 bg-white/70 px-1.5 rounded border border-slate-200/40">
// // //                     <div className="space-y-0.5">
// // //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// // //                       <div className="w-16 h-1.5 bg-slate-700 rounded-2xs" />
// // //                     </div>
// // //                     <div className="space-y-0.5 text-right flex flex-col items-end">
// // //                       <div className="w-10 h-1 bg-slate-400 rounded-2xs" />
// // //                       <div className="w-12 h-1.5 bg-slate-700 rounded-2xs" />
// // //                     </div>
// // //                   </div>

// // //                   {/* 3. Diagnostic Results Wireframe Table */}
// // //                   <div className="space-y-1 my-0.5">
// // //                     <div className="flex justify-between bg-slate-200/60 px-1 py-0.5 rounded-[2px]">
// // //                       <div className="w-10 h-1 bg-slate-600 rounded-2xs" />
// // //                       <div className="w-6 h-1 bg-slate-600 rounded-2xs" />
// // //                       <div className="w-8 h-1 bg-slate-600 rounded-2xs" />
// // //                     </div>
// // //                     <div className="flex justify-between px-1 py-0.5">
// // //                       <div className="w-12 h-1 bg-slate-400 rounded-2xs" />
// // //                       <div className="w-5 h-1 bg-teal-600 font-bold rounded-2xs" />
// // //                       <div className="w-7 h-1 bg-slate-300 rounded-2xs" />
// // //                     </div>
// // //                   </div>

// // //                   {/* 4. Footer & Signature Wireframe */}
// // //                   <div className="border-t border-slate-200/80 pt-1.5 flex justify-between items-end">
// // //                     <div className="text-[7px] font-mono text-slate-400">Page 1 of 1</div>
// // //                     <div className="flex gap-2">
// // //                       <div className="flex flex-col items-center">
// // //                         <div className="w-6 h-1 border-b border-dashed border-slate-400 mb-0.5" />
// // //                         <div className="w-8 h-0.5 bg-slate-400 rounded-2xs" />
// // //                       </div>
// // //                     </div>
// // //                   </div>

// // //                 </div>
// // //               </div>

// // //               {/* Compliance Label */}
// // //               <div className="px-5 py-2">
// // //                 <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
// // //                   <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
// // //                   <span className="line-clamp-1 font-medium">NABL Compliant Header & Footer Configured</span>
// // //                 </div>
// // //               </div>

// // //               {/* Card Footer Actions */}
// // //               <div className="p-4 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between gap-2 mt-1">
// // //                 <button
// // //                   type="button"
// // //                   onClick={(e) => {
// // //                     e.stopPropagation();
// // //                     // Handle preview click
// // //                   }}
// // //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-100 hover:text-teal-700 transition-colors shadow-2xs outline-none"
// // //                 >
// // //                   <Printer className="h-4 w-4" /> Preview
// // //                 </button>
// // //                 <button
// // //                   type="button"
// // //                   onClick={(e) => {
// // //                     e.stopPropagation();
// // //                     // Handle configure click
// // //                   }}
// // //                   className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-2xs outline-none"
// // //                 >
// // //                   <Sliders className="h-4 w-4" /> Configure
// // //                 </button>
// // //               </div>

// // //             </div>
// // //           );
// // //         })}
// // //       </div>
// // //     </div>
// // //   );
// // // }
// // // // "use client";
// // // // import { useEffect, useState } from "react";
// // // // import { FileText, CheckCircle, Sliders, Printer, ShieldCheck } from "lucide-react";

// // // // interface ReportTemplate {
// // // //   id: string;
// // // //   name: string;
// // // //   code: string;
// // // //   department: string;
// // // //   is_default: boolean;
// // // //   created_at: string;
// // // // }

// // // // export function ReportTemplateSelector(){

// // // //   const [templates, setTemplates] = useState<ReportTemplate[]>([]);
// // // //   const [loading, setLoading] = useState(true);

// // // //   useEffect(() => {
// // // //     // Fetch from your FastAPI endpoint
// // // //     fetch("http://localhost:8000/api/v1/templates", {
// // // //       headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
// // // //     })
// // // //       .then((res) => res.json())
// // // //       .then((data) => {
// // // //         setTemplates(data);
// // // //         console.log(data);
// // // //         setLoading(false);
// // // //       })
// // // //       .catch((err) => console.error("Failed to load templates", err));
// // // //   }, []);

// // // //   if (loading) {
// // // //     return (
// // // //       <div className="flex h-64 items-center justify-center text-slate-400">
// // // //         Loading accreditation-ready templates...
// // // //       </div>
// // // //     );
// // // //   }
// // // // return (
// // // //     <div className="space-y-6 p-6">
// // // //       {/* Template Grid */}
// // // //       <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
// // // //         {templates.map((tpl) => (
// // // //           <div
// // // //             key={tpl.id}
// // // //             className="relative flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md transition-shadow"
// // // //           >
// // // //             <div>
// // // //               <div className="flex items-center justify-between">
// // // //                 <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
// // // //                   {tpl.department}
// // // //                 </span>
// // // //                 {tpl.is_default && (
// // // //                   <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
// // // //                     <CheckCircle className="h-3.5 w-3.5" /> Default Layout
// // // //                   </span>
// // // //                 )}
// // // //               </div>

// // // //               <h3 className="mt-4 text-lg font-semibold text-slate-900">{tpl.name}</h3>
// // // //               <p className="font-mono text-xs text-slate-400 mt-1">Code: {tpl.code}</p>
              
// // // //               <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
// // // //                 <ShieldCheck className="h-4 w-4 text-blue-600" />
// // // //                 <span>NABL Compliant Header & Footer Configured</span>
// // // //               </div>
// // // //             </div>

// // // //             <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
// // // //               <button className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-600 transition-colors">
// // // //                 <Printer className="h-4 w-4" /> Preview
// // // //               </button>
// // // //               <button className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
// // // //                 <Sliders className="h-4 w-4" /> Configure
// // // //               </button>
// // // //             </div>
// // // //           </div>
// // // //         ))}
// // // //       </div>
// // // //     </div>
// // // //   );
// // // // }

// // // // "use client";

// // // // import { memo } from "react";
// // // // import { FileText, Check, ShieldCheck, Layers } from "lucide-react";
// // // // import type { ReportTemplate } from "../schemas/report_template.schema"; // Adjust import to your schema path

// // // // interface ReportTemplateSelectorProps {
// // // //   templates: ReportTemplate[];
// // // //   selectedTemplateId?: string;
// // // //   onSelect: (template: ReportTemplate) => void;
// // // // }

// // // // export const ReportTemplateSelector = memo(({
// // // //   templates = [],
// // // //   selectedTemplateId,
// // // //   onSelect
// // // // }: ReportTemplateSelectorProps) => {
// // // //   return (
// // // //     <div className="space-y-3">
// // // //       <div className="flex items-center justify-between">
// // // //         <label className="text-xs font-black text-slate-700 uppercase tracking-widest flex items-center gap-2">
// // // //           <Layers size={14} className="text-teal-600" /> Report Layout Template
// // // //         </label>
// // // //         <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
// // // //           NABL / CAP Compliant
// // // //         </span>
// // // //       </div>

// // // //       <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
// // // //         {templates.map((template) => {
// // // //           const isSelected = selectedTemplateId === template.id;

// // // //           return (
// // // //             <div
// // // //               key={template.id} // 🚀 Unique key prop strictly provided here
// // // //               onClick={() => onSelect(template)}
// // // //               className={`relative group p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
// // // //                 isSelected
// // // //                   ? "bg-teal-50/50 border-teal-600 shadow-sm ring-1 ring-teal-600/20"
// // // //                   : "bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-sm"
// // // //               }`}
// // // //             >
// // // //               <div>
// // // //                 <div className="flex items-start justify-between gap-2 mb-2">
// // // //                   <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
// // // //                     isSelected ? "bg-teal-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
// // // //                   }`}>
// // // //                     <FileText size={16} strokeWidth={2.5} />
// // // //                   </div>
// // // //                   {template.is_default && (
// // // //                     <span className="text-[9px] font-bold uppercase tracking-widest bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60">
// // // //                       Default
// // // //                     </span>
// // // //                   )}
// // // //                 </div>

// // // //                 <h4 className="text-xs font-extrabold text-slate-900 group-hover:text-teal-900 transition-colors line-clamp-1">
// // // //                   {template.name}
// // // //                 </h4>
                
// // // //                 <p className="text-[10.5px] font-mono text-slate-500 mt-0.5">
// // // //                   {template.code} • {template.department}
// // // //                 </p>
// // // //               </div>

// // // //               <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px]">
// // // //                 <span className="flex items-center gap-1 font-semibold text-emerald-600">
// // // //                   <ShieldCheck size={12} strokeWidth={2.5} /> NABL Verified
// // // //                 </span>
// // // //                 {isSelected && (
// // // //                   <span className="w-5 h-5 bg-teal-600 text-white rounded-full flex items-center justify-center shadow-xs animate-in zoom-in duration-150">
// // // //                     <Check size={12} strokeWidth={3} />
// // // //                   </span>
// // // //                 )}
// // // //               </div>
// // // //             </div>
// // // //           );
// // // //         })}
// // // //       </div>
// // // //     </div>
// // // //   );
// // // // });

// // // // ReportTemplateSelector.displayName = "ReportTemplateSelector";