
"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
    <main className="relative min-h-screen w-full overflow-x-hidden bg-[#f1f6f8] font-sans antialiased">

      {/* Background decoration */}
      <div className="pointer-events-none fixed -left-32 -top-32 h-96 w-96 rounded-full bg-teal-200/30 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-40 -right-20 h-96 w-96 rounded-full bg-cyan-200/30 blur-3xl" />

      {/* Full-screen layout */}
      <div className="relative grid min-h-screen w-full grid-cols-1 overflow-hidden bg-white lg:grid-cols-2">

        {/* LEFT BRANDING PANEL */}
        <section className="relative hidden min-h-screen flex-col justify-between overflow-hidden bg-[#102d3b] p-12 text-white lg:flex xl:p-16 2xl:p-20">

          {/* Decorative circles */}
          <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />
          <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full border border-white/10" />
          <div className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-teal-500/10 blur-2xl" />

          {/* Branding */}
          <div className="relative z-10 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-400 text-3xl font-extrabold text-[#102d3b] shadow-lg shadow-teal-900/20">
              C
            </div>

            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">
                ClinicBot
              </h1>
              <p className="mt-1 text-sm font-semibold tracking-[0.2em] text-teal-200">
                CLINICAL INTAKE AGENT
              </p>
            </div>
          </div>

          {/* Main content */}
          <div className="relative z-10 my-12">

            <div className="mb-8 inline-flex items-center gap-3 rounded-full border border-teal-300/20 bg-teal-300/10 px-5 py-3 text-sm font-semibold text-teal-200">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
              Smarter Clinical Workflows
            </div>

            <h2 className="max-w-2xl text-5xl font-extrabold leading-[1.2] tracking-tight xl:text-6xl 2xl:text-7xl">
              Better patient
              <span className="block text-teal-300">
                conversations.
              </span>
              Better clinical care.
            </h2>

            <p className="mt-8 max-w-xl text-lg leading-9 text-slate-300 xl:text-xl">
              Simplify patient intake, organize medical information,
              and help healthcare professionals prepare for more
              meaningful consultations.
            </p>

            {/* Feature cards */}
            <div className="mt-10 max-w-2xl space-y-5">

              {/* Feature 1 */}
              <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition duration-200 hover:border-teal-300/30 hover:bg-white/10">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7">
                    <path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3" />
                    <path d="M8 3h8v4H8zM7 12h10M7 16h7" />
                  </svg>
                </div>

                <div>
                  <h3 className="text-lg font-bold">
                    Smart Patient Intake
                  </h3>
                  <p className="mt-2 text-base leading-6 text-slate-400">
                    Structured collection of patient information.
                  </p>
                </div>
              </div>

              {/* Feature 2 */}
              <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition duration-200 hover:border-teal-300/30 hover:bg-white/10">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7">
                    <path d="M12 3v18M3 12h18" />
                    <path d="m5 5 14 14M19 5 5 19" opacity=".45" />
                  </svg>
                </div>

                <div>
                  <h3 className="text-lg font-bold">
                    AI-Assisted Summaries
                  </h3>
                  <p className="mt-2 text-base leading-6 text-slate-400">
                    Organized clinical summaries for doctor review.
                  </p>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition duration-200 hover:border-teal-300/30 hover:bg-white/10">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7">
                    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </div>

                <div>
                  <h3 className="text-lg font-bold">
                    Role-Based Access
                  </h3>
                  <p className="mt-2 text-base leading-6 text-slate-400">
                    Dedicated workspaces for every user role.
                  </p>
                </div>
              </div>

            </div>
          </div>

          {/* Left footer */}
          <div className="relative z-10 border-t border-white/10 pt-7">
            <p className="text-sm font-medium text-slate-400">
              ClinicBot · Clinical Intake Agent
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Supporting healthcare professionals through smarter workflows.
            </p>
          </div>
        </section>

        {/* RIGHT LOGIN PANEL */}
        <section className="flex min-h-screen w-full flex-col justify-center bg-white px-8 py-12 sm:px-14 lg:px-16 xl:px-24 2xl:px-32">

          {/* Mobile branding */}
          <div className="mb-12 flex items-center justify-center gap-4 lg:hidden">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#102d3b] text-3xl font-extrabold text-teal-300">
              C
            </div>

            <div>
              <h1 className="text-3xl font-extrabold text-[#102d3b]">
                ClinicBot
              </h1>
              <p className="mt-1 text-sm font-semibold tracking-wider text-slate-500">
                CLINICAL INTAKE AGENT
              </p>
            </div>
          </div>

          {/* Login heading */}
          <div className="mb-10">
            <div className="mb-6 inline-flex items-center gap-3 rounded-full bg-teal-50 px-4 py-2 text-sm font-bold text-teal-700">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                <rect x="4" y="10" width="16" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>
              SECURE PORTAL
            </div>

            <h2 className="text-4xl font-extrabold tracking-tight text-[#102d3b] sm:text-5xl">
              Welcome back
            </h2>

            <p className="mt-5 max-w-lg text-lg leading-8 text-slate-500">
              Sign in to access your ClinicBot workspace.
              Enter your account credentials below.
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleLogin} className="space-y-7">

            {/* Email */}
            <div>
              <label
                htmlFor="email"
                className="mb-3 block text-base font-bold text-slate-700"
              >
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
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-5 pl-14 pr-5 text-base text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10 disabled:opacity-60"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="password"
                className="mb-3 block text-base font-bold text-slate-700"
              >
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
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-5 pl-14 pr-14 text-base text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10 disabled:opacity-60"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={loading}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-teal-600 disabled:opacity-50"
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
              <div className="mt-4 text-right">
                <Link
                  href="/patient/forgot-password"
                  className="text-base font-semibold text-teal-700 transition hover:text-teal-900 hover:underline"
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
                className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-5"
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
              className="group flex w-full items-center justify-center gap-3 rounded-2xl bg-[#102d3b] px-6 py-5 text-lg font-bold text-white shadow-xl shadow-[#102d3b]/15 transition duration-200 hover:-translate-y-0.5 hover:bg-[#174657] hover:shadow-2xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            >
              {loading ? (
                <>
                  <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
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
          <div className="mt-10 rounded-2xl border border-slate-100 bg-slate-50 p-6">
            <div className="flex items-start gap-4">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="mt-1 h-6 w-6 shrink-0 text-teal-700">
                <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>

              <div>
                <h3 className="text-base font-bold text-slate-700">
                  Secure account access
                </h3>

                <p className="mt-2 text-sm leading-6 text-slate-500">
                  Your account role determines your workspace.
                  Admins, doctors, and patients are directed to
                  their respective ClinicBot portals.
                </p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-10 border-t border-slate-100 pt-7 text-center">
            <p className="text-sm text-slate-400">
              © {new Date().getFullYear()} ClinicBot. All rights reserved.
            </p>

            <p className="mt-2 text-sm text-slate-400">
              Clinical Intake Agent
            </p>
          </div>

        </section>
      </div>
    </main>
  );
}
