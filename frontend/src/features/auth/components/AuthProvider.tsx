"use client";

import { useCallback, useEffect } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { authService } from "@/features/auth/api/auth.service";

const ROLE_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { token, _hasHydrated, setAuth } = useAuthStore();
  const isAuthenticated = Boolean(token);

  const refreshAuthContext = useCallback(async () => {
    const authBeforeRequest = useAuthStore.getState();
    if (!authBeforeRequest.token) return;

    try {
      const response = await authService.refreshToken();
      const currentAuth = useAuthStore.getState();
      if (currentAuth.token !== authBeforeRequest.token) return;
      setAuth(response.access_token, currentAuth.activeLab, response.user);
    } catch (error) {
      console.error("Could not refresh the signed-in user's role permissions.", error);
    }
  }, [setAuth]);

  useEffect(() => {
    if (!_hasHydrated || !isAuthenticated) return;

    void refreshAuthContext();
    const refreshTimer = window.setInterval(() => {
      void refreshAuthContext();
    }, ROLE_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(refreshTimer);
  }, [_hasHydrated, isAuthenticated, refreshAuthContext]);

  return <>{children}</>;
}

// "use client";

// import { useEffect } from "react";
// import { useAuthStore } from "@/store/useAuthStore";
// import { api } from "@/lib/axios";

// export function AuthProvider({ children }: { children: React.ReactNode }) {
//   const { token, activeLab, _hasHydrated, updateUser, setActiveLab } = useAuthStore();

//   useEffect(() => {
//     // Only run this check if Zustand has loaded from localStorage AND a token exists
//     if (!_hasHydrated || !token) return;

//     const verifySession = async () => {
//       try {
//         // Silently hit the backend to verify the user still exists in the DB
//         const res = await api.get("/users/me");
//         const freshUser = res.data;
//         // Success: Update Zustand with fresh DB data (e.g., if their name/role changed)
//         updateUser(freshUser);

//         // 2. Verify the Active Lab still exists in the DB for this user
//         if (activeLab) {
//           // Assuming your backend returns an array of lab names or IDs like: user.labs = [{ name: "Apex" }]
//           const userHasAccessToLab = freshUser.labs?.some((lab: any) => lab.name === activeLab);
          
//           if (!userHasAccessToLab) {
//             // console.warn("Active lab was deleted from DB. Revoking access.");
//             setActiveLab(''); // This instantly triggers AuthGuard to redirect to /onboarding
//           }
//         }
//       } catch (error: any) {
//         // If the backend returns 401 (User deleted/disabled), the Axios Interceptor 
//         // we built in Step 1 will automatically catch it, call logout(), and redirect!
//         // console.error("Session verification failed.");
//       }
//     };

//     verifySession();
//   }, [_hasHydrated, token, updateUser]);

//   return <>{children}</>;
// }