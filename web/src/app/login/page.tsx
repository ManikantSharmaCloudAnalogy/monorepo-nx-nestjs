export default function LoginPage() {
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

          <button
            className="mt-5 flex h-11 w-full shrink-0 items-center justify-center gap-3 border border-[#bfc9bf] bg-white px-4 text-sm font-medium transition-colors hover:bg-[#f2f4ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174b3c] sm:mt-8 sm:h-12"
            type="button"
          >
            <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 48 48">
              <path
                fill="#4285F4"
                d="M43.6 20.1H42V20H24v8h11.3A12 12 0 0 1 13 32.1l-6.6 5.1A20 20 0 0 0 44 24c0-1.3-.1-2.6-.4-3.9Z"
              />
              <path
                fill="#34A853"
                d="M24 44c5.4 0 10-1.8 13.4-4.8l-6.5-5.1A12 12 0 0 1 13 32.1l-6.6 5.1A20 20 0 0 0 24 44Z"
              />
              <path
                fill="#FBBC05"
                d="M13 32.1a12 12 0 0 1 0-16.2l-6.6-5.1a20 20 0 0 0 0 26.4l6.6-5.1Z"
              />
              <path
                fill="#EA4335"
                d="M24 12a10.9 10.9 0 0 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 6.4 10.8l6.6 5.1A12 12 0 0 1 24 12Z"
              />
            </svg>
            Continue with Google
          </button>

          <p className="mt-4 border-t border-[#dce1d8] pt-3 text-[10px] leading-4 text-[#77817b] sm:mt-8 sm:pt-5 sm:text-xs sm:leading-5">
            By continuing, you agree to use Poster Parlour in accordance with our terms and privacy policy.
          </p>
        </div>
      </section>
    </main>
  );
}