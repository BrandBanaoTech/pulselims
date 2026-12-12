import { Metadata } from "next";
import { HeartPulse } from "lucide-react";
import { PasswordResetForm } from "@/features/auth/components/PasswordResetForm";

export const metadata: Metadata = {
  title: "Reset Password | PulseLIMS",
  description: "Securely reset your PulseLIMS account password.",
};

export default function ForgotPasswordPage() {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="pointer-events-none absolute left-1/2 top-0 h-[400px] w-[800px] -translate-x-1/2 rounded-full bg-teal-500/10 blur-[100px]" />

      <div className="relative z-10 flex w-full max-w-md animate-in flex-col items-center duration-700 ease-out fade-in zoom-in-95">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative mb-5">
            <div className="absolute inset-0 rounded-2xl bg-teal-400 opacity-30 blur-xl" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-teal-400/50 bg-gradient-to-tr from-teal-600 to-cyan-500 shadow-xl shadow-teal-500/30">
              <HeartPulse className="text-white" size={32} strokeWidth={2.5} />
            </div>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">PulseLIMS</h1>
          <p className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-500">
            Account recovery
          </p>
        </div>

        <PasswordResetForm />
      </div>
    </div>
  );
}
