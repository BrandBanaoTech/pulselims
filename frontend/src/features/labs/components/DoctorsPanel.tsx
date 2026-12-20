"use client";

import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { HeartPulse, Stethoscope, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { toast } from "@/lib/toast";
import { doctorService, type DoctorPayload, type DoctorRecord } from "@/features/labs/api/doctor.service";

const MAX_DOCTORS_PER_LAB = 500;

const emptyForm: DoctorPayload = {
  name: "",
  email: "",
  phone: "",
  registration_number: "",
  clinic_name: "",
};

interface DoctorsPanelProps {
  canManage: boolean;
}

export function DoctorsPanel({ canManage }: DoctorsPanelProps) {
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [form, setForm] = useState<DoctorPayload>(emptyForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [busyDoctorId, setBusyDoctorId] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    try {
      setDoctors(await doctorService.list(true));
    } catch {
      toast.error("Unable to load referring doctors", "Please check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const fetchDirectory = async () => {
      try {
        const records = await doctorService.list(true);
        if (active) setDoctors(records);
      } catch {
        if (active) toast.error("Unable to load referring doctors", "Please check your connection and try again.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void fetchDirectory();
    return () => {
      active = false;
    };
  }, []);

  const createDoctor = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await doctorService.create(form);
      setForm(emptyForm);
      toast.success("Doctor added", "The referring doctor is now available for new intakes.");
      await loadDoctors();
    } catch (error) {
      const detail = isAxiosError(error)
        ? error.response?.data?.detail
        : null;
      if (typeof detail === "string" && detail.includes("reached its limit")) {
        toast.error("Doctor directory is full", detail);
      } else if (isAxiosError(error) && error.response?.status === 409) {
        toast.error("Doctor already exists", "A doctor with this email is already in your laboratory directory.");
      } else {
        toast.error("Unable to add doctor", "Check the details and try again.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const setDoctorActive = async (doctor: DoctorRecord) => {
    setBusyDoctorId(doctor.id);
    try {
      await doctorService.update(doctor.id, { is_active: !doctor.is_active });
      await loadDoctors();
    } catch {
      toast.error("Unable to update doctor", "Please try again.");
    } finally {
      setBusyDoctorId(null);
    }
  };

  const removeDoctor = async (doctor: DoctorRecord) => {
    if (doctor.is_active) return;
    if (!window.confirm(`Permanently remove ${doctor.name} from this directory? Existing intake history will be retained.`)) {
      return;
    }
    setBusyDoctorId(doctor.id);
    try {
      await doctorService.remove(doctor.id);
      toast.success("Doctor removed", "The directory seat is now available.");
      await loadDoctors();
    } catch {
      toast.error("Unable to remove doctor", "Please try again.");
    } finally {
      setBusyDoctorId(null);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header>
        <div className="flex items-center gap-2 text-slate-900">
          <Stethoscope size={20} className="text-teal-700" />
          <h2 className="text-lg font-bold">Referring Doctors</h2>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Keep a lab-specific directory. Doctor email is used for protected report review links.
        </p>
        <p className="mt-1 text-xs font-medium text-slate-500" aria-live="polite">
          {doctors.length} of {MAX_DOCTORS_PER_LAB} directory records used. Deactivate and remove old records to free a seat.
        </p>
      </header>

      {canManage ? (
        <form onSubmit={createDoctor} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
          <Input label="Doctor name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <Input label="Email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <Input label="Phone" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          <Input label="Clinic / hospital" value={form.clinic_name} onChange={(event) => setForm({ ...form, clinic_name: event.target.value })} />
          <Input label="Registration number" value={form.registration_number} onChange={(event) => setForm({ ...form, registration_number: event.target.value })} />
          <div className="flex items-end sm:col-span-2">
            <Button
              type="submit"
              disabled={isLoading || isSaving || doctors.length >= MAX_DOCTORS_PER_LAB}
              className="inline-flex items-center gap-2"
            >
              {isSaving && <HeartPulse size={16} className="animate-pulse" aria-hidden="true" />}
              {doctors.length >= MAX_DOCTORS_PER_LAB ? "Directory full" : "Add doctor"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          You have read-only access to this directory. Contact a lab administrator to add or change doctors.
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {isLoading ? (
          <div className="p-6 text-sm text-slate-500">Loading doctor directory…</div>
        ) : doctors.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No referring doctors have been added.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {doctors.map((doctor) => (
              <li key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-semibold text-slate-900">{doctor.name}</p>
                  <p className="text-sm text-slate-600">{doctor.email}{doctor.clinic_name ? ` · ${doctor.clinic_name}` : ""}</p>
                  {doctor.registration_number && <p className="text-xs text-slate-500">Registration: {doctor.registration_number}</p>}
                </div>
                {canManage && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void setDoctorActive(doctor)}
                      disabled={busyDoctorId === doctor.id}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${doctor.is_active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                    >
                      {doctor.is_active ? "Active · Deactivate" : "Inactive · Reactivate"}
                    </button>
                    {!doctor.is_active && (
                      <button
                        type="button"
                        onClick={() => void removeDoctor(doctor)}
                        disabled={busyDoctorId === doctor.id}
                        aria-label={`Permanently remove ${doctor.name}`}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
