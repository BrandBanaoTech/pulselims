"use client";

import type { ReportGroup } from "../api/report.services";
import { Fragment } from "react";

interface ResultsProps {
  groups: ReportGroup[];
  disabled: boolean;
  onResultChange: (labTestId: string, parameterId: string, value: string) => void;
}

export default function Results({ groups, disabled, onResultChange }: ResultsProps) {
  const activeGroups = groups.filter((group) => group.parameters.length > 0);

  if (!activeGroups.length) {
    return (
      <p className="w-full rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        No active report parameters are configured for this order. Enable parameters in the lab test settings before entering or approving results.
      </p>
    );
  }

  return (
    <main className="flex-grow w-full">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="table-header-group">
          <tr className="border-y-[1.5px] border-black bg-gray-100 print:bg-transparent text-black">
            <th className="py-2 pl-2 font-bold w-[35%] uppercase tracking-wide">Investigation</th>
            <th className="py-2 font-bold w-[15%] uppercase tracking-wide">Result</th>
            <th className="py-2 font-bold text-center w-[10%] uppercase tracking-wide">Flag</th>
            <th className="py-2 font-bold w-[12%] uppercase tracking-wide">Unit</th>
            <th className="py-2 pr-2 font-bold uppercase tracking-wide">Reference Interval</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-300 text-black">
          {activeGroups.map((group) => (
            <Fragment key={group.lab_test_id}>
              <tr className="break-inside-avoid">
                <td
                  colSpan={5}
                  className="py-2.5 pl-2 font-extrabold bg-gray-50 print:bg-transparent uppercase border-t-[1.5px] border-black"
                >
                  {group.name}
                </td>
              </tr>
              {group.parameters.map((parameter) => {
                const abnormal = parameter.flag === "High" || parameter.flag === "Low";
                return (
                  <tr
                    key={parameter.id}
                    className={`break-inside-avoid ${abnormal ? "font-bold bg-gray-100/50 print:bg-transparent" : "font-medium"}`}
                  >
                    <td className="py-2 pl-2 text-black">
                      {parameter.name}
                      {parameter.is_required && !disabled && <span className="text-rose-700"> *</span>}
                    </td>
                    <td className="py-2 text-[13px] text-black">
                      <input
                        aria-label={`${group.name} ${parameter.name} result`}
                        type={parameter.value_type === "numeric" ? "number" : "text"}
                        step={parameter.value_type === "numeric" ? "any" : undefined}
                        value={parameter.result_value}
                        disabled={disabled}
                        onChange={(event) =>
                          onResultChange(group.lab_test_id, parameter.id, event.target.value)
                        }
                        className="bg-transparent w-full max-w-28 border-b-2 border-gray-300 focus:border-gray-600 focus:outline-none disabled:border-transparent print:border-transparent"
                      />
                    </td>
                    <td className="py-2 text-center text-black">
                      {parameter.flag === "High" ? "High (↑)" : parameter.flag === "Low" ? "Low (↓)" : parameter.flag === "Normal" ? "Normal" : "—"}
                    </td>
                    <td className="py-2 text-[11px] text-gray-700">{parameter.unit || "—"}</td>
                    <td className="py-2 pr-2 text-[11px] text-gray-700">
                      {parameter.reference_value || "—"}
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>

      <div className="mt-5 text-[11px] text-black space-y-1.5 break-inside-avoid">
        <p>
          <span className="font-bold">Interpretation:</span> High and low flags indicate results
          outside the configured reference interval. Clinical correlation is advised.
        </p>
      </div>
    </main>
  );
}
