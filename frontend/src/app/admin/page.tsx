"use client";

import Logo from "@/components/Logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

type AdminDashboardResponse = {
  message: string;
  admin: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  statistics: {
    total_users: number;
    total_patients: number;
    total_doctors: number;
    total_admins: number;
  };
};

type AdminAnalyticsResponse = {
  total_sessions: number;
  total_summaries: number;
  review_status_counts: {
    approved: number;
    pending: number;
    reviewed: number;
  };
  recent_activity: {
    date: string;
    sessions: number;
  }[];
};

type Doctor = {
  id: number;
  full_name: string;
  email: string;
  specialty: string | null;
  role: string;
};

const SPECIALTIES = [
  "General Medicine",
  "Neurology",
  "Cardiology",
  "Dermatology",
  "Respiratory Medicine",
  "Gastroenterology",
  "Orthopedics",
];

const inputClass =
  "w-full rounded-xl border border-[#DCE8EE] bg-white px-4 py-3 text-sm text-[#102A43] outline-none transition placeholder:text-slate-400 focus:border-[#0F766E] focus:ring-4 focus:ring-teal-50";

const cardClass =
  "rounded-2xl border border-[#DCE8EE] bg-white shadow-[0_3px_14px_rgba(8,47,73,0.035)]";

type AuditLogItem = {
  id: number;
  created_at: string | null;
  user_id: number | null;
  role: string | null;
  action: string;
  target_type: string | null;
  target_id: number | null;
  outcome: string;
  ip_address: string | null;
};

type AuditLogResponse = {
  total: number;
  limit: number;
  offset: number;
  items: AuditLogItem[];
};

const AUDIT_PAGE_SIZE = 10;

const AUDIT_ACTIONS = [
  "auth.login",
  "dashboard.view",
  "patient_history.view",
  "session.view",
  "summary.review",
  "summary.bulk_review",
  "summary.export_pdf",
  "prescription.issue",
  "prescription.dispense",
];

function formatAuditTime(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function AuditLogCard() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [action, setAction] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const token = localStorage.getItem("access_token");

        if (!token) {
          throw new Error("Please log in again to view the audit log.");
        }

        const params = new URLSearchParams({
          limit: String(AUDIT_PAGE_SIZE),
          offset: String(offset),
        });

        if (action) params.set("action", action);

        const response = await fetch(
          `${API_URL}/admin/audit-logs?${params.toString()}`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          }
        );

        if (response.status === 401 || response.status === 403) {
          throw new Error("Session expired. Please log in again.");
        }

        if (!response.ok) {
          throw new Error("Unable to load the audit log.");
        }

        const data = (await response.json()) as AuditLogResponse;

        if (!cancelled) {
          setItems(data.items ?? []);
          setTotal(data.total ?? 0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to connect to ClinicBot."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [action, offset, reloadKey]);

  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + AUDIT_PAGE_SIZE, total);
  const buttonClass =
    "rounded-xl border border-[#DCE8EE] bg-white px-3 py-2 text-sm font-semibold text-[#102A43] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section
      id="audit-log"
      className={`${cardClass} mb-8 scroll-mt-28 overflow-hidden`}
    >
      <div className="border-b border-[#DCE8EE] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#3563A8]" />
              <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#3563A8]">
                Security
              </p>
            </div>
            <h2 className="mt-2 text-lg font-bold text-[#102A43]">
              Audit log
            </h2>
            <p className="mt-1 text-sm text-[#52667A]">
              Who did what and when. Only IDs, action names, outcome and IP
              address are stored. No medical content.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={action}
              onChange={(e) => {
                setOffset(0);
                setAction(e.target.value);
              }}
              aria-label="Filter by action"
              className="rounded-xl border border-[#DCE8EE] bg-white px-3 py-2 text-sm text-[#102A43] outline-none focus:border-[#0F766E]"
            >
              <option value="">All actions</option>
              {AUDIT_ACTIONS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className={buttonClass}
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead>
            <tr className="border-b border-[#DCE8EE] bg-[#F4F8FA] text-[11px] font-bold uppercase tracking-[0.12em] text-[#52667A]">
              <th className="px-5 py-3 sm:px-7">Time</th>
              <th className="px-3 py-3">User</th>
              <th className="px-3 py-3">Action</th>
              <th className="px-3 py-3">Target</th>
              <th className="px-3 py-3">Outcome</th>
              <th className="px-3 py-3 sm:pr-7">IP address</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-sm text-[#52667A] sm:px-7">
                  Loading audit log...
                </td>
              </tr>
            )}

            {!loading && error && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-sm font-semibold text-red-700 sm:px-7">
                  {error}
                </td>
              </tr>
            )}

            {!loading && !error && items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-sm text-[#52667A] sm:px-7">
                  No audit entries found.
                </td>
              </tr>
            )}

            {!loading &&
              !error &&
              items.map((item) => (
                <tr key={item.id} className="border-b border-[#EEF3F6] last:border-0">
                  <td className="whitespace-nowrap px-5 py-3 text-[#334155] sm:px-7">
                    {formatAuditTime(item.created_at)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-[#334155]">
                    {item.role ?? "unknown"} #{item.user_id ?? "-"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#102A43]">
                    {item.action}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-[#334155]">
                    {item.target_type
                      ? `${item.target_type} #${item.target_id ?? "-"}`
                      : "-"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span
                      className={
                        item.outcome === "success"
                          ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700"
                          : "rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700"
                      }
                    >
                      {item.outcome}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-[#334155] sm:pr-7">
                    {item.ip_address ?? "-"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE8EE] px-5 py-4 sm:px-7">
        <p className="text-sm text-[#52667A]">
          Showing {from} to {to} of {total}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || offset === 0}
            onClick={() => setOffset(Math.max(0, offset - AUDIT_PAGE_SIZE))}
            className={buttonClass}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || offset + AUDIT_PAGE_SIZE >= total}
            onClick={() => setOffset(offset + AUDIT_PAGE_SIZE)}
            className={buttonClass}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
export default function AdminDashboard() {
  const router = useRouter();

  const [dashboard, setDashboard] =
    useState<AdminDashboardResponse | null>(null);
  const [analytics, setAnalytics] =
    useState<AdminAnalyticsResponse | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  const [addingDoctor, setAddingDoctor] = useState(false);

  const [error, setError] = useState("");
  const [analyticsError, setAnalyticsError] = useState("");
  const [doctorError, setDoctorError] = useState("");
  const [doctorSuccess, setDoctorSuccess] = useState("");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  const [doctorName, setDoctorName] = useState("");
  const [doctorEmail, setDoctorEmail] = useState("");
  const [doctorPassword, setDoctorPassword] = useState("");
  const [doctorSpecialty, setDoctorSpecialty] =
    useState("General Medicine");

  const getToken = useCallback(() => {
    return localStorage.getItem("access_token");
  }, []);

  const handleUnauthorized = useCallback(() => {
    localStorage.removeItem("access_token");
    router.push("/login");
  }, [router]);

  const readResponse = async (response: Response): Promise<unknown> => {
    const text = await response.text();

    if (!text) return {};

    try {
      return JSON.parse(text);
    } catch {
      return { detail: text };
    }
  };

  const getErrorMessage = (data: unknown, fallback: string) => {
    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail?: unknown }).detail;

      if (typeof detail === "string") return detail;

      if (Array.isArray(detail)) {
        return detail
          .map((item) => {
            if (item && typeof item === "object" && "msg" in item) {
              return String((item as { msg: unknown }).msg);
            }

            return String(item);
          })
          .join(", ");
      }
    }

    return fallback;
  };

  const fetchDashboard = useCallback(async () => {
    const token = getToken();

    if (!token) {
      router.push("/login");
      return false;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/admin/dashboard`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await readResponse(response);

      if (response.status === 401 || response.status === 403) {
        handleUnauthorized();
        return false;
      }

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "Unable to load admin dashboard.")
        );
      }

      setDashboard(data as AdminDashboardResponse);
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to ClinicBot."
      );
      return false;
    } finally {
      setLoading(false);
    }
  }, [getToken, handleUnauthorized, router]);

  const fetchAnalytics = useCallback(async () => {
    const token = getToken();

    if (!token) {
      router.push("/login");
      return false;
    }

    setAnalyticsLoading(true);
    setAnalyticsError("");

    try {
      const response = await fetch(`${API_URL}/admin/analytics`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await readResponse(response);

      if (response.status === 401 || response.status === 403) {
        handleUnauthorized();
        return false;
      }

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "Unable to load governance analytics.")
        );
      }

      setAnalytics(data as AdminAnalyticsResponse);
      return true;
    } catch (err) {
      setAnalyticsError(
        err instanceof Error
          ? err.message
          : "Unable to connect to ClinicBot."
      );
      return false;
    } finally {
      setAnalyticsLoading(false);
    }
  }, [getToken, handleUnauthorized, router]);

  const fetchDoctors = useCallback(async () => {
    const token = getToken();

    if (!token) {
      router.push("/login");
      return false;
    }

    setDoctorsLoading(true);
    setDoctorError("");

    try {
      const response = await fetch(`${API_URL}/admin/doctors`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await readResponse(response);

      if (response.status === 401 || response.status === 403) {
        handleUnauthorized();
        return false;
      }

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "Unable to load registered doctors.")
        );
      }

      const result = data as { doctors?: Doctor[] };
      setDoctors(Array.isArray(result.doctors) ? result.doctors : []);
      return true;
    } catch (err) {
      setDoctorError(
        err instanceof Error
          ? err.message
          : "Unable to connect to ClinicBot."
      );
      return false;
    } finally {
      setDoctorsLoading(false);
    }
  }, [getToken, handleUnauthorized, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchDashboard();
      void fetchAnalytics();
      void fetchDoctors();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [fetchDashboard, fetchAnalytics, fetchDoctors]);

  async function handleAddDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setDoctorError("");
    setDoctorSuccess("");

    const token = getToken();

    if (!token) {
      router.push("/login");
      return;
    }

    const name = doctorName.trim();
    const email = doctorEmail.trim().toLowerCase();

    if (!name) {
      setDoctorError("Please enter the doctor's full name.");
      return;
    }

    if (!email.endsWith("@clinicbot.com")) {
      setDoctorError("Doctor email must end with @clinicbot.com.");
      return;
    }

    if (doctorPassword.length < 12) {
      setDoctorError("Password must contain at least 12 characters.");
      return;
    }

    if (!doctorSpecialty.trim()) {
      setDoctorError("Please select a specialty.");
      return;
    }

    setAddingDoctor(true);

    try {
      const response = await fetch(`${API_URL}/admin/doctors`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: name,
          email,
          password: doctorPassword,
          specialty: doctorSpecialty,
        }),
      });

      const data = await readResponse(response);

      if (response.status === 401 || response.status === 403) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "Unable to create doctor account.")
        );
      }

      setDoctorSuccess(`Doctor ${name} was added successfully.`);
      setDoctorName("");
      setDoctorEmail("");
      setDoctorPassword("");
      setDoctorSpecialty("General Medicine");

      await Promise.all([fetchDoctors(), fetchDashboard()]);
    } catch (err) {
      setDoctorError(
        err instanceof Error
          ? err.message
          : "Unable to connect to ClinicBot."
      );
    } finally {
      setAddingDoctor(false);
    }
  }

  function getInitials(name: string) {
    return name
      .split(" ")
      .filter(Boolean)
      .map((word) => word[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }

  function logout() {
    localStorage.removeItem("access_token");
    router.push("/login");
  }

  async function handleRefresh() {
    const results = await Promise.all([
      fetchDashboard(),
      fetchAnalytics(),
      fetchDoctors(),
    ]);

    if (results.every(Boolean)) {
      setShowSuccessToast(true);
      window.setTimeout(() => setShowSuccessToast(false), 3000);
    }
  }

  function scrollToSection(id: string) {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  const adminName = dashboard?.admin.name || "Administrator";
  const adminInitials = getInitials(adminName);

  const statistics = [
    {
      label: "Total Users",
      value: dashboard?.statistics.total_users ?? 0,
      note: "All registered accounts",
      icon: "U",
      iconStyle: "bg-[#EAF3F8] text-[#0B4A68]",
      accent: "border-l-[#0B4A68]",
    },
    {
      label: "Total Patients",
      value: dashboard?.statistics.total_patients ?? 0,
      note: "Registered patient accounts",
      icon: "P",
      iconStyle: "bg-[#E7F7F4] text-[#0F766E]",
      accent: "border-l-[#0F766E]",
    },
    {
      label: "Total Doctors",
      value: dashboard?.statistics.total_doctors ?? 0,
      note: "Authorized doctor accounts",
      icon: "D",
      iconStyle: "bg-[#EAF1FC] text-[#3563A8]",
      accent: "border-l-[#3563A8]",
    },
    {
      label: "Administrators",
      value: dashboard?.statistics.total_admins ?? 0,
      note: "System administrator accounts",
      icon: "A",
      iconStyle: "bg-[#EAF6EE] text-[#23804A]",
      accent: "border-l-[#23804A]",
    },
  ];

  const reviewStatuses = [
    {
      label: "Pending",
      value: analytics?.review_status_counts.pending ?? 0,
      color: "bg-amber-400",
    },
    {
      label: "Reviewed",
      value: analytics?.review_status_counts.reviewed ?? 0,
      color: "bg-blue-500",
    },
    {
      label: "Approved",
      value: analytics?.review_status_counts.approved ?? 0,
      color: "bg-emerald-500",
    },
  ];

  const totalRecentSessions =
    analytics?.recent_activity.reduce(
      (sum, day) => sum + day.sessions,
      0
    ) ?? 0;

  const maxRecentSessions = Math.max(
    1,
    ...(analytics?.recent_activity.map((day) => day.sessions) ?? [])
  );

  return (
    <div className="min-h-screen bg-[#F3F8FB] font-sans text-[#102A43] antialiased">
      {/* Success notification */}
      {showSuccessToast && (
        <div
          role="status"
          className="fixed right-5 top-5 z-[100] flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-5 py-4 text-sm font-semibold text-emerald-700 shadow-xl"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100">
            ✓
          </span>
          Dashboard refreshed successfully.
          <button
            type="button"
            onClick={() => setShowSuccessToast(false)}
            className="ml-2 text-slate-400 hover:text-slate-700"
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[270px] flex-col bg-[#082F49] text-white lg:flex">
        <Link
          href="/"
          aria-label="ClinicBot home"
          className="flex h-[88px] shrink-0 items-center gap-3 border-b border-white/10 px-7"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#2DD4BF] text-xl font-extrabold text-[#082F49] shadow-lg shadow-teal-950/20">
            C
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">ClinicBot</h1>
            <p className="mt-0.5 text-[11px] tracking-wide text-slate-300">
              Clinical Intake Agent
            </p>
          </div>
        </Link>

        <nav className="flex-1 px-4 py-8">
          <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-300">
            Workspace
          </p>

          {[
            ["overview", "Dashboard"],
            ["governance-analytics", "Governance Analytics"],
            ["doctor-management", "Doctor Management"],
            ["registered-doctors", "Doctor Directory"],
            ["account-information", "Account Information"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollToSection(id)}
              className="mt-1 flex w-full items-center rounded-xl px-4 py-3.5 text-left text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              {label}
            </button>
          ))}

          <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9FF5E8]">
                Access Level
              </p>
            </div>
            <p className="mt-3 text-sm font-semibold text-white">
              Administrator
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-300">
              Manage doctor accounts and monitor system statistics.
            </p>
          </div>
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.07] p-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-teal-200/20 bg-[#0F766E] text-xs font-bold text-white">
              {dashboard ? adminInitials : "AD"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {adminName}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-300">
                System Administrator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium text-slate-300 transition hover:bg-red-400/10 hover:text-red-300"
          >
            <span className="text-base">↗</span>
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-[270px]">
        <header className="sticky top-0 z-30 border-b border-[#DCE8EE] bg-white/95 backdrop-blur-xl">
          <div className="flex min-h-[88px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <div className="lg:hidden">
                <Logo size={38} showText={false} />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0F766E]">
                  Administration Portal
                </p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-[#102A43] sm:text-xl">
                  Admin Dashboard
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loading || doctorsLoading || analyticsLoading}
                className="flex items-center gap-2 rounded-xl border border-[#DCE8EE] bg-white px-3 py-2.5 text-xs font-semibold text-[#334E68] shadow-sm transition hover:border-[#0F766E] hover:bg-[#F0FAF8] hover:text-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm"
              >
                <span className="text-base">↻</span>
                <span className="hidden sm:inline">
                  {loading || doctorsLoading || analyticsLoading
                    ? "Refreshing..."
                    : "Refresh"}
                </span>
              </button>

              <div className="hidden h-9 w-px bg-[#DCE8EE] sm:block" />

              <div className="hidden items-center gap-3 sm:flex">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F7F4] text-xs font-bold text-[#0F766E]">
                  {dashboard ? adminInitials : "AD"}
                </div>
                <div className="max-w-[160px]">
                  <p className="truncate text-sm font-semibold text-[#102A43]">
                    {adminName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#8296A8]">
                    Authorized Admin
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="rounded-xl border border-[#DCE8EE] bg-white px-3 py-2.5 text-sm font-semibold text-[#334E68] lg:hidden"
                aria-expanded={mobileMenuOpen}
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? "Close" : "Menu"}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="border-t border-[#DCE8EE] bg-white px-5 py-4 shadow-lg lg:hidden">
              <div className="mb-3 flex items-center gap-3 rounded-xl bg-[#F3F8FB] p-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0F766E] text-xs font-bold text-white">
                  {dashboard ? adminInitials : "AD"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{adminName}</p>
                  <p className="text-xs text-slate-600">
                    System Administrator
                  </p>
                </div>
              </div>

              {[
                ["overview", "Dashboard"],
                ["governance-analytics", "Governance Analytics"],
                ["doctor-management", "Doctor Management"],
                ["registered-doctors", "Doctor Directory"],
                ["account-information", "Account Information"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => scrollToSection(id)}
                  className="block w-full rounded-xl px-4 py-3 text-left text-sm font-semibold text-[#102A43] hover:bg-[#F3F8FB]"
                >
                  {label}
                </button>
              ))}

              <button
                type="button"
                onClick={logout}
                className="mt-2 block w-full rounded-xl px-4 py-3 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                Sign out
              </button>
            </div>
          )}
        </header>

        <main className="mx-auto max-w-[1600px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
          {/* Welcome section */}
          <section id="overview" className="mb-8 scroll-mt-28">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#082F49] via-[#0B4960] to-[#0F766E] p-6 text-white shadow-lg shadow-[#082F49]/10 sm:p-8">
              <div className="pointer-events-none absolute -right-12 -top-24 h-64 w-64 rounded-full border-[35px] border-white/[0.05]" />
              <div className="pointer-events-none absolute -bottom-24 right-40 h-48 w-48 rounded-full bg-[#2DD4BF]/10 blur-2xl" />

              <div className="relative z-10 max-w-2xl">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B8F7EE]">
                    System administration
                  </span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Welcome back, {dashboard?.admin.name || "Administrator"}
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-6 text-slate-200">
                  Manage your healthcare team, oversee registered accounts,
                  and monitor your ClinicBot platform from one place.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToSection("doctor-management")}
                    className="rounded-xl bg-[#2DD4BF] px-5 py-3 text-sm font-bold text-[#082F49] shadow-lg shadow-black/10 transition hover:bg-[#5EEAD4]"
                  >
                    + Add a Doctor
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection("registered-doctors")}
                    className="rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                  >
                    View Doctor Directory
                  </button>
                </div>
              </div>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              <span className="font-bold">!</span>
              <div>
                <strong>Dashboard error:</strong> {error}
                <button
                  type="button"
                  onClick={() => void fetchDashboard()}
                  className="ml-2 font-bold underline"
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {/* Account statistics */}
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0F766E]">
                Platform overview
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#102A43]">
                Account Statistics
              </h2>
            </div>
            <p className="text-xs text-[#8296A8]">
              Live dashboard information
            </p>
          </div>

          {loading && !dashboard ? (
            <div
              className={`${cardClass} mb-8 flex flex-col items-center justify-center p-12`}
            >
              <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#DCE8EE] border-t-[#0F766E]" />
              <p className="mt-4 text-sm font-medium text-[#64748B]">
                Loading administration dashboard...
              </p>
            </div>
          ) : (
            <div className="mb-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statistics.map((stat) => (
                <div
                  key={stat.label}
                  className={`${cardClass} border-l-[4px] ${stat.accent} group p-5 transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-6`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-[#64748B]">
                      {stat.label}
                    </p>
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl text-sm font-extrabold ${stat.iconStyle}`}
                    >
                      {stat.icon}
                    </div>
                  </div>
                  <p className="mt-5 text-3xl font-bold tracking-tight text-[#102A43]">
                    {stat.value.toLocaleString()}
                  </p>
                  <p className="mt-2 text-xs text-[#8296A8]">{stat.note}</p>
                </div>
              ))}
            </div>
          )}

          {/* Governance analytics */}
          <section
            id="governance-analytics"
            className={`${cardClass} mb-8 scroll-mt-28 overflow-hidden`}
          >
            <div className="border-b border-[#E7EEF2] px-5 py-5 sm:px-7">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
                <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#0F766E]">
                  Governance and monitoring
                </p>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#102A43]">
                Intake Analytics
              </h2>
              <p className="mt-1 text-sm text-[#8296A8]">
                Monitor intake activity and clinical summary review progress.
              </p>
            </div>

            {analyticsError && (
              <div
                role="alert"
                className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 sm:m-7"
              >
                {analyticsError}
                <button
                  type="button"
                  onClick={() => void fetchAnalytics()}
                  className="ml-2 font-bold underline"
                >
                  Try again
                </button>
              </div>
            )}

            {analyticsLoading && !analytics ? (
              <div className="flex flex-col items-center justify-center p-12">
                <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#DCE8EE] border-t-[#0F766E]" />
                <p className="mt-3 text-sm text-[#64748B]">
                  Loading intake analytics...
                </p>
              </div>
            ) : analytics ? (
              <div className="grid gap-6 p-5 lg:grid-cols-2 sm:p-7">
                {/* Summary review status */}
                <div className="rounded-2xl border border-[#E7EEF2] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#102A43]">
                        Summary Review Status
                      </h3>
                      <p className="mt-1 text-xs text-[#8296A8]">
                        {analytics.total_summaries.toLocaleString()} summaries
                      </p>
                    </div>
                    <span className="rounded-full bg-[#F3F8FB] px-3 py-1 text-xs font-semibold text-[#64748B]">
                      By status
                    </span>
                  </div>

                  {reviewStatuses.map((item) => {
                    const total = analytics.total_summaries;
                    const width =
                      total > 0
                        ? Math.min((item.value / total) * 100, 100)
                        : 0;

                    return (
                      <div key={item.label} className="mt-5">
                        <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                          <span className="font-semibold text-[#334E68]">
                            {item.label}
                          </span>
                          <span className="font-bold tabular-nums text-[#102A43]">
                            {item.value.toLocaleString()}
                          </span>
                        </div>
                        <div
                          className="h-3 overflow-hidden rounded-full bg-[#EDF2F5]"
                          role="progressbar"
                          aria-label={`${item.label} summaries`}
                          aria-valuemin={0}
                          aria-valuemax={total}
                          aria-valuenow={item.value}
                        >
                          <div
                            className={`h-full rounded-full ${item.color}`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Recent activity */}
                <div className="rounded-2xl border border-[#E7EEF2] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#102A43]">
                        Recent Intake Activity
                      </h3>
                      <p className="mt-1 text-xs text-[#8296A8]">
                        Sessions per day · last 7 days
                      </p>
                    </div>
                    <span className="rounded-full bg-[#E7F7F4] px-3 py-1 text-xs font-semibold text-[#0F766E]">
                      {totalRecentSessions.toLocaleString()} sessions
                    </span>
                  </div>

                  <div className="mt-6 grid grid-cols-7 items-end gap-2 sm:gap-3">
                    {analytics.recent_activity.map((day) => {
                      const barHeight =
                        day.sessions > 0
                          ? Math.max(
                              8,
                              (day.sessions / maxRecentSessions) * 150
                            )
                          : 2;

                      return (
                        <div
                          key={day.date}
                          className="flex min-w-0 flex-col items-center"
                        >
                          <span className="mb-2 text-[10px] font-bold tabular-nums text-[#334E68] sm:text-xs">
                            {day.sessions}
                          </span>
                          <div className="flex h-[150px] w-full items-end justify-center">
                            <div
                              className={`w-full max-w-10 rounded-t-lg ${
                                day.sessions > 0
                                  ? "bg-[#0F766E]"
                                  : "bg-[#DCE8EE]"
                              }`}
                              style={{ height: `${barHeight}px` }}
                              title={`${day.date}: ${day.sessions} sessions`}
                            />
                          </div>
                          <span className="mt-3 text-[10px] font-medium text-[#8296A8] sm:text-xs">
                            {new Date(`${day.date}T12:00:00`).toLocaleDateString(
                              "en",
                              { day: "numeric", month: "short" }
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Total sessions */}
                <div className="rounded-2xl border border-[#D6E4F5] bg-[#F5F9FE] p-5 lg:col-span-2">
                  <p className="text-xs font-semibold text-[#3563A8]">
                    Total Intake Sessions
                  </p>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-[#102A43]">
                    {analytics.total_sessions.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Sessions recorded for this clinic.
                  </p>
                </div>
              </div>
            ) : !analyticsError ? (
              <p className="p-7 text-sm text-[#8296A8]">
                Analytics are not available yet.
              </p>
            ) : null}
          </section>

          {/* Add Doctor */}
          <section
            id="doctor-management"
            className={`${cardClass} mb-8 scroll-mt-28 overflow-hidden`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7EEF2] px-5 py-5 sm:px-7">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
                  <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#0F766E]">
                    Healthcare team
                  </p>
                </div>
                <h2 className="mt-2 text-lg font-bold text-[#102A43]">
                  Add a Doctor
                </h2>
                <p className="mt-1 text-sm text-[#8296A8]">
                  Create a new doctor account and assign a medical specialty.
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F7F4] text-xl font-bold text-[#0F766E]">
                +
              </div>
            </div>

            <form
              onSubmit={handleAddDoctor}
              className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7"
            >
              <div>
                <label
                  htmlFor="doctorName"
                  className="mb-2 block text-sm font-semibold text-[#334E68]"
                >
                  Full name <span className="ml-1 text-red-500">*</span>
                </label>
                <input
                  id="doctorName"
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="Dr. Ayesha Malik"
                  required
                  maxLength={100}
                  autoComplete="name"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="doctorEmail"
                  className="mb-2 block text-sm font-semibold text-[#334E68]"
                >
                  Doctor email <span className="ml-1 text-red-500">*</span>
                </label>
                <input
                  id="doctorEmail"
                  type="email"
                  value={doctorEmail}
                  onChange={(e) => setDoctorEmail(e.target.value)}
                  placeholder="doctor@clinicbot.com"
                  required
                  autoComplete="email"
                  className={inputClass}
                />
                <p className="mt-2 text-xs text-[#8296A8]">
                  Email must end with @clinicbot.com
                </p>
              </div>

              <div>
                <label
                  htmlFor="doctorPassword"
                  className="mb-2 block text-sm font-semibold text-[#334E68]"
                >
                  Initial password <span className="ml-1 text-red-500">*</span>
                </label>
                <input
                  id="doctorPassword"
                  type="password"
                  value={doctorPassword}
                  onChange={(e) => setDoctorPassword(e.target.value)}
                  placeholder="At least 12 characters"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  className={inputClass}
                />
                <p className="mt-2 text-xs text-[#8296A8]">
                  Password must contain at least 12 characters.
                </p>
              </div>

              <div>
                <label
                  htmlFor="doctorSpecialty"
                  className="mb-2 block text-sm font-semibold text-[#334E68]"
                >
                  Medical specialty <span className="ml-1 text-red-500">*</span>
                </label>
                <select
                  id="doctorSpecialty"
                  value={doctorSpecialty}
                  onChange={(e) => setDoctorSpecialty(e.target.value)}
                  required
                  className={inputClass}
                >
                  {SPECIALTIES.map((specialty) => (
                    <option key={specialty} value={specialty}>
                      {specialty}
                    </option>
                  ))}
                </select>
              </div>

              {doctorError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 sm:col-span-2"
                >
                  <span className="font-bold">!</span>
                  <span>{doctorError}</span>
                </div>
              )}

              {doctorSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 sm:col-span-2"
                >
                  <span className="font-bold">✓</span>
                  <span>{doctorSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 border-t border-[#E7EEF2] pt-5 sm:col-span-2">
                <button
                  type="submit"
                  disabled={addingDoctor}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-6 py-3 text-sm font-bold text-white shadow-md shadow-teal-900/10 transition hover:bg-[#0B625B] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {addingDoctor ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      Creating account...
                    </>
                  ) : (
                    <>
                      <span className="text-lg leading-none">+</span>
                      Add Doctor
                    </>
                  )}
                </button>
                <p className="text-xs text-[#8296A8]">
                  Fields marked with * are required.
                </p>
              </div>
            </form>
          </section>

          {/* Registered Doctors */}
          <section
            id="registered-doctors"
            className={`${cardClass} mb-8 scroll-mt-28 overflow-hidden`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7EEF2] px-5 py-5 sm:px-7">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#3563A8]" />
                  <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#3563A8]">
                    Account directory
                  </p>
                </div>
                <h2 className="mt-2 text-lg font-bold text-[#102A43]">
                  Registered Doctors
                </h2>
                <p className="mt-1 text-sm text-[#8296A8]">
                  {doctors.length} doctor account(s) registered in ClinicBot
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchDoctors()}
                disabled={doctorsLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8EE] bg-white px-4 py-2.5 text-sm font-semibold text-[#334E68] transition hover:border-[#0F766E] hover:bg-[#F0FAF8] hover:text-[#0F766E] disabled:opacity-50"
              >
                <span className="text-base">↻</span>
                {doctorsLoading ? "Loading..." : "Refresh List"}
              </button>
            </div>

            {doctorError && !doctorSuccess && (
              <div
                role="alert"
                className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:mx-7"
              >
                {doctorError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead className="bg-[#F5F9FB]">
                  <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8296A8]">
                    <th className="px-5 py-4 sm:px-7">Doctor</th>
                    <th className="px-5 py-4">Email Address</th>
                    <th className="px-5 py-4">Specialty</th>
                    <th className="px-5 py-4">Doctor ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F5]">
                  {doctors.map((doctor) => (
                    <tr
                      key={doctor.id}
                      className="transition hover:bg-[#F7FBFC]"
                    >
                      <td className="px-5 py-4 sm:px-7">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F7F4] text-xs font-bold text-[#0F766E]">
                            {getInitials(doctor.full_name)}
                          </div>
                          <div>
                            <p className="font-semibold text-[#102A43]">
                              {doctor.full_name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#8296A8]">
                              {doctor.role || "Doctor"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-[#334E68]">
                        {doctor.email}
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex rounded-full border border-[#BCE8DE] bg-[#EAF8F4] px-3 py-1.5 text-xs font-semibold text-[#0F766E]">
                          {doctor.specialty || "Not assigned"}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span className="rounded-lg bg-[#F3F8FB] px-2.5 py-1.5 text-xs font-semibold text-[#64748B]">
                          #{doctor.id}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {doctorsLoading && doctors.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center">
                        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#DCE8EE] border-t-[#0F766E]" />
                        <p className="mt-3 text-sm text-[#8296A8]">
                          Loading registered doctors...
                        </p>
                      </td>
                    </tr>
                  )}

                  {!doctorsLoading && doctors.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-14 text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F8FB] text-xl text-[#8296A8]">
                          +
                        </div>
                        <p className="mt-3 text-sm font-semibold text-[#334E68]">
                          No doctors found
                        </p>
                        <p className="mt-1 text-xs text-[#8296A8]">
                          Add your first doctor using the form above.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7EEF2] bg-[#FAFCFD] px-5 py-4 sm:px-7">
              <p className="text-xs text-[#8296A8]">
                Showing {doctors.length} registered doctor(s)
              </p>
              <p className="text-xs font-medium text-[#64748B]">
                ClinicBot Account Directory
              </p>
            </div>
          </section>

          {/* Administrator account information */}
          <section
            id="account-information"
            className={`${cardClass} mb-8 scroll-mt-28 overflow-hidden`}
          >
            <div className="border-b border-[#E7EEF2] px-5 py-5 sm:px-7">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
                <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#0F766E]">
                  Administrator account
                </p>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#102A43]">
                Account Information
              </h2>
              <p className="mt-1 text-sm text-[#8296A8]">
                Details of the currently authenticated administrator.
              </p>
            </div>

            <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#E7EEF2] bg-[#F7FAFC] p-5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8296A8]">
                  Full Name
                </p>
                <p className="mt-3 break-words text-sm font-bold text-[#102A43]">
                  {dashboard?.admin.name || "Not available"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E7EEF2] bg-[#F7FAFC] p-5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8296A8]">
                  Email Address
                </p>
                <p className="mt-3 break-all text-sm font-bold text-[#102A43]">
                  {dashboard?.admin.email || "Not available"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E7EEF2] bg-[#F7FAFC] p-5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8296A8]">
                  Administrator ID
                </p>
                <p className="mt-3 text-sm font-bold text-[#102A43]">
                  {dashboard?.admin.id ?? "—"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#BCE8DE] bg-[#EAF8F4] p-5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                  Access Role
                </p>
                <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold capitalize text-[#0F766E]">
                  <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
                  {dashboard?.admin.role || "admin"}
                </div>
              </div>
            </div>
          </section>

          {/* System overview */}
          <section className={`${cardClass} mb-8 overflow-hidden`}>
            <div className="border-b border-[#E7EEF2] px-5 py-5 sm:px-7">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#3563A8]" />
                <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#3563A8]">
                  Platform overview
                </p>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#102A43]">
                ClinicBot Administration
              </h2>
              <p className="mt-1 text-sm text-[#8296A8]">
                Overview of the different user roles in the system.
              </p>
            </div>

            <div className="grid gap-4 p-5 md:grid-cols-3 sm:p-7">
              <div className="rounded-2xl border border-[#CBEAE4] bg-gradient-to-br from-[#F0FAF8] to-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D8F2EB] text-sm font-extrabold text-[#0F766E]">
                  P
                </div>
                <p className="mt-4 text-sm font-bold text-[#0F766E]">
                  Patient Access
                </p>
                <p className="mt-2 text-xs leading-6 text-[#64748B]">
                  Patients can register, authenticate, and complete
                  pre-consultation intake sessions.
                </p>
              </div>

              <div className="rounded-2xl border border-[#D6E4F5] bg-gradient-to-br from-[#F1F6FC] to-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E1ECFA] text-sm font-extrabold text-[#3563A8]">
                  D
                </div>
                <p className="mt-4 text-sm font-bold text-[#3563A8]">
                  Doctor Access
                </p>
                <p className="mt-2 text-xs leading-6 text-[#64748B]">
                  Doctors can review patient intake information and
                  AI-assisted clinical summaries.
                </p>
              </div>

              <div className="rounded-2xl border border-[#D1EBDD] bg-gradient-to-br from-[#F0F9F3] to-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DFF2E5] text-sm font-extrabold text-[#23804A]">
                  A
                </div>
                <p className="mt-4 text-sm font-bold text-[#23804A]">
                  Administrator Access
                </p>
                <p className="mt-2 text-xs leading-6 text-[#64748B]">
                  Administrators manage doctor accounts and monitor
                  system-level account statistics.
                </p>
              </div>
            </div>
          </section>

          <AuditLogCard />

          <footer className="border-t border-[#DCE8EE] py-6 text-center">
            <p className="text-xs font-semibold text-[#64748B]">
              ClinicBot <span className="mx-1 text-[#0F766E]">·</span>
              Administration Portal
            </p>
            <p className="mt-1.5 text-[11px] text-[#94A3B8]">
              Protected administrator workspace.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}