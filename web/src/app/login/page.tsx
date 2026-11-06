"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  GoogleLogin,
  GoogleOAuthProvider,
  type CredentialResponse,
} from "@react-oauth/google";
import {
  useLoginWithEmailMutation,
  useLoginWithGoogleMutation,
  useRegisterWithEmailMutation,
} from "@/store/api/auth.api";

export default function LoginPage() {
  const router = useRouter();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [googleButtonWidth, setGoogleButtonWidth] = useState(320);
  const [loginWithGoogle, { isLoading }] = useLoginWithGoogleMutation();
  const [loginWithEmail, { isLoading: isEmailLoginLoading }] =
    useLoginWithEmailMutation();
  const [registerWithEmail, { isLoading: isRegisterLoading }] =
    useRegisterWithEmailMutation();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const isEmailLoading = isEmailLoginLoading || isRegisterLoading;

  useEffect(() => {
    const buttonContainer = googleButtonRef.current;
    if (!buttonContainer) return;

    const observer = new ResizeObserver(([entry]) => {
      setGoogleButtonWidth(Math.min(Math.floor(entry.contentRect.width), 480));
    });
    observer.observe(buttonContainer);

    return () => observer.disconnect();
  }, []);

  const finishSignIn = () => {
    const redirectPath = new URLSearchParams(window.location.search).get(
      "redirect",
    );
    router.replace(
      redirectPath?.startsWith("/") && !redirectPath.startsWith("//")
        ? redirectPath
        : "/",
    );
  };

  const resetForm = () => {
    setName("");
    setEmail("");
    setPassword("");
  };

  const getErrorMessage = (error: unknown, fallback: string) => {
    const apiError = error as {
      data?: { message?: string | string[] };
      error?: string;
    };
    const message = apiError.data?.message;
    return (
      (Array.isArray(message) ? message[0] : message) ??
      apiError.error ??
      fallback
    );
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      if (mode === "signup") {
        await registerWithEmail({
          name,
          email: email.trim(),
          password,
        }).unwrap();
        resetForm();
        setMode("signin");
        toast.success("Account created. Please sign in.");
      } else {
        await loginWithEmail({ email: email.trim(), password }).unwrap();
        resetForm();
        toast.success("You are signed in.");
        finishSignIn();
      }
    } catch (error) {
      toast.error(
        getErrorMessage(
          error,
          mode === "signup"
            ? "Sign up failed. Please try again."
            : "Sign in failed. Please try again.",
        ),
      );
    }
  };

  const handleGoogleSuccess = async ({ credential }: CredentialResponse) => {
    if (!credential) {
      toast.error(
        "Google sign-in did not return a credential. Please try again.",
      );
      return;
    }

    try {
      await loginWithGoogle(credential).unwrap();
      resetForm();
      toast.success("You are signed in.");
      finishSignIn();
    } catch (error) {
      toast.error(
        getErrorMessage(error, "Google sign-in failed. Please try again."),
      );
    }
  };

  return (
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
              <span className="font-serif text-xl leading-none sm:text-5xl">
                Form
                <br />
                &amp; Field
              </span>
              <span className="text-[10px] uppercase tracking-[0.16em]">
                A study in stillness
              </span>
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
            <p className="mb-4 text-sm text-[#d8e1d7]">
              A little more room for art.
            </p>
            <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
              Your collection, all in one place.
            </h1>
            <p className="mt-5 text-sm leading-6 text-[#d8e1d7]">
              Keep your orders and favourite finds close.
            </p>
          </div>
        </div>

        <div className="flex min-h-0 flex-col justify-center overflow-y-auto px-5 py-3 sm:px-10 sm:py-8 md:px-12">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#547264] sm:text-xs">
            {mode === "signin" ? "Welcome back" : "Join Poster Parlour"}
          </p>
          <h2 className="mt-2 font-serif text-2xl sm:mt-3 sm:text-3xl">
            {mode === "signin"
              ? "Sign in to your account"
              : "Create your account"}
          </h2>
          <p className="mt-2 max-w-sm text-xs leading-5 text-[#68736d] sm:mt-3 sm:text-sm sm:leading-6">
            Sign in or create an account with your email, or continue with
            Google.
          </p>

          <div className="mt-4 grid grid-cols-2 border-b border-[#dce1d8] sm:mt-5">
            <button
              type="button"
              onClick={() => setMode("signin")}
              aria-pressed={mode === "signin"}
              className={`border-b-2 px-3 py-2 text-sm font-medium ${mode === "signin" ? "border-[#174b3c] text-[#174b3c]" : "border-transparent text-[#68736d]"}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              aria-pressed={mode === "signup"}
              className={`border-b-2 px-3 py-2 text-sm font-medium ${mode === "signup" ? "border-[#174b3c] text-[#174b3c]" : "border-transparent text-[#68736d]"}`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
            {mode === "signup" && (
              <label className="block text-xs font-medium text-[#44534b]">
                Name
                <input
                  type="text"
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 block min-h-10 w-full border border-[#c9d2c8] bg-white px-3 text-sm text-[#192b27] outline-none focus:border-[#174b3c]"
                />
              </label>
            )}
            <label className="block text-xs font-medium text-[#44534b]">
              Email
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 block min-h-10 w-full border border-[#c9d2c8] bg-white px-3 text-sm text-[#192b27] outline-none focus:border-[#174b3c]"
              />
            </label>
            <label className="block text-xs font-medium text-[#44534b]">
              Password
              <input
                type="password"
                name="password"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 block min-h-10 w-full border border-[#c9d2c8] bg-white px-3 text-sm text-[#192b27] outline-none focus:border-[#174b3c]"
              />
            </label>
            <button
              type="submit"
              disabled={isEmailLoading || isLoading}
              className="min-h-11 w-full bg-[#174b3c] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#103b2f] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isEmailLoading
                ? mode === "signup"
                  ? "Creating account…"
                  : "Signing in…"
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-[0.12em] text-[#77817b]">
            <span className="h-px flex-1 bg-[#dce1d8]" />
            or continue with
            <span className="h-px flex-1 bg-[#dce1d8]" />
          </div>

          <div className="relative flex min-h-11 w-full items-center justify-center sm:min-h-12">
            {googleClientId ? (
              <div
                ref={googleButtonRef}
                className={`flex w-full justify-center ${isLoading || isEmailLoading ? "pointer-events-none opacity-60" : ""}`}
              >
                <GoogleOAuthProvider
                  clientId={googleClientId}
                  onScriptLoadError={() =>
                    toast.error(
                      "Could not load Google sign-in. Please refresh and try again.",
                    )
                  }
                >
                  <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={() =>
                      toast.error("Google sign-in failed. Please try again.")
                    }
                    useOneTap={false}
                    theme="outline"
                    size="large"
                    text="continue_with"
                    shape="rectangular"
                    width={googleButtonWidth}
                    logo_alignment="center"
                  />
                </GoogleOAuthProvider>
              </div>
            ) : (
              <p className="text-center text-sm text-red-700">
                Google sign-in is not configured. Set
                NEXT_PUBLIC_GOOGLE_CLIENT_ID.
              </p>
            )}
            {(isLoading || isEmailLoading) && (
              <span
                className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm text-[#174b3c]"
                role="status"
              >
                {isEmailLoading ? "Please wait…" : "Signing in…"}
              </span>
            )}
          </div>

          <p className="mt-4 border-t border-[#dce1d8] pt-3 text-[10px] leading-4 text-[#77817b] sm:mt-8 sm:pt-5 sm:text-xs sm:leading-5">
            By continuing, you agree to use Poster Parlour in accordance with
            our terms and privacy policy.
          </p>
        </div>
      </section>
    </main>
  );
}
