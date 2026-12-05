
"use client";
import Logo from "@/components/Logo";

import { useRouter } from "next/navigation";

export default function PatientAccessPage() {
  const router = useRouter();

  return (
    <main className="min-h-screen bg-[#F0FDFA] text-[#1E293B]">

      {/* ================= HEADER ================= */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">

          {/* Logo */}
          <Logo size={48} subtitle="Clinical Intake Agent" />

          {/* Portal Status */}
          <div className="hidden items-center gap-2 rounded-full bg-teal-50 px-4 py-2 sm:flex">
            <span className="h-2 w-2 rounded-full bg-[#0F766E]" />

            <span className="text-sm font-semibold text-[#0F766E]">
              Patient Portal
            </span>
          </div>

        </div>
      </header>

      {/* ================= MAIN SECTION ================= */}
      <section className="relative flex min-h-[calc(100vh-145px)] items-center overflow-hidden">

        {/* Background Decorations */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(20,184,166,0.12),_transparent_38%)]" />

        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-teal-400/10 blur-3xl" />

        <div className="absolute -right-32 top-1/3 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl" />

        <div className="relative mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 lg:py-20">

          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">

            {/* ================= INTRODUCTION ================= */}
            <div>

              {/* Badge */}
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white/80 px-4 py-2 text-sm font-semibold text-[#0F766E] shadow-sm">
                <span className="h-2 w-2 rounded-full bg-[#14B8A6]" />
                Pre-Consultation Patient Portal
              </div>

              {/* Heading */}
              <h2 className="text-4xl font-bold leading-tight tracking-tight text-[#0F172A] sm:text-5xl xl:text-[3.5rem]">
                Prepare for your
                <span className="mt-2 block text-[#0F766E]">
                  doctor consultation.
                </span>
              </h2>

              {/* Description */}
              <p className="mt-6 max-w-xl text-base leading-8 text-slate-600 sm:text-lg">
                ClinicBot collects your basic health information before
                your appointment and organizes it into a concise clinical
                summary for your doctor to review.
              </p>

              {/* Feature Cards */}
              <div className="mt-10 grid gap-4 sm:grid-cols-3">

                {/* Simple */}
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg">

                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-lg font-bold text-[#0F766E]">
                    ✓
                  </div>

                  <p className="text-sm font-bold text-[#0F172A]">
                    Simple
                  </p>

                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Easy questions about your health.
                  </p>
                </div>

                {/* Secure */}
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg">

                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-lg font-bold text-[#0F766E]">
                    ✓
                  </div>

                  <p className="text-sm font-bold text-[#0F172A]">
                    Secure
                  </p>

                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Your account identifies your intake.
                  </p>
                </div>

                {/* Doctor Reviewed */}
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg">

                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-lg font-bold text-[#0F766E]">
                    ✓
                  </div>

                  <p className="text-sm font-bold text-[#0F172A]">
                    Doctor Reviewed
                  </p>

                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Information is reviewed by your doctor.
                  </p>
                </div>

              </div>
            </div>

            {/* ================= ACCESS CARD ================= */}
            <div className="mx-auto w-full max-w-md">

              <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-2xl shadow-slate-900/[0.06] sm:p-9">

                {/* Card Heading */}
                <div className="mb-8">

                  <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0F766E]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
                    PATIENT ACCESS
                  </div>

                  <h3 className="text-2xl font-bold leading-snug tracking-tight text-[#0F172A]">
                    How would you like to continue?
                  </h3>

                  <p className="mt-3 text-sm leading-6 text-slate-500">
                    Sign in if you already have an account, or create a
                    new patient account to begin.
                  </p>
                </div>

                {/* Access Options */}
                <div className="space-y-4">

                  {/* Returning Patient */}
                  <button
                    type="button"
                    onClick={() => router.push("/patient/login")}
                    className="group flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left transition-all duration-300 hover:border-[#0F766E]/40 hover:bg-teal-50 hover:shadow-md focus:outline-none focus:ring-4 focus:ring-teal-500/10"
                  >

                    <div className="flex items-center gap-4">

                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-lg font-bold text-white shadow-md transition group-hover:bg-[#0F766E]">
                        →
                      </div>

                      <div>
                        <p className="font-bold text-[#0F172A]">
                          Returning Patient
                        </p>

                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Sign in to continue your intake.
                        </p>
                      </div>

                    </div>

                    <span className="text-xl text-slate-400 transition duration-300 group-hover:translate-x-1 group-hover:text-[#0F766E]">
                      →
                    </span>

                  </button>

                  {/* New Patient */}
                  <button
                    type="button"
                    onClick={() => router.push("/patient/register")}
                    className="group flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all duration-300 hover:border-[#0F766E]/40 hover:bg-teal-50 hover:shadow-md focus:outline-none focus:ring-4 focus:ring-teal-500/10"
                  >

                    <div className="flex items-center gap-4">

                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-xl font-bold text-white shadow-md transition group-hover:bg-[#115E59]">
                        +
                      </div>

                      <div>
                        <p className="font-bold text-[#0F172A]">
                          New Patient
                        </p>

                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Create your patient account.
                        </p>
                      </div>

                    </div>

                    <span className="text-xl text-slate-400 transition duration-300 group-hover:translate-x-1 group-hover:text-[#0F766E]">
                      →
                    </span>

                  </button>

                </div>

                {/* Medical Disclaimer */}
                <div className="mt-7 rounded-2xl border border-amber-200/70 bg-amber-50 p-4">

                  <div className="flex items-start gap-3">

                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-700">
                      i
                    </span>

                    <p className="text-xs leading-5 text-amber-800">
                      ClinicBot assists with patient intake and clinical
                      documentation. It does not diagnose conditions or
                      prescribe treatment.
                    </p>

                  </div>
                </div>

                {/* Trust Information */}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs font-medium text-slate-400">

                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
                    Secure access
                  </span>

                  <span className="h-1 w-1 rounded-full bg-slate-300" />

                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
                    Doctor reviewed
                  </span>

                </div>

              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ================= FOOTER ================= */}
      <footer className="border-t border-slate-200 bg-white">

        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-6 py-5 text-center sm:flex-row sm:px-8">

          <p className="text-xs text-slate-400">
            © 2026 ClinicBot · Clinical Intake & Documentation Portal
          </p>

          <p className="text-xs text-slate-400">
            AI-assisted clinical documentation
          </p>

        </div>
      </footer>

    </main>
  );
}
