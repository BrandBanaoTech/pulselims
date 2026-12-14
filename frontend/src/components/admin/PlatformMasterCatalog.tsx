"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1",
  timeout: 30000,
});

const PAGE_SIZE = 25;
const departments = [
  "Hematology",
  "Clinical Biochemistry",
  "Endocrinology",
  "Immunology & Serology",
  "Clinical Pathology",
  "Microbiology",
  "Histopathology & Cytology",
  "Tumor Markers",
];
const sampleTypes = [
  "Whole Blood (EDTA)",
  "Serum (SST)",
  "Plasma (Fluoride)",
  "Plasma (Citrate)",
  "Urine (Mid-stream)",
  "Urine (24 Hrs)",
  "Stool",
  "Sputum",
  "Semen",
  "Tissue/Swab",
  "Body Fluid",
  "CSF",
];

type CatalogParameter = {
  id?: string;
  name: string;
  unit: string | null;
  reference_value: string | null;
  reference_low: string | null;
  reference_high: string | null;
  value_type: "numeric" | "text";
  is_required: boolean;
  display_order: number;
};

type CatalogTest = {
  id: string;
  loinc_code: string | null;
  official_name: string;
  department: string;
  sample_type: string;
  default_tat: string;
  default_price: string;
  pdf_result_fields: string[];
  parameters: CatalogParameter[];
  clinical_guidelines: string | null;
  created_at: string;
  updated_at: string | null;
  used_by_labs: number;
};

type CatalogForm = Omit<CatalogTest, "id" | "created_at" | "updated_at" | "used_by_labs">;

type CatalogPage = {
  items: CatalogTest[];
  total: number;
  page: number;
  page_size: number;
};

type ImportPreview = {
  row: number;
  name: string;
  loinc_code?: string | null;
  action: "add" | "update" | "invalid";
  errors: string[];
};

type AdminRequest = <T,>(
  url: string,
  method: "get" | "post" | "put" | "delete",
  data?: unknown,
  params?: Record<string, string | number>,
) => Promise<T>;

const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100";
const primaryButtonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50";

function emptyForm(): CatalogForm {
  return {
    loinc_code: "",
    official_name: "",
    department: departments[0],
    sample_type: sampleTypes[0],
    default_tat: "24 Hrs",
    default_price: "0.00",
    pdf_result_fields: [],
    parameters: [],
    clinical_guidelines: "",
  };
}

function errorMessage(reason: unknown, fallback: string) {
  if (!axios.isAxiosError(reason)) return fallback;
  const detail = reason.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail && typeof detail.message === "string") {
    return detail.message;
  }
  return fallback;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formFromTest(test: CatalogTest): CatalogForm {
  return {
    loinc_code: test.loinc_code || "",
    official_name: test.official_name,
    department: test.department,
    sample_type: test.sample_type,
    default_tat: test.default_tat,
    default_price: test.default_price,
    pdf_result_fields: test.pdf_result_fields || [],
    parameters: test.parameters.map((parameter) => ({
      ...parameter,
      reference_low: parameter.reference_low === null ? "" : String(parameter.reference_low),
      reference_high: parameter.reference_high === null ? "" : String(parameter.reference_high),
    })),
    clinical_guidelines: test.clinical_guidelines || "",
  };
}

function formPayload(form: CatalogForm) {
  const parameters = form.parameters.map((parameter, index) => ({
    name: parameter.name.trim(),
    unit: parameter.unit?.trim() || null,
    reference_value: parameter.reference_value?.trim() || null,
    reference_low: parameter.reference_low ? Number(parameter.reference_low) : null,
    reference_high: parameter.reference_high ? Number(parameter.reference_high) : null,
    value_type: parameter.value_type,
    is_required: parameter.is_required,
    display_order: index,
  }));
  return {
    loinc_code: form.loinc_code?.trim() || null,
    official_name: form.official_name.trim(),
    department: form.department,
    sample_type: form.sample_type,
    default_tat: form.default_tat.trim(),
    default_price: Number(form.default_price),
    pdf_result_fields: parameters.map((parameter) => parameter.name),
    parameters,
    clinical_guidelines: form.clinical_guidelines?.trim() || null,
  };
}

export default function PlatformMasterCatalog({
  accessToken,
  onError,
  onNotice,
}: {
  accessToken: string;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [catalog, setCatalog] = useState<CatalogPage | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [sampleType, setSampleType] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<CatalogTest | null>(null);
  const [form, setForm] = useState<CatalogForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<CatalogTest | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importRows, setImportRows] = useState<Record<string, unknown>[] | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview[] | null>(null);
  const [importSummary, setImportSummary] = useState<{ add: number; update: number; invalid: number } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const request = useCallback<AdminRequest>(async <T,>(
    url: string,
    method: "get" | "post" | "put" | "delete",
    data?: unknown,
    params?: Record<string, string | number>,
  ) => {
    const response = await api.request<T>({
      url,
      method,
      data,
      params,
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return response.data;
  }, [accessToken]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, page_size: PAGE_SIZE };
      if (debouncedQuery) params.q = debouncedQuery;
      if (department) params.department = department;
      if (sampleType) params.sample_type = sampleType;
      setCatalog(await request<CatalogPage>("/platform-admin/master-tests", "get", undefined, params));
    } catch (reason) {
      onError(errorMessage(reason, "Unable to load the master test catalog."));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, department, sampleType, request, onError]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCatalog(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  function openCreateForm() {
    setEditingTest(null);
    setForm(emptyForm());
    setEditorOpen(true);
  }

  function openEditForm(test: CatalogTest) {
    setEditingTest(test);
    setForm(formFromTest(test));
    setEditorOpen(true);
  }

  function updateParameter(index: number, patch: Partial<CatalogParameter>) {
    setForm((current) => ({
      ...current,
      parameters: current.parameters.map((parameter, parameterIndex) =>
        parameterIndex === index ? { ...parameter, ...patch } : parameter,
      ),
    }));
  }

  function addParameter() {
    setForm((current) => ({
      ...current,
      parameters: [
        ...current.parameters,
        {
          name: "",
          unit: "",
          reference_value: "",
          reference_low: "",
          reference_high: "",
          value_type: "numeric",
          is_required: true,
          display_order: current.parameters.length,
        },
      ],
    }));
  }

  async function saveTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onError("");
    try {
      await request(
        editingTest ? `/platform-admin/master-tests/${editingTest.id}` : "/platform-admin/master-tests",
        editingTest ? "put" : "post",
        formPayload(form),
      );
      setEditorOpen(false);
      onNotice(editingTest ? "Master catalog test updated." : "Master catalog test created.");
      await loadCatalog();
    } catch (reason) {
      onError(errorMessage(reason, "Unable to save the master catalog test."));
    } finally {
      setSaving(false);
    }
  }

  async function deleteTest() {
    if (!deleteTarget) return;
    setSaving(true);
    onError("");
    try {
      await request(`/platform-admin/master-tests/${deleteTarget.id}`, "delete");
      onNotice(`${deleteTarget.official_name} was removed from the master catalog.`);
      setDeleteTarget(null);
      await loadCatalog();
    } catch (reason) {
      onError(errorMessage(reason, "Unable to delete the master catalog test."));
    } finally {
      setSaving(false);
    }
  }

  async function exportCatalog() {
    setImportBusy(true);
    onError("");
    try {
      const firstPage = await request<CatalogPage>(
        "/platform-admin/master-tests",
        "get",
        undefined,
        { page: 1, page_size: 100 },
      );
      const allTests = [...firstPage.items];
      const pageCount = Math.ceil(firstPage.total / firstPage.page_size);
      for (let exportPage = 2; exportPage <= pageCount; exportPage += 1) {
        const nextPage = await request<CatalogPage>(
          "/platform-admin/master-tests",
          "get",
          undefined,
          { page: exportPage, page_size: 100 },
        );
        allTests.push(...nextPage.items);
      }
      const exportRows = allTests.map((test) => ({
        loinc_code: test.loinc_code,
        official_name: test.official_name,
        department: test.department,
        sample_type: test.sample_type,
        default_tat: test.default_tat,
        default_price: test.default_price,
        pdf_result_fields: test.pdf_result_fields,
        parameters: test.parameters.map((parameter) => ({
          name: parameter.name,
          unit: parameter.unit,
          reference_value: parameter.reference_value,
          reference_low: parameter.reference_low,
          reference_high: parameter.reference_high,
          value_type: parameter.value_type,
          is_required: parameter.is_required,
          display_order: parameter.display_order,
        })),
        clinical_guidelines: test.clinical_guidelines,
      }));
      const file = new Blob([JSON.stringify(exportRows, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `pulselims-master-test-catalog-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (reason) {
      onError(errorMessage(reason, "Unable to export the master test catalog."));
    } finally {
      setImportBusy(false);
    }
  }

  async function previewImport(file: File) {
    setImportError("");
    setImportPreview(null);
    setImportSummary(null);
    if (file.size > 10 * 1024 * 1024) {
      setImportError("Choose a JSON file smaller than 10 MB.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setImportError("This file is not valid JSON.");
      return;
    }
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 1000 || !parsed.every(isObjectRecord)) {
      setImportError("Choose a JSON array containing between 1 and 1,000 test objects.");
      return;
    }

    setImportBusy(true);
    setImportRows(parsed);
    try {
      const result = await request<{
        total: number;
        add: number;
        update: number;
        invalid: number;
        items: ImportPreview[];
      }>("/platform-admin/master-tests/import/preview", "post", { tests: parsed });
      setImportPreview(result.items);
      setImportSummary({ add: result.add, update: result.update, invalid: result.invalid });
    } catch (reason) {
      setImportError(errorMessage(reason, "Unable to validate this catalog file."));
    } finally {
      setImportBusy(false);
    }
  }

  function resetImport() {
    setImportRows(null);
    setImportPreview(null);
    setImportSummary(null);
    setImportError("");
    if (fileInput.current) fileInput.current.value = "";
  }

  function closeImport() {
    if (importBusy) return;
    resetImport();
    setShowImport(false);
  }

  async function commitImport() {
    if (!importRows || !importSummary || importSummary.invalid > 0) return;
    setImportBusy(true);
    setImportError("");
    onError("");
    try {
      const result = await request<{ added: number; updated: number }>(
        "/platform-admin/master-tests/import",
        "post",
        { tests: importRows },
      );
      onNotice(`Catalog import complete: ${result.added} added, ${result.updated} updated.`);
      resetImport();
      setShowImport(false);
      await loadCatalog();
    } catch (reason) {
      setImportError(errorMessage(reason, "Import failed. No catalog rows were changed."));
    } finally {
      setImportBusy(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil((catalog?.total || 0) / PAGE_SIZE));

  return (
    <section aria-label="Master test catalog" className="space-y-5">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h3 className="text-lg font-extrabold text-slate-950">Master test catalog</h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Govern the shared test definitions used by laboratory workspaces. Changes are audited; linked tests cannot be deleted.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportCatalog()} disabled={importBusy} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Download size={15} aria-hidden="true" /> Export JSON
          </button>
          <button type="button" onClick={() => { resetImport(); setShowImport(true); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
            <FileUp size={15} aria-hidden="true" /> Import with preview
          </button>
          <button type="button" onClick={openCreateForm} className={primaryButtonClass}>
            <Plus size={16} aria-hidden="true" /> Add test
          </button>
        </div>
      </header>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 xl:flex-row xl:items-center xl:justify-between">
          <label className="relative block min-w-56 flex-1 xl:max-w-md">
            <span className="sr-only">Search master tests</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input aria-label="Search master tests" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Test name or LOINC code" className={`${inputClass} pl-9`} />
          </label>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Filter master tests by department" value={department} onChange={(event) => { setDepartment(event.target.value); setPage(1); }} className={`${inputClass} min-w-48`}>
              <option value="">All departments</option>
              {departments.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select aria-label="Filter master tests by sample type" value={sampleType} onChange={(event) => { setSampleType(event.target.value); setPage(1); }} className={`${inputClass} min-w-48`}>
              <option value="">All sample types</option>
              {sampleTypes.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Test</th>
                <th className="px-5 py-3">Department / sample</th>
                <th className="px-5 py-3">Default</th>
                <th className="px-5 py-3">Parameters</th>
                <th className="px-5 py-3">Lab usage</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {catalog?.items.map((test) => (
                <tr key={test.id}>
                  <td className="px-5 py-4">
                    <p className="font-bold text-slate-900">{test.official_name}</p>
                    <p className="mt-1 font-mono text-xs text-slate-500">{test.loinc_code || "No LOINC code"}</p>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">
                    <p>{test.department}</p><p className="mt-1 text-slate-500">{test.sample_type}</p>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">
                    <p>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(test.default_price))}</p>
                    <p className="mt-1 text-slate-500">{test.default_tat}</p>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">{test.parameters.length}</td>
                  <td className="px-5 py-4 text-xs text-slate-700">{test.used_by_labs.toLocaleString()} labs</td>
                  <td className="px-5 py-4 text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => openEditForm(test)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold hover:bg-slate-50">
                        <Pencil size={13} aria-hidden="true" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(test)}
                        disabled={test.used_by_labs > 0}
                        title={test.used_by_labs > 0 ? "This test is linked to laboratory catalogs and cannot be deleted." : "Delete this unused master test"}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !catalog?.items.length && (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-bold text-slate-800">No catalog tests found</p>
              <p className="mt-1 text-xs text-slate-500">Adjust your filters or add a new master test.</p>
            </div>
          )}
          {loading && <p role="status" className="px-5 py-4 text-xs text-slate-500">Loading master catalog…</p>}
        </div>
        {catalog && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-xs text-slate-500">{catalog.total.toLocaleString()} tests · Page {page} of {pageCount}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">
                <ChevronLeft size={14} aria-hidden="true" /> Previous
              </button>
              <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">
                Next <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="master-test-editor-title" className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="master-test-editor-title" className="text-xl font-black text-slate-950">{editingTest ? "Edit master test" : "Add master test"}</h2>
                <p className="mt-1 text-sm text-slate-600">These defaults are shared catalog metadata. Lab-specific prices remain unchanged; parameters referenced by lab overrides cannot be removed.</p>
              </div>
              <button type="button" aria-label="Close test editor" onClick={() => setEditorOpen(false)} disabled={saving} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(event) => void saveTest(event)} className="mt-5 space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-700">Official test name
                  <input required minLength={2} maxLength={255} value={form.official_name} onChange={(event) => setForm({ ...form, official_name: event.target.value })} className={`${inputClass} mt-1.5`} />
                </label>
                <label className="text-xs font-bold text-slate-700">LOINC code (optional)
                  <input maxLength={50} value={form.loinc_code || ""} onChange={(event) => setForm({ ...form, loinc_code: event.target.value })} className={`${inputClass} mt-1.5`} />
                </label>
                <label className="text-xs font-bold text-slate-700">Department
                  <select value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} className={`${inputClass} mt-1.5`}>
                    {departments.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-700">Sample type
                  <select value={form.sample_type} onChange={(event) => setForm({ ...form, sample_type: event.target.value })} className={`${inputClass} mt-1.5`}>
                    {sampleTypes.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-700">Default turnaround time
                  <input required maxLength={100} value={form.default_tat} onChange={(event) => setForm({ ...form, default_tat: event.target.value })} className={`${inputClass} mt-1.5`} placeholder="e.g. 24 Hrs" />
                </label>
                <label className="text-xs font-bold text-slate-700">Default price (INR)
                  <input required type="number" min="0" step="0.01" value={form.default_price} onChange={(event) => setForm({ ...form, default_price: event.target.value })} className={`${inputClass} mt-1.5`} />
                </label>
                <label className="text-xs font-bold text-slate-700 md:col-span-2">Clinical guidelines
                  <textarea maxLength={10000} rows={3} value={form.clinical_guidelines || ""} onChange={(event) => setForm({ ...form, clinical_guidelines: event.target.value })} className={`${inputClass} mt-1.5`} />
                </label>
              </div>
              <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Result parameters">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">Report parameters</h3>
                    <p className="mt-1 text-xs text-slate-500">Optional reference ranges and units used to shape report entry.</p>
                  </div>
                  <button type="button" onClick={addParameter} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold hover:bg-slate-50">
                    <Plus size={13} aria-hidden="true" /> Add parameter
                  </button>
                </div>
                {form.parameters.map((parameter, index) => (
                  <fieldset key={`${parameter.id || "new"}-${index}`} className="grid gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-4">
                    <legend className="sr-only">Parameter {index + 1}</legend>
                    <label className="text-[11px] font-semibold text-slate-700 md:col-span-2">Parameter name
                      <input required value={parameter.name} onChange={(event) => updateParameter(index, { name: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-700">Value type
                      <select value={parameter.value_type} onChange={(event) => updateParameter(index, { value_type: event.target.value as CatalogParameter["value_type"] })} className={`${inputClass} mt-1`}>
                        <option value="numeric">Numeric</option><option value="text">Text</option>
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold text-slate-700">Unit
                      <input value={parameter.unit || ""} onChange={(event) => updateParameter(index, { unit: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-700">Reference value
                      <input value={parameter.reference_value || ""} onChange={(event) => updateParameter(index, { reference_value: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-700">Reference low
                      <input type="number" step="0.0001" value={parameter.reference_low || ""} onChange={(event) => updateParameter(index, { reference_low: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-700">Reference high
                      <input type="number" step="0.0001" value={parameter.reference_high || ""} onChange={(event) => updateParameter(index, { reference_high: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                    <div className="flex flex-wrap items-end justify-between gap-3 md:col-span-4">
                      <label className="inline-flex items-center gap-2 pb-2 text-xs font-semibold text-slate-700">
                        <input type="checkbox" checked={parameter.is_required} onChange={(event) => updateParameter(index, { is_required: event.target.checked })} />
                        Required in report
                      </label>
                      <button type="button" onClick={() => setForm((current) => ({ ...current, parameters: current.parameters.filter((_, parameterIndex) => parameterIndex !== index) }))} className="rounded-lg px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-50">
                        Remove parameter
                      </button>
                    </div>
                  </fieldset>
                ))}
                {!form.parameters.length && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">No parameters defined for this test.</p>}
              </section>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setEditorOpen(false)} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? "Saving…" : editingTest ? "Save changes" : "Create test"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="catalog-delete-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="catalog-delete-title" className="text-lg font-black text-slate-950">Delete unused master test?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600"><strong>{deleteTarget.official_name}</strong> will be removed from the shared catalog. Tests linked to laboratory catalogs cannot be deleted.</p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button>
              <button type="button" onClick={() => void deleteTest()} disabled={saving} className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-50">{saving ? "Deleting…" : "Delete test"}</button>
            </div>
          </section>
        </div>
      )}

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="catalog-import-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="catalog-import-title" className="text-xl font-black text-slate-950">Import catalog JSON</h2>
                <p className="mt-1 text-sm text-slate-600">Review every row before applying changes. Matching LOINC codes update existing tests; rows without a match are added.</p>
              </div>
              <button type="button" aria-label="Close import dialog" onClick={closeImport} disabled={importBusy} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} aria-hidden="true" /></button>
            </div>
            <div className="mt-5">
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                aria-label="Choose catalog JSON file"
                disabled={importBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void previewImport(file);
                }}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-4 file:py-2 file:text-xs file:font-bold file:text-teal-900 hover:file:bg-teal-100"
              />
              {importError && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{importError}</p>}
              {importBusy && <p role="status" className="mt-3 text-sm text-slate-500">Validating catalog file…</p>}
              {importSummary && (
                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-emerald-50 p-3 text-center"><p className="text-xl font-black text-emerald-900">{importSummary.add}</p><p className="text-xs text-emerald-800">Add</p></div>
                  <div className="rounded-xl bg-blue-50 p-3 text-center"><p className="text-xl font-black text-blue-900">{importSummary.update}</p><p className="text-xs text-blue-800">Update</p></div>
                  <div className="rounded-xl bg-rose-50 p-3 text-center"><p className="text-xl font-black text-rose-900">{importSummary.invalid}</p><p className="text-xs text-rose-800">Invalid</p></div>
                </div>
              )}
              {importPreview && (
                <div className="mt-4 max-h-72 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Test</th><th className="px-3 py-2">LOINC</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Validation</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreview.map((item) => (
                        <tr key={`${item.row}-${item.name}`}>
                          <td className="px-3 py-2">{item.row}</td>
                          <td className="px-3 py-2 font-semibold">{item.name}</td>
                          <td className="px-3 py-2 font-mono text-slate-600">{item.loinc_code || "None"}</td>
                          <td className={`px-3 py-2 font-bold capitalize ${item.action === "invalid" ? "text-rose-700" : item.action === "update" ? "text-blue-700" : "text-emerald-700"}`}>{item.action}</td>
                          <td className="px-3 py-2 text-slate-600">{item.errors.join("; ") || "Valid"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={closeImport} disabled={importBusy} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button>
              <button type="button" onClick={() => void commitImport()} disabled={importBusy || !importRows || !importSummary || importSummary.invalid > 0} className={primaryButtonClass}>
                {importBusy ? "Working…" : "Apply import"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
