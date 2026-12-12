"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { useAuthStore } from "@/store/useAuthStore";
import { authService } from "../api/auth.service";
import type { AuthTokenResponse } from "../api/auth.service";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { LegalPoliciesModal, type LegalDocumentId } from "./LegalPoliciesModal";
import { PhoneCountrySelector } from "./PhoneCountrySelector";
import { registerFormSchema, RegisterFormValues } from "../schemas/register.schema";
import { Loader2, AlertTriangle, ArrowRight, ArrowLeft, ShieldCheck, Mail, Eye, EyeOff } from "lucide-react"; 
import { toast } from "@/lib/toast";
import { defaultPhoneCountry, parseNationalPhoneNumber, type PhoneCountryOption } from "@/lib/phone";

// 🛡️ Enhanced Error Parser for FastAPI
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

export function RegistrationWizard() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);

  // UI State
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  
  // UX & Compliance State
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalDocument, setLegalDocument] = useState<LegalDocumentId | null>(null);

  // Custom Dropdown State
  const [selectedCountry, setSelectedCountry] = useState<PhoneCountryOption>(defaultPhoneCountry);
  
  // API Lock to prevent double-submissions
  const isRequestingRef = useRef(false);

  // Cryptographic State (Holding FastAPI tokens between steps)
  const [authTokens, setAuthTokens] = useState({
    emailToken: "",
  });

  // Form Initialization
  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    control,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    mode: "onTouched",
  });

  // 1. SMART VALIDATION
  const watched = useWatch({ control });

  const isStep1Valid = 
    !!(watched.full_name && watched.email && watched.mobile && watched.password) &&
    !errors.full_name && !errors.email && !errors.mobile && !errors.password && 
    termsAccepted;

  const isStep2Valid = 
    watched.email_otp?.length === 6 &&
    !errors.email_otp;

  // STEP 1 HANDLER: Validates user data and requests OTPs
  const handleRequestOTP = async () => {
    if (isRequestingRef.current) return;
    setGlobalError(null);
    
    const isStepOneValid = await trigger(["full_name", "email", "mobile", "password"]);
    if (!isStepOneValid || !termsAccepted) return;

    const fullMobile = parseNationalPhoneNumber(
      getValues("mobile").trim(),
      selectedCountry.country,
    );
    if (!fullMobile) {
      setGlobalError(`Enter a valid ${selectedCountry.name} mobile number.`);
      return;
    }

    setIsLoading(true);
    isRequestingRef.current = true;

    try {
      const { email } = getValues();
      
      const response = await authService.requestRegistrationOtps({ 
        email, 
        mobile: fullMobile 
      });

      setAuthTokens({
        emailToken: response.email_verification_token,
      });

      setCurrentStep(2);
    } catch (error: unknown) {
      setGlobalError(parseApiError(error, "Failed to initiate verification. Please check your details."));
    } finally {
      setIsLoading(false);
      isRequestingRef.current = false;
    }
  };

  /**
   * STEP 2 HANDLER: Finalizes registration
   */
  const onSubmitFinal = async (data: RegisterFormValues) => {
    const fullMobile = parseNationalPhoneNumber(data.mobile.trim(), selectedCountry.country);
    if (!fullMobile) {
      setGlobalError(`Enter a valid ${selectedCountry.name} mobile number.`);
      return;
    }
    setGlobalError(null);
    setIsLoading(true);

    try {
      const payload = {
        full_name: data.full_name.trim(),
        email: data.email.trim(),
        mobile: fullMobile,
        password: data.password,
        email_otp: data.email_otp as string,
        email_verification_token: authTokens.emailToken,
        mobile_otp: "", // Bypassed for Email-Only Flow
        mobile_verification_token: "", // Bypassed for Email-Only Flow
      };

      await authService.registerOwner(payload);
      toast.success("Registration successful. Please sign in.");
      router.push("/login");

    } catch (error: unknown) {
      setGlobalError(parseApiError(error, "Verification failed. Please ensure your OTP is correct."));
    } finally {
      setIsLoading(false);
    }
  };

  const submitRegistrationForm = async (event: FormEvent<HTMLFormElement>) => {
    if (isRequestingRef.current) {
      event.preventDefault();
      return;
    }
    isRequestingRef.current = true;
    try {
      await handleSubmit(onSubmitFinal)(event);
    } finally {
      isRequestingRef.current = false;
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    if (isRequestingRef.current || !termsAccepted) return;
    setGlobalError(null);
    setIsLoading(true);
    isRequestingRef.current = true;

    try {
      const response: AuthTokenResponse = await authService.googleSignIn(credential);
      const defaultLabId = response.user.default_lab_id || null;
      setAuth(response.access_token, defaultLabId, response.user);
      if (defaultLabId) {
        router.push("/intakes");
      } else {
        router.push("/onboarding");
      }
    } catch (error: unknown) {
      setGlobalError(parseApiError(error, "Google sign-up failed. Please try again."));
    } finally {
      setIsLoading(false);
      isRequestingRef.current = false;
    }
  };

  return (
    <div className="w-full bg-white p-8 shadow-xl shadow-slate-200/50 rounded-3xl border border-slate-100">
      
      <div className="mb-6 text-center">
        <h2 className="text-xl font-extrabold text-slate-900">
          {currentStep === 1 ? "Owner Details" : "Verify Identity"}
        </h2>
        <p className="text-slate-500 mt-1 text-sm font-medium">
          {currentStep === 1 
            ? "Create your master administrative account." 
            : "Enter the 6-digit secure code sent to your email."}
        </p>
      </div>

      {globalError && (
        <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
          <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={18} />
          <p className="text-sm font-bold text-red-700 leading-tight">{globalError}</p>
        </div>
      )}

      <form onSubmit={submitRegistrationForm} className="space-y-5">
        
        {/* ================= STEP 1 FIELDS ================= */}
        <div className={currentStep === 1 ? "block space-y-5" : "hidden"}>
          
          <div>
            <label htmlFor="full_name" className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Full Name</label>
            <input
              id="full_name"
              {...register("full_name")}
              className={`w-full px-4 py-3 bg-white border ${errors.full_name ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-teal-500'} rounded-xl text-sm focus:ring-2 outline-none transition-all`}
              placeholder="e.g. Dr. Jane Doe"
            />
            {errors.full_name && <p className="text-red-500 text-xs mt-1.5 font-medium">{errors.full_name.message}</p>}
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Email</label>
            <input
              id="email"
              {...register("email")}
              type="email"
              className={`w-full px-4 py-3 bg-white border ${errors.email ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-teal-500'} rounded-xl text-sm focus:ring-2 outline-none transition-all`}
              placeholder="admin@yourlab.com"
            />
            {errors.email && <p className="text-red-500 text-xs mt-1.5 font-medium">{errors.email.message}</p>}
          </div>

          {/* 🚀 Sleek Country Code + Mobile Number Input */}
          <div>
            <label htmlFor="mobile" className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              Mobile Number
            </label>

            <div className={`flex relative rounded-xl border ${errors.mobile ? 'border-red-300 focus-within:border-red-500 focus-within:ring-red-500/20' : 'border-slate-200 focus-within:border-teal-500 focus-within:ring-teal-500/20'} bg-white shadow-sm transition-all focus-within:ring-2 hover:border-slate-300`}>
              
              {/* Custom Dropdown Container */}
              <PhoneCountrySelector
                value={selectedCountry}
                onChange={setSelectedCountry}
                disabled={isLoading}
              />

              {/* Number Input */}
              <input
                id="mobile"
                {...register("mobile")}
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                className="w-full px-4 py-3 bg-transparent rounded-r-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                placeholder="9876543210"
              />
            </div>

            {errors?.mobile && (
              <p className="text-red-500 text-xs mt-1.5 font-medium">
                {errors.mobile.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Secure Password</label>
            <div className="relative">
              <input
                id="password"
                {...register("password")}
                type={showPassword ? "text" : "password"}
                className={`w-full pl-4 pr-12 py-3 bg-white border ${errors.password ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-teal-500'} rounded-xl text-sm focus:ring-2 outline-none transition-all`}
                placeholder="••••••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && <p className="text-red-500 text-xs mt-1.5 font-medium">{errors.password.message}</p>}
          </div>

          <div className="mt-4 flex items-start gap-3">
            <input
              type="checkbox"
              id="terms"
              aria-describedby="legal-document-links"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-slate-300 text-teal-600 accent-teal-600 focus:ring-teal-500 cursor-pointer shrink-0 transition-all"
            />
            <label htmlFor="terms" className="cursor-pointer select-none text-xs font-medium leading-relaxed text-slate-600">
              I agree to the Terms of Service and acknowledge the Privacy Notice and Health Data summary. A BAA or data-processing agreement must be signed separately where applicable.
            </label>
          </div>
          <div id="legal-document-links" className="ml-7 flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold">
            <button type="button" onClick={() => setLegalDocument("terms")} className="text-teal-700 hover:underline">Terms of Service</button>
            <button type="button" onClick={() => setLegalDocument("privacy")} className="text-teal-700 hover:underline">Privacy Notice</button>
            <button type="button" onClick={() => setLegalDocument("health-data")} className="text-teal-700 hover:underline">Health Data / BAA</button>
          </div>

          <button
            type="button"
            onClick={handleRequestOTP}
            disabled={isLoading || !isStep1Valid}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-teal-500/30 disabled:opacity-50 disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed mt-2 group"
          >
            {isLoading ? (
              <Loader2 className="animate-spin" size={18} />
            ) : (
              "Continue to Verify Email"
            )}
            {!isLoading && isStep1Valid && (
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            )}
          </button>
          <div className="flex items-center gap-3 py-1" aria-hidden="true">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          {!termsAccepted && (
            <p className="text-center text-xs text-slate-500">
              Accept the terms above to continue with Google.
            </p>
          )}
          <GoogleSignInButton
            disabled={isLoading || !termsAccepted}
            onCredential={handleGoogleCredential}
          />
        </div>

        {/* ================= STEP 2 FIELDS ================= */}
        <div className={currentStep === 2 ? "block space-y-5 animate-in slide-in-from-right-4 duration-300" : "hidden"}>
          
          <div className="p-4 bg-teal-50 border border-teal-100 rounded-xl flex items-start gap-3 mb-6">
            <ShieldCheck className="text-teal-600 shrink-0 mt-0.5" size={18} />
            <p className="text-xs font-bold text-teal-800 leading-relaxed">
              We&apos;ve sent a verification code to <br/>
              <span className="text-teal-600">{watched.email}</span>.
            </p>
          </div>

          <div>
            <label htmlFor="email_otp" className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              <Mail size={14} /> Email OTP
            </label>
            <input
              id="email_otp"
              {...register("email_otp")}
              maxLength={6}
              className={`w-full text-center tracking-[0.5em] font-mono text-xl px-4 py-3 bg-white border ${errors.email_otp ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-teal-500'} rounded-xl focus:ring-2 outline-none transition-all`}
              placeholder="••••••"
            />
            {errors.email_otp && <p className="text-red-500 text-xs mt-1.5 font-medium text-center">{errors.email_otp.message}</p>}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              disabled={isLoading}
              className="w-1/3 py-3.5 px-4 bg-white border border-slate-200 text-slate-600 font-extrabold text-sm rounded-xl hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
            >
              <ArrowLeft size={16} /> Back
            </button>
            <button
              type="submit"
              disabled={isLoading || !isStep2Valid}
              className="w-2/3 flex items-center justify-center gap-2 py-3.5 px-4 bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-teal-500/30 disabled:opacity-50 disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed"
            >
              {isLoading ? <Loader2 className="animate-spin" size={18} /> : "Complete Setup"}
            </button>
          </div>
        </div>
      </form>
      {legalDocument && (
        <LegalPoliciesModal
          key={legalDocument}
          open
          initialDocument={legalDocument}
          onClose={() => setLegalDocument(null)}
        />
      )}
    </div>
  );
}