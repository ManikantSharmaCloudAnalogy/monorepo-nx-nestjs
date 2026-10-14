"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useLoginWithGoogleMutation } from "@/store/api/auth.api";

type GoogleCredentialResponse = { credential?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme: "outline";
              size: "large";
              text: "continue_with";
              shape: "rectangular";
              width: number;
              logo_alignment: "center";
            },
          ) => void;
        };
      };
    };
  }
}

export default function LoginPage() {
  const router = useRouter();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [googleScriptReady, setGoogleScriptReady] = useState(false);
  const [loginWithGoogle, { isLoading }] = useLoginWithGoogleMutation();
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    const buttonContainer = googleButtonRef.current;
    if (!googleScriptReady || !googleClientId || !buttonContainer || !window.google) return;

    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: async ({ credential }) => {
        if (!credential) {
          toast.error("Google sign-in did not return a credential. Please try again.");
          return;
        }

        try {
          await loginWithGoogle(credential).unwrap();
          toast.success("You are signed in.");
          router.replace("/");
        } catch (error) {
          const apiError = error as { data?: { message?: string }; error?: string };
          toast.error(apiError.data?.message ?? apiError.error ?? "Google sign-in failed. Please try again.");
        }
      },
    });

    buttonContainer.replaceChildren();
    window.google.accounts.id.renderButton(buttonContainer, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      width: Math.min(buttonContainer.clientWidth, 480),
      logo_alignment: "center",
    });
  }, [googleClientId, googleScriptReady, loginWithGoogle, router]);

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={() => setGoogleScriptReady(true)}
        onError={() => toast.error("Could not load Google sign-in. Please refresh and try again.")}
      />
    <main className="relative flex h-[calc(100svh-4rem)] min-h-0 flex-none items-center justify-center overflow-hidden bg-[#f4f2e9] p-3 text-[#192b27] sm:p-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(#57746a_0.7px,transparent_0.7px)] [background-size:18px_18px]"
      />

      <section className="relative grid h-full max-h-[700px] w-full max-w-5xl grid-rows-[minmax(0,0.36fr)_minmax(0,0.64fr)] overflow-hidden border border-[#c9d2c8] bg-[#fbfaf6] md:grid-cols-[1.05fr_0.95fr] md:grid-rows-1">
        <div className="relative flex min-h-0 flex-col justify-between overflow-hidden bg-[#174b3c] p-4 text-[#f5f2e8] sm:p-8 md:p-12">
          <div
            aria-hidden="true"
            className="absolute right-8 top-8 h-28 w-20 rotate-6 border border-[#d3bc80]/70 bg-[#d3bc80] p-2 text-[#174b3c] shadow-xl sm:right-10 sm:top-20 sm:h-64 sm:w-48 sm:p-4"
          >
            <div className="flex h-full flex-col justify-between border border-[#174b3c]/30 p-1 sm:p-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em]">
                Edition No. 08
              </span>
              <span className="font-serif text-xl leading-none sm:text-5xl">Form<br />&amp; Field</span>
              <span className="text-[10px] uppercase tracking-[0.16em]">A study in stillness</span>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="absolute right-12 top-10 h-28 w-20 -rotate-6 border border-[#f5f2e8]/20 bg-[#ba6749] sm:right-24 sm:top-28 sm:h-64 sm:w-48"
          />

          <p className="relative text-xs font-semibold uppercase tracking-[0.18em] text-[#ddc994]">
            Poster Parlour
          </p>
          <div className="relative mt-auto hidden max-w-sm pt-64 md:block">
            <p className="mb-4 text-sm text-[#d8e1d7]">A little more room for art.</p>
            <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
              Your collection, all in one place.
            </h1>
            <p className="mt-5 text-sm leading-6 text-[#d8e1d7]">
              Keep your orders and favourite finds close.
            </p>
          </div>
        </div>

        <div className="flex min-h-0 flex-col justify-center px-5 py-3 sm:px-10 sm:py-8 md:px-12">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#547264] sm:text-xs">
            Welcome back
          </p>
          <h2 className="mt-2 font-serif text-2xl sm:mt-3 sm:text-3xl">Sign in to your account</h2>
          <p className="mt-2 max-w-sm text-xs leading-5 text-[#68736d] sm:mt-3 sm:text-sm sm:leading-6">
            Continue securely with your Google account.
          </p>

          <div className="relative mt-5 flex min-h-11 w-full items-center justify-center sm:mt-8 sm:min-h-12">
            {googleClientId ? (
              <div
                ref={googleButtonRef}
                aria-label="Continue with Google"
                className={`flex w-full justify-center ${isLoading ? "pointer-events-none opacity-60" : ""}`}
              />
            ) : (
              <p className="text-center text-sm text-red-700">
                Google sign-in is not configured. Set NEXT_PUBLIC_GOOGLE_CLIENT_ID.
              </p>
            )}
            {isLoading && (
              <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm text-[#174b3c]" role="status">
                Signing in…
              </span>
            )}
          </div>

          <p className="mt-4 border-t border-[#dce1d8] pt-3 text-[10px] leading-4 text-[#77817b] sm:mt-8 sm:pt-5 sm:text-xs sm:leading-5">
            By continuing, you agree to use Poster Parlour in accordance with our terms and privacy policy.
          </p>
        </div>
      </section>
    </main>
    </>
  );
}
