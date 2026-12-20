"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { ArrowRight, HeartPulse, ShieldCheck, UserPlus } from "lucide-react";

import { teamService } from "@/features/labs/api/team.service";
import { useAuthStore } from "@/store/useAuthStore";
import { PhoneCountrySelector } from "./PhoneCountrySelector";
import { defaultPhoneCountry, parseNationalPhoneNumber, type PhoneCountryOption } from "@/lib/phone";
import { toast } from "@/lib/toast";

interface AcceptTeamInvitationFormProps {
  labId: string;
  email: string;
}

function getErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && typeof detail[0]?.msg === "string") {
      return detail[0].msg;
    }
  }
  return "Could not accept the invitation. Please try again.";
}

export function AcceptTeamInvitationForm({ labId, email }: AcceptTeamInvitationFormProps) {
  const router = useRouter();
  const { token, user, setActiveLab, updateUser } = useAuthStore();
  const [otp, setOtp] = useState("");
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState<PhoneCountryOption>(defaultPhoneCountry);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!labId || !email) {
      setError("This invitation link is incomplete. Ask the laboratory to send a new invitation.");
      return;
    }

    const cleanMobile = mobile.trim()
      ? parseNationalPhoneNumber(mobile.trim(), country.country)
      : null;
    if (mobile.trim() && !cleanMobile) {
      setError(`Enter a valid ${country.name} mobile number.`);
      return;
    }

    setIsSubmitting(true);
    try {
      await teamService.acceptInvitation(labId, {
        email,
        otp: otp.trim(),
        ...(fullName.trim() ? { full_name: fullName.trim() } : {}),
        ...(cleanMobile ? { mobile: cleanMobile } : {}),
        ...(password ? { password } : {}),
      });
      if (token && user?.email.toLowerCase() === email.toLowerCase()) {
        setActiveLab(labId);
        updateUser({ default_lab_id: labId });
        toast.success("Invitation accepted", "Opening your laboratory LabSpace.");
        router.replace("/intakes");
      } else {
        toast.success("Invitation accepted", "Sign in to open your laboratory LabSpace.");
        router.replace("/login");
      }
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 p-4 sm:p-8">
      <div className="absolute left-1/2 top-0 h-80 w-[min(90vw,800px)] -translate-x-1/2 rounded-full bg-teal-500/10 blur-[100px]" />
      <section className="relative w-full max-w-lg rounded-3xl border border-slate-100 bg-white p-6 shadow-xl shadow-slate-200/50 sm:p-9">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-teal-700 to-cyan-500 text-white shadow-lg shadow-teal-500/20">
            <HeartPulse size={28} />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-700">PulseLIMS</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
            Join your laboratory team
          </h1>
          <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
            Enter the one-time code from your invitation email. Codes expire after 15 minutes.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="invitation-email" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
              Invitation email
            </label>
            <input
              id="invitation-email"
              type="email"
              value={email}
              readOnly
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
            />
          </div>
          <div>
            <label htmlFor="invitation-code" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
              Six-digit verification code
            </label>
            <div className="relative">
              <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                id="invitation-code"
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full rounded-xl border border-slate-200 py-3 pl-11 pr-4 text-center text-lg font-bold tracking-[0.35em] outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="mb-3 flex items-start gap-2 text-xs leading-5 text-slate-500">
              <UserPlus size={15} className="mt-0.5 shrink-0 text-teal-700" />
              <p>
                New to PulseLIMS? Complete the fields below to set up your account. Existing
                members can leave them blank.
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="invitation-name" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Full name <span className="font-medium normal-case text-slate-400">(new accounts)</span>
                </label>
                <input
                  id="invitation-name"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  minLength={2}
                  maxLength={150}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div>
                <label htmlFor="invitation-mobile" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Mobile number <span className="font-medium normal-case text-slate-400">(new accounts)</span>
                </label>
                <div className="flex h-12 rounded-xl border border-slate-200 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20">
                  <PhoneCountrySelector value={country} onChange={setCountry} disabled={isSubmitting} />
                  <input
                    id="invitation-mobile"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={mobile}
                    onChange={(event) => setMobile(event.target.value)}
                    placeholder="9876543210"
                    className="min-w-0 flex-1 rounded-r-xl px-3 text-sm outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Choose your country calling code. India (+91) is selected by default.
                </p>
              </div>
              <div>
                <label htmlFor="invitation-password" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Create password <span className="font-medium normal-case text-slate-400">(new accounts)</span>
                </label>
                <input
                  id="invitation-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={12}
                  maxLength={128}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Use at least 12 characters with uppercase, lowercase, a number, and a symbol.
                </p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || otp.length !== 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? <HeartPulse className="animate-pulse" size={18} aria-hidden="true" /> : "Accept invitation"}
            {!isSubmitting && <ArrowRight size={16} />}
          </button>
        </form>
      </section>
    </main>
  );
}
