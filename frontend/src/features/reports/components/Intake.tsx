"use client";

import type { ReportIntake, ReportGroup } from "../api/report.services";

interface IntakeProps {
  intake: ReportIntake;
  groups: ReportGroup[];
  reportedAt: string | null;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function Intake({ intake, groups, reportedAt }: IntakeProps) {
  const sampleTypes = Array.from(new Set(groups.map((group) => group.sample_type).filter(Boolean)));

  return (
    <section className="border border-black rounded-sm mb-6 text-[11px] bg-white print:break-inside-avoid w-full">
      <div className="grid grid-cols-3 divide-x divide-black">
        <div className="p-2 space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Patient Name:</span>
            <span className="font-bold text-black uppercase text-right">{intake.patient_name}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Age / Gender:</span>
            <span className="font-bold text-black">{intake.patient_age} Y / {intake.patient_gender}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">UHID / Accession:</span>
            <span className="font-bold text-black">{intake.accession_number}</span>
          </div>
        </div>

        <div className="p-2 space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Referred By:</span>
            <span className="font-bold text-black uppercase text-right">{intake.referring_doctor || "Self"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Patient Phone:</span>
            <span className="font-bold text-black">{intake.patient_phone || "—"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Sample Type:</span>
            <span className="font-bold text-black text-right">{sampleTypes.join(", ") || "—"}</span>
          </div>
        </div>

        <div className="p-2 space-y-1.5 bg-gray-50 print:bg-transparent">
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Registered:</span>
            <span className="font-bold text-black text-right">{formatDate(intake.intake_date)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Collected:</span>
            <span className="font-bold text-black text-right">{formatDate(intake.sample_collection_date)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-gray-600">Reported:</span>
            <span className="font-bold text-black text-right">{reportedAt ? formatDate(reportedAt) : "Pending approval"}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
