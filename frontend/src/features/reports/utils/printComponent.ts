// features/reports/utils/printComponent.ts

export const printComponent = async (
  targetElement: HTMLElement | null,
  options: {
    pageTitle?: string;
    pageSize?: string;
    margin?: string;
    includeHeader?: boolean;
    includeFooter?: boolean;
    topReservedMm?: number;
    bottomReservedMm?: number;
  } = {}
) => {
  if (!targetElement) {
    throw new Error("Report content is not available for printing.");
  }

  const iframe = document.createElement("iframe");
  
  // FIX: Give iframe explicit width off-screen so responsive CSS compiles cleanly
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "-9999px";
  iframe.style.width = "1024px"; // Prevents layout collapsing to mobile view
  iframe.style.height = "1448px";
  iframe.style.border = "0";

  document.body.appendChild(iframe);

  try {
    const printWindow = iframe.contentWindow;
    const iframeDoc = printWindow?.document;
    if (!printWindow || !iframeDoc) {
      throw new Error("Unable to prepare a print document.");
    }

    iframeDoc.title = options.pageTitle || "Lab Report";

    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'));
    styles.forEach((style) => iframeDoc.head.appendChild(style.cloneNode(true)));

    const printCss = iframeDoc.createElement("style");
    printCss.textContent = `
      @page {
        size: ${options.pageSize || 'A4'};
        margin: ${options.margin || '8mm'};
      }
      *, *::before, *::after {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      @media print {
        [data-print-header="false"] .report-header {
          display: none !important;
        }
        [data-print-footer="false"] .report-footer {
          display: none !important;
        }
      }
    `;
    iframeDoc.head.appendChild(printCss);

    const clone = targetElement.cloneNode(true) as HTMLElement;
    if (options.includeHeader !== undefined) {
      clone.dataset.printHeader = String(options.includeHeader);
    }
    if (options.includeFooter !== undefined) {
      clone.dataset.printFooter = String(options.includeFooter);
    }
    if (options.topReservedMm !== undefined) {
      clone.style.paddingTop = `${options.topReservedMm}mm`;
    }
    if (options.bottomReservedMm !== undefined) {
      clone.style.paddingBottom = `${options.bottomReservedMm}mm`;
    }
    const sourceInputs = targetElement.querySelectorAll("input");
    const clonedInputs = clone.querySelectorAll("input");
    sourceInputs.forEach((input, index) => {
      const clonedInput = clonedInputs[index];
      if (clonedInput) {
        clonedInput.value = input.value;
        clonedInput.checked = input.checked;
      }
    });
    iframeDoc.body.appendChild(clone);

    if (iframeDoc.fonts) {
      await iframeDoc.fonts.ready;
    }

    printWindow.focus();
    printWindow.print();
  } finally {
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 1000);
  }
};