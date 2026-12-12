"use client";

import { useCallback, useEffect, useRef } from "react";
import Script from "next/script";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdentityApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      theme: "outline";
      size: "large";
      text: "continue_with";
      shape: "rectangular";
      width: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: GoogleIdentityApi;
      };
    };
  }
}

interface GoogleSignInButtonProps {
  disabled?: boolean;
  onCredential: (credential: string) => void;
}

export function GoogleSignInButton({ disabled = false, onCredential }: GoogleSignInButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const onCredentialRef = useRef(onCredential);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  const initialize = useCallback(() => {
    if (!clientId || !buttonRef.current || !window.google || initializedRef.current) return;

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response.credential) onCredentialRef.current(response.credential);
      },
    });
    window.google.accounts.id.renderButton(buttonRef.current, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      width: Math.min(buttonRef.current.clientWidth || 280, 400),
    });
    initializedRef.current = true;
  }, [clientId]);

  if (!clientId) {
    return (
      <p role="status" className="text-center text-xs text-slate-500">
        Google sign-in is unavailable until a Google OAuth client ID is configured.
      </p>
    );
  }

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={initialize}
      />
      <div
        ref={buttonRef}
        aria-label="Continue with Google"
        className={`flex min-h-10 justify-center ${disabled ? "pointer-events-none opacity-50" : ""}`}
      />
    </>
  );
}
