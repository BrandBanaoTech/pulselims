"use client";

import { useCallback, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { isAxiosError } from "axios";
import { 
  HeartPulse, AlertTriangle, ArrowRight, ArrowLeft,
  ShieldCheck, Lock, Eye, EyeOff, 
  Smartphone
} from "lucide-react";

import { useAuthStore } from "@/store/useAuthStore";
import { authService } from "../api/auth.service";
import type { AuthTokenResponse } from "../api/auth.service";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { PhoneCountrySelector } from "./PhoneCountrySelector";
import { combinedLoginSchema, LoginWizardValues } from "../schemas/login.schema";
import { toast } from "@/lib/toast";
import { defaultPhoneCountry, parseNationalPhoneNumber, type PhoneCountryOption } from "@/lib/phone";
// 🛡️ Safe Error Parsing for FastAPI (Handles 422 Arrays and 401 Strings)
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

export function LoginForm() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  
  // UI State
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  
  // Custom Dropdown State
  const [selectedCountry, setSelectedCountry] = useState<PhoneCountryOption>(defaultPhoneCountry);
  const googleLoginInFlightRef = useRef(false);
  
  // Security State (Matches backend LoginOTPResponse)
  const [verificationToken, setVerificationToken] = useState("");

  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    control,
    formState: { errors },
  } = useForm<LoginWizardValues>({
    resolver: zodResolver(combinedLoginSchema),
    mode: "onChange",
  });

  const watchedMobile = useWatch({ control, name: "mobile" });
  const watchedPassword = useWatch({ control, name: "password" });
  const watchedOtp = useWatch({ control, name: "mobile_otp" });

  // Step 1 is valid only if BOTH mobile and password are provided without errors
  const isStep1Valid = !!watchedMobile && !!watchedPassword && !errors.mobile && !errors.password;
  const isStep2Valid = watchedOtp?.length === 6 && !errors.mobile_otp;

  const finishSignIn = useCallback((response: AuthTokenResponse) => {
    const token = response.access_token;
    const defaultLabId = response.user.default_lab_id || null;
    setAuth(token, defaultLabId, response.user);

    if (defaultLabId) {
      router.push("/intakes");
    } else {
      toast.success("Please register or join your LabSpace.");
      router.push("/onboarding");
    }
  }, [router, setAuth]);

  // ==========================================
  // STEP 1: REQUEST OTP
  // ==========================================
  const handleRequestOTP = async () => {
    setAuthError(null);
    
    // Trigger validation on both fields
    const isMobileValid = await trigger("mobile");
    const isPasswordValid = await trigger("password");
    if (!isMobileValid || !isPasswordValid) return;

    const fullMobile = parseNationalPhoneNumber(
      getValues("mobile").trim(),
      selectedCountry.country,
    );
    if (!fullMobile) {
      setAuthError(`Enter a valid ${selectedCountry.name} mobile number.`);
      return;
    }

    setIsLoading(true);
    try {
      const password = getValues("password"); // Get actual password from form
      const response = await authService.requestLoginOtp({ mobile: fullMobile, password });
      
      // Store the cryptographic state token returned from backend
      setVerificationToken(response.mobile_verification_token);
      setCurrentStep(2);
    } catch (error: unknown) {
      setAuthError(parseApiError(error, "Could not verify your credentials."));
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================
  // STEP 2: VERIFY OTP
  // ==========================================
  const onSubmitFinal = async (data: LoginWizardValues) => {
    setAuthError(null);
    const fullMobile = parseNationalPhoneNumber(data.mobile.trim(), selectedCountry.country);
    if (!fullMobile) {
      setAuthError(`Enter a valid ${selectedCountry.name} mobile number.`);
      return;
    }
    setIsLoading(true);

    try {
      const response = await authService.verifyLoginOtp({
        mobile: fullMobile,
        mobile_otp: data.mobile_otp as string,
        mobile_verification_token: verificationToken,
      });
      
      finishSignIn(response);

    } catch (error: unknown) {
      setAuthError(parseApiError(error, "Invalid or expired OTP. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(async (credential: string) => {
    if (googleLoginInFlightRef.current) return;
    googleLoginInFlightRef.current = true;
    setAuthError(null);
    setIsLoading(true);
    try {
      const response = await authService.googleSignIn(credential);
      finishSignIn(response);
    } catch (error: unknown) {
      setAuthError(parseApiError(error, "Google sign-in failed. Please try again."));
    } finally {
      setIsLoading(false);
      googleLoginInFlightRef.current = false;
    }
  }, [finishSignIn]);

  return (
    <div className="w-full bg-white p-8 shadow-xl shadow-slate-200/50 rounded-3xl border border-slate-100">
      
      <div className="mb-6 text-center">
        <h2 className="text-xl font-extrabold text-slate-900">
          {currentStep === 1 ? "Welcome Back" : "Verify Identity"}
        </h2>
        <p className="text-slate-500 mt-1 text-sm font-medium">
          {currentStep === 1 
            ? "Enter your credentials to sign in." 
            : "Enter the secure code sent to your email."}
        </p>
      </div>

      {authError && (
        <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
          <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={18} />
          <p className="text-sm font-bold text-red-700 leading-tight">{authError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmitFinal)} className="space-y-5">
        
        {/* ================= STEP 1: CREDENTIALS ================= */}
        <div className={currentStep === 1 ? "block space-y-5 animate-in slide-in-from-left-4 duration-300" : "hidden"}>
          
          {/* 🚀 Sleek Country Code + Mobile Number Input */}
          <div>
            <label htmlFor="mobile" className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              Registered Mobile Number
            </label>

            <div className={`flex relative rounded-xl border ${errors.mobile ? 'border-red-300 focus-within:border-red-500 focus-within:ring-red-500/20' : 'border-slate-200 focus-within:border-teal-500 focus-within:ring-teal-500/20'} bg-white shadow-sm transition-all focus-within:ring-2 hover:border-slate-300`}>
              <div className="inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Smartphone className="h-5 w-5 text-slate-400" />
              </div>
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
                autoComplete="tel"
                className="w-full px-4 py-3 bg-transparent rounded-r-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                placeholder="9876543210"
              />
            </div>

            {errors?.mobile && (
              <p className="text-red-500 text-[10px] mt-1.5 font-bold">
                {errors.mobile.message}
              </p>
            )}
          </div>

          {/* Password Field */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">
                Password
              </label>
              <Link href="/forgot-password" className="text-[11px] font-bold text-teal-600 hover:text-teal-700 transition-colors">
                Forgot Password?
              </Link>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-slate-400" />
              </div>
              <input
                {...register("password")}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className={`w-full pl-12 pr-12 py-3 bg-white border ${errors.password ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-teal-500'} rounded-xl text-sm focus:ring-2 outline-none transition-all`}
                placeholder="••••••••"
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
            {errors.password && (
              <p className="text-red-500 text-[10px] mt-1.5 font-bold">{errors.password.message}</p>
            )}
          </div>

          <button
            type="button"
            onClick={handleRequestOTP}
            disabled={isLoading || !isStep1Valid}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-teal-500/30 disabled:opacity-50 disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed mt-2 group"
          >
            {isLoading ? <HeartPulse className="animate-pulse" size={18} aria-hidden="true" /> : "Get OTP on Registered Email"}
            {!isLoading && isStep1Valid && <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />}
          </button>
          <div className="flex items-center gap-3 py-1" aria-hidden="true">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <GoogleSignInButton disabled={isLoading} onCredential={handleGoogleCredential} />
        </div>

        {/* ================= STEP 2: OTP ================= */}
        <div className={currentStep === 2 ? "block space-y-5 animate-in slide-in-from-right-4 duration-300" : "hidden"}>
          
          <div className="p-4 bg-teal-50 border border-teal-100 rounded-xl flex items-start gap-3 mb-2">
            <ShieldCheck className="text-teal-600 shrink-0 mt-0.5" size={18} />
            <p className="text-xs font-bold text-teal-800 leading-relaxed">
              <span>A OTP was sent to your </span>
              <span className="text-teal-600 tracking-wide font-mono">Email</span> 
              <span> Please check your Email.</span>
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 text-center">
              Enter 6-Digit Code
            </label>
            <input
              {...register("mobile_otp")}
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              className="w-full text-center tracking-[0.7em] font-mono text-2xl px-4 py-3.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-all"
              placeholder="••••••"
            />
            {errors.mobile_otp && (
              <p className="text-red-500 text-[10px] mt-1.5 font-bold text-center">{errors.mobile_otp.message}</p>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              disabled={isLoading}
              className="w-1/3 py-3.5 px-4 bg-white border border-slate-200 text-slate-600 font-extrabold text-sm rounded-xl hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
            >
              <ArrowLeft size={16} /> Edit
            </button>
            <button
              type="submit"
              disabled={isLoading || !isStep2Valid}
              className="w-2/3 flex items-center justify-center gap-2 py-3.5 px-4 bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-teal-500/30 disabled:opacity-50 disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <><HeartPulse className="animate-pulse" size={18} aria-hidden="true" /> Verifying…</>
              ) : "Verify & Sign In"}
            </button>
          </div>
        </div>

      </form>
    </div>
  );
}