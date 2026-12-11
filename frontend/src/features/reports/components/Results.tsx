import React from "react";
import { ReportResult, reportService } from "../api/report.services";

export default function Results() {
  const id = window.location.pathname.split('/').pop() || "";
  const [data, setData] = React.useState<ReportResult[]>([]);

  const fetchResults = async () => {
    try {
      const response = await reportService.getResults(id);
      setData(response);
    } catch (error) {
      console.error("Error fetching results:", error);
    }
  };

  React.useEffect(() => {
    fetchResults();
  }, []);

  const getCalculatedFlag = (resultStr: string, refStr: string): "High" | "Low" | "" => {
    const num = parseFloat(resultStr);
    if (isNaN(num) || !refStr) return "";

    const cleanRef = refStr.trim();

    if (cleanRef.includes("-")) {
      const [min, max] = cleanRef.split("-").map((v) => parseFloat(v.trim()));
      if (!isNaN(max) && num > max) return "High";
      if (!isNaN(min) && num < min) return "Low";
      return "";
    }

    if (cleanRef.startsWith("<")) {
      const max = parseFloat(cleanRef.replace(/<=?/, "").trim());
      return !isNaN(max) && num > max ? "High" : "";
    }

    if (cleanRef.startsWith(">")) {
      const min = parseFloat(cleanRef.replace(/>=?/, "").trim());
      return !isNaN(min) && num < min ? "Low" : "";
    }

    return "";
  };

  const handleResultBlur = (groupIndex: number, paramId: string, newValue: string) => {
    const trimmed = newValue.trim();

    setData((prevData) =>
      prevData.map((group, gIdx) => {
        if (gIdx !== groupIndex) return group;

        return {
          ...group,
          parameters: group.parameters.map((param) => {
            if (param.id !== paramId) return param;

            return {
              ...param,
              result: trimmed,
              flag: trimmed ? getCalculatedFlag(trimmed, param.referenceValue) : "",
            };
          }),
        };
      })
    );
  };

  return (
    <main className="flex-grow w-full">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="table-header-group">
          <tr className="border-y-[1.5px] border-black bg-gray-100 print:bg-transparent text-black">
            <th className="py-2 pl-2 font-bold w-[45%] uppercase tracking-wide">Investigation</th>
            <th className="py-2 font-bold w-[15%] uppercase tracking-wide">Result</th>
            <th className="py-2 font-bold text-center w-[10%] uppercase tracking-wide">Flag</th>
            <th className="py-2 font-bold w-[12%] uppercase tracking-wide">Unit</th>
            <th className="py-2 pr-2 font-bold uppercase tracking-wide">Reference Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-300 text-black">
          {data.map((group, groupIndex) => (
            <React.Fragment key={groupIndex}>
              {/* Group Header */}
              <tr className="break-inside-avoid">
                <td
                  colSpan={5}
                  className="py-2.5 pl-2 font-extrabold bg-gray-50 print:bg-transparent uppercase mt-2 border-t-[1.5px] border-black underline decoration-gray-400 underline-offset-4"
                >
                  {group.groupName}
                </td>
              </tr>

              {/* Loop through parameters within the group */}
              {group.parameters.map((param) => {
                const resolvedFlag =
                  param.flag ||
                  (param.result ? getCalculatedFlag(param.result, param.referenceValue) : "");

                let displayFlag = "-";
                if (resolvedFlag === "High") displayFlag = "High (↑)";
                if (resolvedFlag === "Low") displayFlag = "Low (↓)";

                const isAbnormal = resolvedFlag === "High" || resolvedFlag === "Low";

                return (
                  <tr
                    key={param.id}
                    className={`break-inside-avoid transition-colors ${
                      isAbnormal
                        ? "font-extrabold bg-gray-100/50 print:bg-transparent"
                        : "font-medium hover:bg-gray-50 print:hover:bg-transparent"
                    }`}
                  >
                    <td className="py-2 pl-2 text-black">{param.name}</td>
                    <td className="py-2 text-[13px] text-black">
                      <input
                        id={param.id}
                        type="text"
                        placeholder="—"
                        defaultValue={param.result || ""}
                        key={`${param.id}-${param.result}`}
                        onBlur={(e) => handleResultBlur(groupIndex, param.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        className="bg-transparent w-20 border-b-2 border-gray-300 focus:border-gray-600 focus:outline-none not-placeholder-shown:border-transparent focus:not-placeholder-shown:border-gray-600 transition-colors print:border-transparent print:placeholder:text-transparent"
                      />
                    </td>
                    <td className="py-2 text-center text-black">{displayFlag}</td>
                    <td className={`py-2 text-[11px] ${isAbnormal ? "text-black" : "text-gray-700"}`}>
                      {param.unit}
                    </td>
                    <td className={`py-2 pr-2 text-[11px] ${isAbnormal ? "text-black" : "text-gray-700"}`}>
                      {param.referenceValue}
                    </td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
        </tbody>
      </table>

      {/* Clinical Notes */}
      <div className="mt-5 text-[11px] text-black space-y-1.5 break-inside-avoid">
        <p>
          <span className="font-bold">Interpretation Note:</span> Results flagged as High (↑) or Low
          (↓) are outside the biological reference interval. Clinical correlation is advised. Please
          consult your referring physician.
        </p>
      </div>
    </main>
  );
}

// import React from "react";
// import { ReportResult, reportService, } from "../api/report.services";
// import Report from "@/app/(dashboard)/reports/[patientId]/page";

// export default function Results() {
//   const [data, setData] = React.useState<ReportResult[]>([]);

//   const fetchResults = async () => {
//     try {
//       const response = await reportService.getResults();
//       setData(response);
//     } catch (error) {
//       console.error("Error fetching results:", error);
//     }
//   };

//   React.useEffect(() => {
//     fetchResults();
//   }, []);
//     return (
//         <main className="flex-grow w-full">
//            <table className="w-full text-left text-xs border-collapse">
//              <thead className="table-header-group">
//                <tr className="border-y-[1.5px] border-black bg-gray-100 print:bg-transparent text-black">
//                  <th className="py-2 pl-2 font-bold w-[45%] uppercase tracking-wide">Investigation</th>
//                  <th className="py-2 font-bold w-[15%] uppercase tracking-wide">Result</th>
//                  <th className="py-2 font-bold text-center w-[10%] uppercase tracking-wide">Flag</th>
//                  <th className="py-2 font-bold w-[12%] uppercase tracking-wide">Unit</th>
//                  <th className="py-2 pr-2 font-bold uppercase tracking-wide">Reference Value</th>
//                </tr>
//              </thead>
//              <tbody className="divide-y divide-gray-300 text-black">
//                {/* Loop through test groups dynamically */}
//                {data.map((group, groupIndex) => (
//                 <React.Fragment key={groupIndex}>
                  
//                   {/* Group Header */}
//                   <tr className="break-inside-avoid">
//                     <td colSpan={5} className="py-2.5 pl-2 font-extrabold bg-gray-50 print:bg-transparent uppercase mt-2 border-t-[1.5px] border-black underline decoration-gray-400 underline-offset-4">
//                       {group.groupName}
//                     </td>
//                   </tr>

//                   {/* Loop through parameters within the group */}
//                   {group.parameters.map((param) => {
//                     const minReferenceValue: number = Number(parseFloat(param.referenceValue.split(" - ")[0]));
//                     const maxReferenceValue: number = Number(parseFloat(param.referenceValue.split(" - ")[1]));
                    
//                     // Formatting the flag string visually for B&W
//                     let displayFlag = "-";
//                     if (param.flag === "High" || param.result && parseFloat(param.result) > maxReferenceValue) displayFlag = "High (↑)";
//                     if (param.flag === "Low" || param.result && parseFloat(param.result) < minReferenceValue) displayFlag = "Low (↓)";

//                     const isAbnormal = param.flag === "High" || param.flag === "Low";

//                     return (
//                       <tr 
//                         key={param.id} 
//                         // If abnormal, font-bold applies to the ENTIRE row
//                         className={`break-inside-avoid transition-colors ${
//                           isAbnormal 
//                             ? "font-extrabold bg-gray-100/50 print:bg-transparent" 
//                             : "font-medium hover:bg-gray-50 print:hover:bg-transparent"
//                         }`}
//                       >
//                         <td className="py-2 pl-2 text-black">{param.name}</td>
//                         <td className="py-2 text-[13px] text-black">{param.result || <input id={param.id} type="text" className="bg-transparent w-20 border-b-2 border-gray-300 focus:border-gray-600 focus:outline-none not-placeholder-shown:border-transparent focus:not-placeholder-shown:border-gray-600 transition-colors" />}</td>
//                         <td className="py-2 text-center text-black">{displayFlag}</td>
//                         <td className={`py-2 text-[11px] ${isAbnormal ? "text-black" : "text-gray-700"}`}>{param.unit}</td>
//                         <td className={`py-2 pr-2 text-[11px] ${isAbnormal ? "text-black" : "text-gray-700"}`}>{param.referenceValue}</td>
//                       </tr>
//                     );
//                   })}
//                 </React.Fragment>
//               ))}
//             </tbody>
//           </table>

//           {/* Clinical Notes */}
//           <div className="mt-5 text-[11px] text-black space-y-1.5 break-inside-avoid">
//             <p><span className="font-bold">Interpretation Note:</span> Results flagged as High (↑) or Low (↓) are outside the biological reference interval. Clinical correlation is advised. Please consult your referring physician.</p>
//           </div>
//         </main>
//     )
// }