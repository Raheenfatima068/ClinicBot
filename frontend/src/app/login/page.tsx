"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";

type UserResponse = {
  id: number;
  full_name: string;
  email: string;
  role: string;
  detail?: string;
};

type LoginResponse = {
  access_token?: string;
  token_type?: string;
  detail?: string;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readApiResponse(response: Response): Promise<any> {
  const responseText = await response.text();

  if (!responseText) return {};

  try {
    return JSON.parse(responseText);
  } catch {
    return { detail: responseText };
  }
}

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
  "w-full rounded-xl border border-slate-200 bg-slate-50 py-4 pl-14 pr-5 text-base text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#0369A1] focus:bg-white focus:ring-4 focus:ring-sky-500/10 disabled:opacity-60 [&:-webkit-autofill]:!text-[16px] [&:-webkit-autofill]:[-webkit-text-fill-color:#0F172A] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#F8FAFC_inset]";

const labelClass = "mb-2 block text-base font-semibold text-slate-700";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    localStorage.removeItem("access_token");

    try {
      // STEP 1: Authenticate user
      const loginResponse = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const loginData: LoginResponse =
        await readApiResponse(loginResponse);

      if (!loginResponse.ok) {
        throw new Error(
          loginData.detail ||
            "Login failed. Please check your email and password."
        );
      }

      // STEP 2: Validate token
      if (
        typeof loginData.access_token !== "string" ||
        !loginData.access_token
      ) {
        throw new Error("A valid access token was not received.");
      }

      const token = loginData.access_token;

      // STEP 3: Store token
      localStorage.setItem("access_token", token);

      // STEP 4: Get current user information
      const meResponse = await fetch(`${API_URL}/auth/me`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const userData: UserResponse =
        await readApiResponse(meResponse);

      if (!meResponse.ok) {
        throw new Error(
          userData.detail ||
            "Unable to load your account information."
        );
      }

      // STEP 5: Validate role
      if (
        typeof userData.role !== "string" ||
        !userData.role.trim()
      ) {
        throw new Error(
          "User role was not found. Please contact the administrator."
        );
      }

      const role = userData.role.trim().toLowerCase();

      // STEP 6: Redirect according to role
      switch (role) {
        case "admin":
          router.replace("/admin");
          break;

        case "doctor":
          router.replace("/doctor/dashboard");
          break;

        case "patient":
          router.replace("/patient/intake");
          break;

        default:
          throw new Error(
            `Unknown user role: ${role}. Please contact the administrator.`
          );
      }
    } catch (err) {
      localStorage.removeItem("access_token");

      if (err instanceof TypeError) {
        setError(
          "Unable to connect to the ClinicBot server. Please check that the backend is running."
        );
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#E8F6FD]">
      <div className="grid min-h-screen lg:grid-cols-2">

        {/* ================= BRANDING PANEL ================= */}
        <section className="relative hidden overflow-hidden bg-[#0C3B5A] lg:flex">

          {/* Soft glows and dot pattern, same look as the home page */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(56,189,248,0.22),_transparent_45%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(rgba(125,211,252,0.14)_1.3px,transparent_1.6px)] [background-size:28px_28px]" />
          <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" />
          <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />
          <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full border border-white/10" />

          <div className="relative z-10 flex w-full flex-col justify-between gap-8 p-10 xl:p-12">

            {/* Logo */}
            <Link href="/" className="flex w-fit items-center gap-3 text-white">
              <Mark className="h-12 w-12" />
              <span
                className="text-3xl font-bold leading-none"
                style={{ color: "#FFFFFF" }}
              >
                Clinic<span style={{ color: "#7DD3FC" }}>Bot</span>
              </span>
            </Link>

            {/* Main Content */}
            <div className="max-w-xl">

              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-2 text-base font-medium text-sky-200">
                <span className="h-2 w-2 rounded-full bg-sky-300" />
                Smarter Clinical Workflows
              </div>

              <h2
                className="font-bold leading-tight text-white !text-[length:clamp(36px,3vw,52px)]"
                style={{ color: "#FFFFFF", lineHeight: 1.12 }}
              >
                Better patient
                <span className="block" style={{ color: "#7DD3FC" }}>
                  conversations.
                </span>
                Better clinical care.
              </h2>

              <p className="mt-5 max-w-lg text-lg leading-7 text-slate-300">
                Simplify patient intake, organize medical information,
                and help healthcare professionals prepare for more
                meaningful consultations.
              </p>

              {/* Feature cards */}
              <div className="mt-7 space-y-3">

                <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                      <path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3" />
                      <path d="M8 3h8v4H8zM7 12h10M7 16h7" />
                    </svg>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      Smart Patient Intake
                    </h3>
                    <p className="mt-1 text-base leading-6 text-slate-300">
                      Structured collection of patient information.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                      <path d="M12 3v18M3 12h18" />
                      <path d="m5 5 14 14M19 5 5 19" opacity=".45" />
                    </svg>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      AI-Assisted Summaries
                    </h3>
                    <p className="mt-1 text-base leading-6 text-slate-300">
                      Organized clinical summaries for doctor review.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      Role-Based Access
                    </h3>
                    <p className="mt-1 text-base leading-6 text-slate-300">
                      Dedicated workspaces for every user role.
                    </p>
                  </div>
                </div>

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

              <p className="mt-3 text-sm leading-5 text-slate-300">
                © 2026 ClinicBot · Clinical Intake Agent
              </p>
            </div>

          </div>
        </section>

        {/* ================= LOGIN SECTION ================= */}
        <section className="flex min-h-screen items-center justify-center px-5 py-8 sm:px-10 lg:px-14">

          <div className="w-full max-w-xl">

            {/* Mobile Branding */}
            <Link
              href="/"
              className="mb-8 flex w-fit items-center gap-3 lg:hidden"
            >
              <Mark bubble="#0369A1" line="#FFFFFF" className="h-12 w-12" />
              <span
                className="text-2xl font-bold leading-none"
                style={{ color: "#0C3B5A" }}
              >
                Clinic<span style={{ color: "#0369A1" }}>Bot</span>
              </span>
            </Link>

            {/* Back link */}
            <Link
              href="/"
              className="mb-5 inline-flex items-center gap-2 text-base font-medium text-slate-500 transition hover:text-[#0369A1]"
            >
              ← Back to home
            </Link>

            {/* Heading */}
            <div className="mb-6">

              <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-sky-100 px-4 py-1.5 text-sm font-semibold text-[#0369A1]">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                  <rect x="4" y="10" width="16" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
                SECURE PORTAL
              </div>

              <h2
                className="font-bold tracking-tight text-[#0C3B5A] !text-[length:clamp(34px,3vw,52px)]"
                style={{ color: "#0C3B5A", lineHeight: 1.15 }}
              >
                Welcome back
              </h2>

              <p className="mt-3 max-w-lg text-lg leading-7 text-slate-600">
                Sign in to access your ClinicBot workspace. Enter your
                account credentials below.
              </p>
            </div>

            {/* Login Card */}
            <div className="rounded-3xl border border-[#D6E9F5] bg-white p-7 shadow-xl shadow-slate-900/[0.06] sm:p-8">

              <form onSubmit={handleLogin} className="space-y-6">

                {/* Email */}
                <div>
                  <label htmlFor="email" className={labelClass}>
                    Email Address
                  </label>

                  <div className="relative">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="pointer-events-none absolute left-5 top-1/2 h-6 w-6 -translate-y-1/2 text-slate-400">
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
                    </svg>

                    <input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="name@example.com"
                      required
                      autoComplete="username"
                      disabled={loading}
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label htmlFor="password" className={labelClass}>
                    Password
                  </label>

                  <div className="relative">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="pointer-events-none absolute left-5 top-1/2 h-6 w-6 -translate-y-1/2 text-slate-400">
                      <rect x="4" y="10" width="16" height="11" rx="2" />
                      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                    </svg>

                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                      required
                      autoComplete="current-password"
                      disabled={loading}
                      className={`${inputClass} pr-14`}
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={loading}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-sky-600 disabled:opacity-50"
                    >
                      {showPassword ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                          <path d="M3 3l18 18" />
                          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                          <path d="M9.9 5.2A11 11 0 0 1 12 5c5 0 9 7 9 7a16 16 0 0 1-3.1 3.8M6.2 6.2C4.2 7.5 3 12 3 12s4 7 9 7c1.4 0 2.7-.5 3.8-1.2" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>

                  {/* Forgot Password */}
                  <div className="mt-3 text-right">
                    <Link
                      href="/patient/forgot-password"
                      className="text-base font-semibold text-[#0369A1] transition hover:text-[#075985] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                </div>

                {/* Error */}
                {error && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 h-6 w-6 shrink-0 text-red-600">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 8v5M12 16h.01" />
                    </svg>

                    <p className="text-base leading-6 text-red-700">
                      {error}
                    </p>
                  </div>
                )}

                {/* Sign In Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="group flex w-full items-center justify-center gap-3 rounded-xl bg-[#0369A1] px-6 py-4 text-lg font-semibold text-white shadow-lg shadow-sky-900/10 transition duration-200 hover:bg-[#075985] hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign In to ClinicBot
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6 transition-transform group-hover:translate-x-1">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </>
                  )}
                </button>
              </form>

              {/* Access information */}
              <div className="mt-7 rounded-2xl border border-slate-100 bg-slate-50 p-5">
                <div className="flex items-start gap-4">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="mt-1 h-6 w-6 shrink-0 text-[#0369A1]">
                    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>

                  <div>
                    <h3 className="text-base font-semibold text-slate-700">
                      Secure account access
                    </h3>

                    <p className="mt-1 text-base leading-6 text-slate-600">
                      Your account role determines your workspace.
                      Admins, doctors, and patients are directed to
                      their respective ClinicBot portals.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <p className="mt-6 text-center text-sm leading-6 text-slate-500">
              © {new Date().getFullYear()} ClinicBot. All rights reserved.
            </p>

          </div>
        </section>
      </div>
    </main>
  );
}
