"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export type LegalDocumentId = "terms" | "privacy" | "health-data";

const documents: Record<
  LegalDocumentId,
  { title: string; introduction: string; sections: { heading: string; body: string }[] }
> = {
  terms: {
    title: "Terms of Service",
    introduction:
      "These draft terms describe the use of PulseLIMS by laboratory workspaces and their authorized users. Replace the legal-entity, contact, governing-law, and commercial details with approved information before production.",
    sections: [
      {
        heading: "1. Accounts and authority",
        body: "Workspace owners must provide accurate account information, keep credentials confidential, and promptly remove access for people who are no longer authorized. You must have authority to accept these terms for the organization that creates a workspace.",
      },
      {
        heading: "2. Acceptable use",
        body: "Use the service only for lawful laboratory operations and in accordance with applicable agreements and laws. Do not misuse the service, attempt unauthorized access, interfere with its operation, or upload information you are not authorized to provide.",
      },
      {
        heading: "3. Laboratory and patient responsibilities",
        body: "The laboratory is responsible for patient notices and permissions, the accuracy and review of information entered, the suitability of configured tests and reference intervals, and all clinical decisions and communications. PulseLIMS is an information-management tool and does not provide medical advice, diagnose conditions, or replace qualified laboratory review.",
      },
      {
        heading: "4. Customer data",
        body: "The laboratory retains responsibility for its data and must maintain appropriate independent records and backups. Data use, retention, export, and deletion are subject to the applicable service and data-processing agreements.",
      },
      {
        heading: "5. Service changes and availability",
        body: "Features, integrations, and availability may change. Any service levels, support commitments, fees, renewal terms, and termination rights must be specified in the applicable order form or signed agreement.",
      },
      {
        heading: "6. Suspension and termination",
        body: "Access may be restricted where reasonably necessary to protect the service, users, or data, or to address unlawful use or a material breach. The applicable agreement should define notice, cure periods, data export, and deletion after termination.",
      },
      {
        heading: "7. Warranties and liability",
        body: "The final agreement must describe warranties, liability limits, and remedies in a manner permitted by the governing law. Nothing in these draft terms excludes rights or remedies that cannot legally be excluded.",
      },
      {
        heading: "8. Changes to these terms",
        body: "Material changes should be communicated to workspace owners. Continued use after an effective change is governed by the final notice and amendment terms approved for the service.",
      },
    ],
  },
  privacy: {
    title: "Privacy Notice",
    introduction:
      "This draft notice explains the data categories and purposes that a production PulseLIMS privacy notice should address. The final notice must identify the operating entity, contact channel, applicable regions, and actual service providers.",
    sections: [
      {
        heading: "Information processed",
        body: "Depending on the workspace, the service may process account and contact details, laboratory configuration, patient demographics, orders, test results, reports, audit events, and technical information needed to operate and secure the service.",
      },
      {
        heading: "Purpose and roles",
        body: "Information is used to provide and support the service, protect accounts and systems, troubleshoot issues, and meet legal obligations. Depending on the applicable law and contract, a laboratory may determine why patient information is used while the service operator processes it on the laboratory's instructions.",
      },
      {
        heading: "Sharing",
        body: "Information may be processed by service providers needed to host, secure, or deliver the service, and may be disclosed where required by law or to protect people and systems. The final notice should list or explain how to obtain the current subprocessor information.",
      },
      {
        heading: "Security and retention",
        body: "The operator should describe the safeguards actually implemented and retain information only as set out in the applicable agreement and retention schedule. No security measure eliminates all risk.",
      },
      {
        heading: "Individual requests",
        body: "Patients should generally contact the laboratory that manages their records. Workspace administrators can direct privacy or data-subject requests to the service operator using the support contact published in the final notice.",
      },
      {
        heading: "Regional rights and transfers",
        body: "Rights, lawful bases, cross-border transfer requirements, and retention duties vary by jurisdiction. The final notice and data-processing agreement must address the regions in which the service is offered.",
      },
    ],
  },
  "health-data": {
    title: "Health Data and Processing",
    introduction:
      "This is an operational summary, not a Business Associate Agreement (BAA), Data Processing Agreement (DPA), or certification. A separate written agreement must be executed where required.",
    sections: [
      {
        heading: "Laboratory obligations",
        body: "The laboratory is responsible for determining its lawful basis to collect and use patient information, providing required notices, limiting access to authorized users, and configuring the service appropriately for its workflow.",
      },
      {
        heading: "Processor terms",
        body: "A formal DPA should define processing instructions, confidentiality, security measures, assistance with individual requests, incident notification, subprocessors, international transfers, and return or deletion of data.",
      },
      {
        heading: "BAA terms",
        body: "Where HIPAA applies and a Business Associate Agreement is legally required, the parties must execute a separate BAA that defines permitted uses, safeguards, reporting, subcontractors, and return or destruction obligations.",
      },
      {
        heading: "No compliance guarantee",
        body: "Using this software or accepting this summary does not by itself make a laboratory or service operator compliant with HIPAA, India's data-protection requirements, or any other law. Each organization must assess and meet its own legal and regulatory obligations.",
      },
    ],
  },
};

interface LegalPoliciesModalProps {
  open: boolean;
  initialDocument: LegalDocumentId;
  onClose: () => void;
}

export function LegalPoliciesModal({
  open,
  initialDocument,
  onClose,
}: LegalPoliciesModalProps) {
  const [activeDocument, setActiveDocument] = useState(initialDocument);
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose, open]);

  if (!open) return null;
  const content = documents[activeDocument];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-dialog-title"
        aria-describedby="legal-dialog-description"
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl outline-none"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-7">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700">
              PulseLIMS policies
            </p>
            <h2 id="legal-dialog-title" className="mt-1 text-xl font-extrabold text-slate-900">
              {content.title}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close policies"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <X size={20} />
          </button>
        </header>

        <nav aria-label="Policy documents" className="flex gap-2 overflow-x-auto border-b border-slate-100 px-5 py-3 sm:px-7">
          {(
            [
              ["terms", "Terms of Service"],
              ["privacy", "Privacy Notice"],
              ["health-data", "Health Data"],
            ] as const
          ).map(([id, title]) => (
            <button
              key={id}
              type="button"
              aria-current={activeDocument === id ? "page" : undefined}
              onClick={() => setActiveDocument(id)}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                activeDocument === id
                  ? "bg-teal-50 text-teal-800"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`}
            >
              {title}
            </button>
          ))}
        </nav>

        <div className="overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          <p
            id="legal-dialog-description"
            className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900"
          >
            Draft for review: confirm the legal entity, contact details, jurisdiction, and final contract terms with qualified counsel before production. This summary is not legal advice.
          </p>
          <p className="mb-6 text-sm leading-relaxed text-slate-600">{content.introduction}</p>
          <div className="space-y-5">
            {content.sections.map((section) => (
              <section key={section.heading}>
                <h3 className="text-sm font-bold text-slate-900">{section.heading}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{section.body}</p>
              </section>
            ))}
          </div>
        </div>

        <footer className="flex justify-end border-t border-slate-100 px-5 py-4 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
          >
            Close
          </button>
        </footer>
      </section>
    </div>
  );
}
