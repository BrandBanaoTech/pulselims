"use client";

import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { HeartPulse, Stethoscope } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { toast } from "@/lib/toast";
import { doctorService, type DoctorPayload, type DoctorRecord } from "@/features/labs/api/doctor.service";

const emptyForm: DoctorPayload = {
  name: "",
  email: "",
  phone: "",
  registration_number: "",
  clinic_name: "",
};

export function DoctorsPanel() {
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [form, setForm] = useState<DoctorPayload>(emptyForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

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
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error("Doctor already exists", "A doctor with this email is already in your laboratory directory.");
      } else {
        toast.error("Unable to add doctor", "Check the details and try again.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const setDoctorActive = async (doctor: DoctorRecord) => {
    try {
      await doctorService.update(doctor.id, { is_active: !doctor.is_active });
      await loadDoctors();
    } catch {
      toast.error("Unable to update doctor", "Please try again.");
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
      </header>

      <form onSubmit={createDoctor} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Input label="Doctor name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <Input label="Email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <Input label="Phone" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
        <Input label="Clinic / hospital" value={form.clinic_name} onChange={(event) => setForm({ ...form, clinic_name: event.target.value })} />
        <Input label="Registration number" value={form.registration_number} onChange={(event) => setForm({ ...form, registration_number: event.target.value })} />
        <div className="flex items-end sm:col-span-2">
          <Button type="submit" disabled={isSaving} className="inline-flex items-center gap-2">
            {isSaving && <HeartPulse size={16} className="animate-pulse" aria-hidden="true" />}
            Add doctor
          </Button>
        </div>
      </form>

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
                <button
                  type="button"
                  onClick={() => void setDoctorActive(doctor)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${doctor.is_active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                >
                  {doctor.is_active ? "Active · Deactivate" : "Inactive · Reactivate"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
