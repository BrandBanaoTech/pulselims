"use client";

import { useState } from "react";
import { CheckCircle2, HeartPulse, Plus, Printer, Save, Trash2 } from "lucide-react";
import { labService, LabResponse } from "@/features/labs/api/lab.service";
import {
  DEFAULT_REPORT_TEMPLATE_SETTINGS,
  BuiltInReportTemplateId,
  normalizeReportTemplateSettings,
  REPORT_TEMPLATE_PRESETS,
  ReportTemplatePreset,
  ReportTemplateSettings,
  resolveReportTemplate,
} from "../reportTemplates";

interface ReportTemplatesProps {
  labData: LabResponse;
  canManage: boolean;
}

interface TemplateCardProps {
  template: ReportTemplatePreset;
  labName: string;
  selected: boolean;
  canManage: boolean;
  onSelect: () => void;
  onDelete?: () => void;
}

function TemplateCard({ template, labName, selected, canManage, onSelect, onDelete }: TemplateCardProps) {
  return (
    <article className={`rounded-xl border bg-white p-3 transition-shadow ${selected ? "border-teal-600 ring-2 ring-teal-600/15 shadow-md" : "border-slate-200 hover:shadow-sm"}`}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        disabled={!canManage}
        className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      >
        <div
          className="mx-auto flex aspect-[1/1.414] w-full max-w-[190px] flex-col border border-slate-200 bg-white p-3 text-[7px] text-slate-600 shadow-sm"
          style={{ fontFamily: template.font_family }}
        >
          <div
            className={`border-b-2 pb-2 ${template.header_layout === "centered" ? "text-center" : template.header_layout === "split" ? "flex items-start justify-between gap-2" : ""}`}
            style={{ borderColor: template.primary_color }}
          >
            <div className={template.header_layout === "centered" ? "w-full" : ""}>
              <p className="truncate text-[9px] font-bold uppercase" style={{ color: template.primary_color }}>
                {labName || "Your laboratory"}
              </p>
              <p className="mt-1 h-1 w-3/4 rounded bg-slate-100" />
            </div>
            {template.header_layout === "split" && (
              <span className="h-5 w-8 shrink-0 rounded-sm border border-slate-100 bg-slate-50" aria-hidden="true" />
            )}
          </div>
          <div className="mt-3 space-y-1">
            <p className="mb-2 h-2 w-2/5 rounded bg-slate-100" />
            <div className="grid grid-cols-3 border-b border-slate-300 pb-1 font-semibold">
              <span>Test</span><span>Result</span><span>Unit / range</span>
            </div>
            {["w-full", "4/5", "5/6"].map((width, index) => (
              <div key={index} className="grid grid-cols-3 items-center gap-1 border-b border-slate-100 py-1">
                <span className="h-1 rounded bg-slate-100" />
                <span className="h-1 rounded" style={{ width: `${width === "w-full" ? 100 : width === "4/5" ? 80 : 65}%`, backgroundColor: template.accent_color, opacity: 0.45 }} />
                <span className="h-1 rounded bg-slate-100" />
              </div>
            ))}
          </div>
          <div className="mt-auto border-t border-slate-200 pt-2">
            <div className="ml-auto h-1 w-1/3 rounded bg-slate-100" />
            <p className="mt-1 text-center text-[5px] text-slate-400">Authorized signatory</p>
          </div>
        </div>
        <div className="mt-3 flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-900">{template.name}</p>
            <p className="mt-1 min-h-8 text-xs leading-relaxed text-slate-500">{template.description}</p>
          </div>
          {selected && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-teal-600" aria-label="Selected" />}
        </div>
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
        >
          <Trash2 size={13} /> Remove custom template
        </button>
      )}
    </article>
  );
}

export function ReportTemplates({ labData, canManage }: ReportTemplatesProps) {
  const [settings, setSettings] = useState<ReportTemplateSettings>(() =>
    normalizeReportTemplateSettings(labData.report_template_settings)
  );
  const [savedSettings, setSavedSettings] = useState<ReportTemplateSettings>(() =>
    normalizeReportTemplateSettings(labData.report_template_settings)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showCreator, setShowCreator] = useState(false);
  const [customName, setCustomName] = useState("");
  const [baseTemplateId, setBaseTemplateId] = useState<BuiltInReportTemplateId>(REPORT_TEMPLATE_PRESETS[0].id);
  const [primaryColor, setPrimaryColor] = useState("#0f766e");
  const [accentColor, setAccentColor] = useState("#2563eb");
  const [creatorError, setCreatorError] = useState<string | null>(null);

  const hasChanges = JSON.stringify(settings) !== JSON.stringify(savedSettings);
  const selectedTemplate = resolveReportTemplate(settings);

  const updateSettings = (update: Partial<ReportTemplateSettings>) => {
    setSettings((current) => ({ ...current, ...update }));
    setSaveError(null);
    setSaveSuccess(false);
  };

  const saveSettings = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      const updatedLab = await labService.updateLab(labData.id, {
        report_template_settings: settings,
      });
      const saved = normalizeReportTemplateSettings(updatedLab.report_template_settings);
      setSettings(saved);
      setSavedSettings(saved);
      setSaveSuccess(true);
    } catch (error) {
      console.error("Failed to save report template settings.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save report settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const addCustomTemplate = () => {
    const name = customName.trim();
    if (!name) {
      setCreatorError("Enter a name for this template.");
      return;
    }
    if (settings.custom_templates.length >= 25) {
      setCreatorError("You can save up to 25 custom templates.");
      return;
    }
    if (
      settings.custom_templates.some((template) => template.name.toLowerCase() === name.toLowerCase())
    ) {
      setCreatorError("A custom template with that name already exists.");
      return;
    }

    const customTemplate = {
      id: `custom-${crypto.randomUUID()}`,
      name,
      base_template_id: baseTemplateId,
      primary_color: primaryColor,
      accent_color: accentColor,
    };
    setSettings((current) => ({
      ...current,
      selected_template_id: customTemplate.id,
      custom_templates: [...current.custom_templates, customTemplate],
    }));
    setCustomName("");
    setShowCreator(false);
    setCreatorError(null);
    setSaveError(null);
    setSaveSuccess(false);
  };

  const removeCustomTemplate = (templateId: string) => {
    setSettings((current) => ({
      ...current,
      selected_template_id:
        current.selected_template_id === templateId
          ? DEFAULT_REPORT_TEMPLATE_SETTINGS.selected_template_id
          : current.selected_template_id,
      custom_templates: current.custom_templates.filter((template) => template.id !== templateId),
    }));
    setSaveError(null);
    setSaveSuccess(false);
  };

  const customTemplates = settings.custom_templates.map((template) =>
    resolveReportTemplate({
      ...settings,
      selected_template_id: template.id,
    })
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Report templates</h2>
          <p className="mt-1 text-sm text-slate-500">
            Choose a clinical report layout, create a branded variation, and configure print stationery.
          </p>
        </div>
        {canManage && <button
          type="button"
          onClick={() => {
            setShowCreator((visible) => !visible);
            setCreatorError(null);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus size={16} /> Add a template
        </button>}
      </header>

      {canManage && showCreator && (
        <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-4">
          <h3 className="text-sm font-bold text-slate-900">Create a custom template</h3>
          <p className="mt-1 text-xs text-slate-500">
            Start from a built-in layout, then customize its name and colors. Report data and structure stay consistent.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-semibold text-slate-700">
              Template name
              <input
                value={customName}
                onChange={(event) => setCustomName(event.target.value)}
                maxLength={80}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal"
                placeholder="e.g. North Branch Clinical"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Start from
              <select
                value={baseTemplateId}
                onChange={(event) => {
                  const preset = REPORT_TEMPLATE_PRESETS.find((template) => template.id === event.target.value);
                  if (preset) setBaseTemplateId(preset.id);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal"
              >
                {REPORT_TEMPLATE_PRESETS.map((template) => (
                  <option key={template.id} value={template.id}>{template.name}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-3 text-xs font-semibold text-slate-700">
              Primary color
              <input
                type="color"
                value={primaryColor}
                onChange={(event) => setPrimaryColor(event.target.value)}
                className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1"
              />
            </label>
            <label className="flex items-center gap-3 text-xs font-semibold text-slate-700">
              Accent color
              <input
                type="color"
                value={accentColor}
                onChange={(event) => setAccentColor(event.target.value)}
                className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1"
              />
            </label>
          </div>
          {creatorError && <p role="alert" className="mt-3 text-xs font-medium text-rose-700">{creatorError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreator(false)} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white">
              Cancel
            </button>
            <button type="button" onClick={addCustomTemplate} className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800">
              Add template
            </button>
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Choose a report layout</h3>
            <p className="mt-1 text-xs text-slate-500">The selected layout is used for lab reports and PDFs.</p>
          </div>
          <span className="text-xs font-medium text-slate-500">{settings.custom_templates.length} custom</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {REPORT_TEMPLATE_PRESETS.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              labName={labData.name}
              selected={settings.selected_template_id === template.id}
              canManage={canManage}
              onSelect={() => updateSettings({ selected_template_id: template.id })}
            />
          ))}
          {customTemplates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              labName={labData.name}
              selected={settings.selected_template_id === template.id}
              canManage={canManage}
              onSelect={() => updateSettings({ selected_template_id: template.id })}
              onDelete={canManage ? () => removeCustomTemplate(template.id) : undefined}
            />
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-3">
          <Printer size={18} className="mt-0.5 text-teal-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Printed stationery</h3>
            <p className="mt-1 text-xs text-slate-500">
              These options affect printing and PDF output only. The on-screen report preview keeps its full branding.
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
            <input
              type="checkbox"
              checked={settings.print_header}
              onChange={(event) => updateSettings({ print_header: event.target.checked })}
              disabled={!canManage}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-800">Print lab header</span>
              <span className="mt-0.5 block text-xs text-slate-500">Turn off when the paper already has your logo and lab details.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
            <input
              type="checkbox"
              checked={settings.print_footer}
              onChange={(event) => updateSettings({ print_footer: event.target.checked })}
              disabled={!canManage}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-800">Print approval footer</span>
              <span className="mt-0.5 block text-xs text-slate-500">Turn off when signatures and legal text are already printed on the paper.</span>
            </span>
          </label>
        </div>
      </section>

      <footer className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite">
          {saveError && <p role="alert" className="text-sm font-medium text-rose-700">{saveError}</p>}
          {saveSuccess && <p className="text-sm font-medium text-emerald-700">Report settings saved.</p>}
          {!saveError && !saveSuccess && <p className="text-xs text-slate-500">Selected: {selectedTemplate.name}</p>}
        </div>
        {canManage && <button
          type="button"
          onClick={saveSettings}
          disabled={isSaving || !hasChanges}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? <HeartPulse size={16} className="animate-pulse" aria-hidden="true" /> : <Save size={16} />}
          Save report settings
        </button>}
      </footer>
    </div>
  );
}
