"use client";

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { Barcode, Printer, X } from "lucide-react";
import type { IntakeRecord } from "../schemas/intake.schema";

interface SampleLabelDialogProps {
  record: IntakeRecord;
  onClose: () => void;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function SampleLabelDialog({ record, onClose }: SampleLabelDialogProps) {
  const barcodeRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!barcodeRef.current) return;
    JsBarcode(barcodeRef.current, record.accession_number, {
      format: "CODE128",
      displayValue: true,
      font: "monospace",
      fontSize: 13,
      height: 48,
      margin: 0,
      background: "#ffffff",
      lineColor: "#0f172a",
    });
  }, [record.accession_number]);

  const printLabel = () => {
    const barcode = barcodeRef.current?.outerHTML;
    if (!barcode) return;

    const printWindow = window.open("", "_blank", "popup,width=420,height=300");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the sample label.");
      return;
    }

    printWindow.document.write(`<!doctype html>
      <html><head><title>Sample label ${escapeHtml(record.accession_number)}</title>
      <style>
        @page { size: 50mm 32mm; margin: 1.5mm; }
        * { box-sizing: border-box; }
        body { margin: 0; color: #0f172a; font: 9px Arial, sans-serif; }
        main { width: 47mm; }
        .patient { font-size: 11px; font-weight: 700; overflow: hidden; white-space: nowrap; }
        .details { margin-top: 1mm; color: #334155; }
        svg { display: block; width: 45mm; height: auto; margin: 1mm auto 0; }
      </style></head><body><main>
      <div class="patient">${escapeHtml(record.patient_name)}</div>
      <div class="details">${record.patient_age}y · ${escapeHtml(record.patient_gender)}</div>
      ${barcode}
      <div class="details">${escapeHtml((record.tests || []).join(", "))}</div>
      </main></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.addEventListener("afterprint", () => printWindow.close(), { once: true });
    printWindow.print();
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="sample-label-title">
      <button
        type="button"
        aria-label="Close sample label"
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
        onClick={onClose}
      />
      <section className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Barcode size={19} className="text-teal-700" />
            <div>
              <h2 id="sample-label-title" className="text-sm font-bold text-slate-900">Sample barcode label</h2>
              <p className="text-xs text-slate-500">Accession barcode for USB scanner lookup</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={17} />
          </button>
        </header>

        <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center">
          <p className="truncate text-sm font-bold text-slate-900">{record.patient_name}</p>
          <p className="mt-0.5 text-xs text-slate-500">{record.patient_age}y · {record.patient_gender}</p>
          <svg ref={barcodeRef} className="mx-auto mt-3 max-w-full" aria-label={`Barcode for ${record.accession_number}`} />
          <p className="mt-2 text-left text-[10px] text-slate-500">{(record.tests || []).join(", ")}</p>
        </div>

        <footer className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            Close
          </button>
          <button type="button" onClick={printLabel} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800">
            <Printer size={14} />
            Print label
          </button>
        </footer>
      </section>
    </div>
  );
}
