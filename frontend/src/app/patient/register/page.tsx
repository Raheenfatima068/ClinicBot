"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

function Mark({
  bubble = "#38BDF8",
  line = "#FFFFFF",
  className = "h-12 w-12",
}: {
  bubble?: string;
  line?: string;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      role="img"
      aria-label="ClinicBot logo"
    >
      <rect x="2" y="3" width="60" height="46" rx="16" fill={bubble} />
      <path d="M14 44 L9 61 L31 46 Z" fill={bubble} />
      <polyline
        points="12,26 22,26 28,13 36,38 42,26 52,26"
        fill="none"
        stroke={line}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const inputClass =
  "cb-input w-full rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 text-base text-slate-900 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-[#0369A1] focus:bg-white focus:ring-4 focus:ring-sky-500/10";

// The backend rejects passwords shorter than 12 characters.
const MIN_PASSWORD_LENGTH = 12;

const labelClass = "mb-2 block text-base font-semibold text-slate-700";

const features = [
  {
    title: "Simple Registration",
    text: "Create your patient account in just a few steps.",
  },
  {
    title: "Guided Intake",
    text: "Answer simple questions about your health concern.",
  },
  {
    title: "Doctor Review",
    text: "Your information can be reviewed by your healthcare professional.",
  },
];

function registrationErrorMessage(data: { detail?: unknown } | null): string {
  const fallback = "Registration failed. Please try again.";
  const detail = data?.detail;

  if (typeof detail === "string" && detail) return detail;

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) =>
        item && typeof item === "object" && "msg" in item
          ? String((item as { msg: unknown }).msg)
          : ""
      )
      .filter(Boolean);

    if (messages.length > 0) return messages.join(" ");
  }

  return fallback;
}

export default function PatientRegisterPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // Only the first password field can be revealed. The confirm field always
  // stays type="password", because the page-scale CSS rule looks for it.
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const passwordLongEnough = password.length >= MIN_PASSWORD_LENGTH;

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001"}/auth/register`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            full_name: fullName,
            email,
            password,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          registrationErrorMessage(data)
        );
      }

      setSuccess(
        "Your patient account has been created successfully. Redirecting to login..."
      );

      setTimeout(() => {
        router.push("/patient/login");
      }, 1500);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unable to connect to ClinicBot.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#E8F6FD]">
      <style>{`
        html body input.cb-input.cb-input.cb-input,
        html body input.cb-input.cb-input.cb-input:-webkit-autofill {
          font-size: 16px !important;
          line-height: 1.4 !important;
          font-family: inherit !important;
        }
      `}</style>
      <div className="grid min-h-screen lg:grid-cols-2">

        {/* ================= BRANDING PANEL ================= */}
        <section className="relative hidden overflow-hidden bg-[#0C3B5A] lg:flex">

          {/* Soft glows and dot pattern, same look as the home page */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(56,189,248,0.22),_transparent_45%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(rgba(125,211,252,0.14)_1.3px,transparent_1.6px)] [background-size:28px_28px]" />
          <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" />
          <div className="absolute -right-32 top-1/2 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />

          <div className="relative z-10 flex w-full flex-col justify-between p-12 xl:p-16">

            {/* Logo */}
            <Link href="/" className="flex w-fit items-center gap-3 text-white">
              <Mark className="h-12 w-12" />
              <span className="text-3xl font-bold leading-none" style={{ color: "#FFFFFF" }}>
                Clinic<span style={{ color: "#7DD3FC" }}>Bot</span>
              </span>
            </Link>

            {/* Main Content */}
            <div className="max-w-xl">

              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-2 text-base font-medium text-sky-200">
                <span className="h-2 w-2 rounded-full bg-sky-300" />
                Patient Portal
              </div>

              <h2
                className="font-bold leading-tight text-white !text-[length:clamp(40px,3.6vw,64px)]"
                style={{ color: "#FFFFFF", lineHeight: 1.1 }}
              >
                Start your
                <span className="mt-2 block" style={{ color: "#7DD3FC" }}>
                  pre-consultation.
                </span>
              </h2>

              <p className="mt-6 max-w-lg text-lg leading-8 text-slate-300">
                Create your ClinicBot patient account and provide your
                healthcare team with organized information before your
                consultation.
              </p>

              {/* Features */}
              <div className="mt-10 space-y-7">
                {features.map((feature) => (
                  <div key={feature.title} className="flex items-start gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-300/30 bg-white/10 text-xl text-sky-200">
                      ✓
                    </div>

                    <div>
                      <h3 className="text-xl font-semibold text-white">
                        {feature.title}
                      </h3>

                      <p className="mt-1 text-base leading-7 text-slate-300">
                        {feature.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div>
              <div className="flex flex-wrap items-center gap-4">
                <Image
                  src="/logos/ptut.jpeg"
                  alt="PTUT logo"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-full bg-white object-contain"
                />
                <Image
                  src="/logos/astc.jpeg"
                  alt="ASTC logo"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-full bg-white object-contain"
                />
                <p className="text-base text-slate-300">
                  <span className="font-semibold text-white">
                    Final Year Project
                  </span>{" "}
                  · PTUT · ASTC
                </p>
              </div>

              <p className="mt-4 text-sm leading-5 text-slate-400">
                © 2026 ClinicBot · Clinical Intake & Documentation Portal
              </p>
            </div>

          </div>
        </section>

        {/* ================= REGISTRATION SECTION ================= */}
        <section className="flex min-h-screen items-center justify-center px-5 py-8 sm:px-10 lg:px-14">

          <div className="w-full max-w-xl">

            {/* Mobile Branding */}
            <Link
              href="/"
              className="mb-8 flex w-fit items-center gap-3 lg:hidden"
            >
              <Mark bubble="#0369A1" line="#FFFFFF" className="h-12 w-12" />
              <span className="text-2xl font-bold leading-none" style={{ color: "#0C3B5A" }}>
                Clinic<span style={{ color: "#0369A1" }}>Bot</span>
              </span>
            </Link>

            {/* Back link */}
            <Link
              href="/patient"
              className="mb-5 inline-flex items-center gap-2 text-base font-medium text-slate-500 transition hover:text-[#0369A1]"
            >
              ← Back to Patient Portal
            </Link>

            {/* Heading */}
            <div className="mb-6">

              <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-sky-100 px-4 py-1.5 text-sm font-semibold text-[#0369A1]">
                <span className="h-2 w-2 rounded-full bg-[#0369A1]" />
                PATIENT PORTAL
              </div>

              <h2
                className="font-bold tracking-tight text-[#0C3B5A] !text-[length:clamp(34px,3vw,52px)]"
                style={{ color: "#0C3B5A", lineHeight: 1.15 }}
              >
                Create your account
              </h2>

              <p className="mt-3 text-lg leading-7 text-slate-600">
                Register to begin your pre-consultation intake.
              </p>
            </div>

            {/* Registration Card */}
            <div className="rounded-3xl border border-[#D6E9F5] bg-white p-7 shadow-xl shadow-slate-900/[0.06] sm:p-8">

              <div className="mb-7">
                <h3 className="text-2xl font-bold text-[#0C3B5A]">
                  Patient registration
                </h3>

                <p className="mt-1 text-base text-slate-600">
                  Enter your details to create an account.
                </p>
              </div>

              <form
                onSubmit={handleRegister}
                className="space-y-5"
              >

                {/* Full Name */}
                <div>
                  <label htmlFor="fullName" className={labelClass}>
                    Full name
                  </label>

                  <input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(event) =>
                      setFullName(event.target.value)
                    }
                    placeholder="Enter your full name"
                    autoComplete="name"
                    required
                    className={inputClass}
                  />
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="email" className={labelClass}>
                    Email address
                  </label>

                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) =>
                      setEmail(event.target.value)
                    }
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className={inputClass}
                  />
                </div>

                {/* Password */}
                <div>
                  <label htmlFor="password" className={labelClass}>
                    Password
                  </label>

                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) =>
                        setPassword(event.target.value)
                      }
                      placeholder="Create a password"
                      autoComplete="new-password"
                      required
                      className={`${inputClass} pr-24`}
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-5 text-base font-semibold text-[#0369A1] transition hover:text-[#075985]"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>

                  <p
                    className={`mt-2 text-sm ${
                      passwordLongEnough
                        ? "font-medium text-emerald-600"
                        : "text-slate-500"
                    }`}
                  >
                    {passwordLongEnough
                      ? `✓ At least ${MIN_PASSWORD_LENGTH} characters`
                      : `Use at least ${MIN_PASSWORD_LENGTH} characters.`}
                  </p>
                </div>

                {/* Confirm Password */}
                <div>
                  <label htmlFor="confirmPassword" className={labelClass}>
                    Confirm password
                  </label>

                  <input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    required
                    className={inputClass}
                  />
                </div>

                {/* Error Message */}
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5"
                  >
                    <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-sm font-bold text-red-600">
                      !
                    </div>

                    <p className="text-base leading-6 text-red-700">
                      {error}
                    </p>
                  </div>
                )}

                {/* Success Message */}
                {success && (
                  <div
                    role="status"
                    className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5"
                  >
                    <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-600">
                      ✓
                    </div>

                    <p className="text-base leading-6 text-emerald-700">
                      {success}
                    </p>
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center rounded-xl bg-[#0369A1] px-4 py-4 text-lg font-semibold text-white shadow-lg shadow-sky-900/10 transition-all hover:bg-[#075985] hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      Creating account...
                    </span>
                  ) : (
                    "Create Patient Account"
                  )}
                </button>

              </form>

              {/* Login Link */}
              <div className="mt-8 border-t border-slate-100 pt-6 text-center">

                <p className="text-base text-slate-600">
                  Already have an account?
                </p>

                <button
                  type="button"
                  onClick={() => router.push("/patient/login")}
                  className="mt-2 text-base font-semibold text-[#0369A1] transition hover:text-[#075985]"
                >
                  Sign in to Patient Portal →
                </button>

              </div>
            </div>

            {/* Disclaimer */}
            <p className="mt-6 text-center text-sm leading-6 text-slate-500">
              ClinicBot provides AI-assisted documentation and does not
              replace professional clinical judgment.
            </p>

          </div>
        </section>
      </div>
    </main>
  );
}
