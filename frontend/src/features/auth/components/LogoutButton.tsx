"use client";

import { useAuthStore } from "@/store/useAuthStore";
import { useState } from "react";
import { authService } from "@/features/auth/api/auth.service";
import { toast } from "@/lib/toast";

export function LogoutButton() {
  const logout = useAuthStore((state) => state.logout);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await authService.logout();
    } catch {
      toast.error("Session revocation failed", "Your browser session will end, but other active sessions may remain valid.");
    }
    logout();
    window.location.href = "/login";
  };

  return (
    <button
      onClick={handleLogout}
      disabled={isLoggingOut}
      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-slate-300 hover:bg-red-500/10 hover:text-red-500 transition-colors border border-transparent hover:border-red-500/20 disabled:opacity-50"
    >
      <svg 
        className="w-5 h-5" 
        fill="none" 
        stroke="currentColor" 
        viewBox="0 0 24 24"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
      </svg>
      <span className="font-medium">{isLoggingOut ? "Ending Session..." : "Sign Out"}</span>
    </button>
  );
}