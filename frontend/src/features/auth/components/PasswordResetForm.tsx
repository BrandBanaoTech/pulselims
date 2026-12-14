"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { isAxiosError } from "axios";
import { AlertTriangle, ArrowLeft, Eye, EyeOff, HeartPulse, Mail, ShieldCheck } from "lucide-react";
import { authService } from "../api/auth.service";
import { toast } from "@/lib/toast";

const parseApiError = (error: unknown, fallback: string) => {
  if (!isAxiosError(error)) return fallback;
  const data = error.response?.data as { detail?: unknown } | undefined;
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (
    Array.isArray(detail) &&
    detail.length > 0 &&
    typeof detail[0] === "object" &&
    detail[0] !== null &&
    "msg" in detail[0] &&
    typeof detail[0].msg === "string"
  ) {
    return detail[0].msg;
  }
  return fallback;
};

export function PasswordResetForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const requestReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setIsLoading(true);
    try {
      const response = await authService.requestPasswordReset(email.trim());
      setVerificationToken(response.verification_token);
      setMessage(`${response.message} The code expires in ${response.expires_in_minutes} minutes.`);
      setIsCodeSent(true);
    } catch (requestError: unknown) {
      setError(parseApiError(requestError, "Could not request a reset code. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const confirmReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (
      newPassword.length < 12 ||
      newPassword.length > 128 ||
      !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) ||
      !/\d/.test(newPassword) ||
      !/[\W_]/.test(newPassword)
    ) {
      setError("Use 12 to 128 characters with uppercase, lowercase, a number, and a symbol.");
      return;
    }

    setIsLoading(true);
    try {
      await authService.confirmPasswordReset({
        email: email.trim(),
        otp,
        verification_token: verificationToken,
        new_password: newPassword,
      });
      toast.success("Password reset. You can now sign in.");
      router.push("/login");
    } catch (requestError: unknown) {
      setError(parseApiError(requestError, "Could not reset the password. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = isCodeSent ? confirmReset : requestReset;

  return (
    <div className="w-full rounded-3xl border border-slate-100 bg-white p-8 shadow-xl shadow-slate-200/50">
      <div className="mb-6 text-center">
        <h2 className="text-xl font-extrabold text-slate-900">
          {isCodeSent ? "Set a new password" : "Forgot your password?"}
        </h2>
        <p className="mt-1 text-sm font-medium text-slate-500">
          {isCodeSent
            ? "Enter the email code and choose a strong new password."
            : "Enter your account email and we'll send a reset code if it matches an active account."}
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-red-100 bg-red-50 p-4">
          <AlertTriangle className="mt-0.5 shrink-0 text-red-600" size={18} />
          <p className="text-sm font-bold leading-tight text-red-700">{error}</p>
        </div>
      )}
      {message && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50 p-4">
          <ShieldCheck className="mt-0.5 shrink-0 text-teal-600" size={18} />
          <p className="text-sm font-medium leading-tight text-teal-800">{message}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="reset-email" className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
            Account email
          </label>
          <div className="relative">
            <Mail className="absolute inset-y-0 left-4 my-auto h-5 w-5 text-slate-400" />
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              required
              maxLength={320}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              readOnly={isCodeSent}
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 read-only:bg-slate-50"
              placeholder="you@yourlab.com"
            />
          </div>
        </div>

        {isCodeSent && (
          <>
            <div>
              <label htmlFor="reset-otp" className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                Email reset code
              </label>
              <input
                id="reset-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
                pattern="\d{6}"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center font-mono text-xl tracking-[0.5em] outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                placeholder="••••••"
              />
            </div>
            <div className="space-y-3">
              <label htmlFor="reset-password" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                New password
              </label>
              <div className="relative">
                <input
                  id="reset-password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-4 pr-12 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                  placeholder="12+ characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((show) => !show)}
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 hover:text-slate-600"
                  aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                >
                  {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <label htmlFor="confirm-reset-password" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Confirm new password
              </label>
              <input
                id="confirm-reset-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                placeholder="Re-enter new password"
              />
              <p className="text-xs text-slate-500">
                Use at least 12 characters with uppercase, lowercase, a number, and a symbol.
              </p>
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-teal-500/30 transition-all hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:opacity-60 disabled:shadow-none"
        >
          {isLoading ? (
            <><HeartPulse className="animate-pulse" size={18} aria-hidden="true" /> Processing…</>
          ) : isCodeSent ? "Reset password" : "Send reset code"}
        </button>

        {isCodeSent && (
          <button
            type="button"
            onClick={() => {
              setIsCodeSent(false);
              setOtp("");
              setVerificationToken("");
              setMessage(null);
              setError(null);
            }}
            disabled={isLoading}
            className="w-full text-sm font-bold text-slate-500 transition-colors hover:text-slate-800 disabled:opacity-50"
          >
            Use a different email
          </button>
        )}
      </form>

      <Link
        href="/login"
        className="mt-6 flex items-center justify-center gap-2 text-sm font-bold text-teal-700 transition-colors hover:text-teal-800"
      >
        <ArrowLeft size={16} /> Back to sign in
      </Link>
      <p className="mt-3 text-center text-xs text-slate-500">
        For Google-only accounts, return to sign in and choose Continue with Google.
      </p>
    </div>
  );
}
