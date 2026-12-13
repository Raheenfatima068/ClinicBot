
"use client";
import Logo from "@/components/Logo";
import PrescriptionForm from "@/components/PrescriptionForm";
import PatientHistoryDrawer from "@/components/PatientHistoryDrawer";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ChangeEvent,
} from "react";
import { useRouter } from "next/navigation";
type ClinicalFinding = {
  point: string;
  severity: "mild" | "moderate" | "severe" | "unknown";
  red_flag: boolean;
  evidence: string;
  source_question: string;
};

type ClinicalRedFlag = {
  description: string;
  evidence: string;
  source_question: string;
};

type StructuredSOAP = {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
};

type StructuredClinicalData = {
  overall_severity: "mild" | "moderate" | "severe" | "unknown";
  red_flags: ClinicalRedFlag[];
  findings: ClinicalFinding[];
  soap: StructuredSOAP;
};

type ClinicalSummary = {
  summary_id: number;
  summary: string;
  structured_data?: StructuredClinicalData | null;
  review_status: string;
  doctor_notes: string | null;
  created_at: string;
  updated_at: string;
  ai_generated?: boolean;
  fallback_used?: boolean;
};

type Patient = {
  patient_id: number;
  user_id: number;
  full_name: string;
  email: string;
  age: number | null;
  gender: string | null;
  phone: string | null;
  preferred_language: string | null;
};

type IntakeSession = {
  session_id: number;
  status: string;
  chief_complaint: string | null;
  symptom_duration: string | null;
  created_at: string;
};

type Symptom = {
  id: number;
  name: string;
  severity: string | null;
  duration: string | null;
};

type MedicalHistory = {
  id: number;
  condition: string;
  details: string | null;
};

type Medication = {
  id: number;
  name: string;
  dosage: string | null;
  frequency: string | null;
};

type Allergy = {
  id: number;
  allergen: string;
  reaction: string | null;
};

type Session = {
  patient: Patient;
  intake_session: IntakeSession;
  symptoms: Symptom[];
  medical_history: MedicalHistory[];
  medications: Medication[];
  allergies: Allergy[];
  clinical_summary: ClinicalSummary | null;
  red_flag_info?: { has_red_flag: boolean; flags: string[] };
};

type DashboardResponse = {
  message: string;
  doctor: { id: number; name: string; role: string };
  statistics: {
    total_sessions: number;
    pending_reviews: number;
    reviewed_summaries: number;
    approved_summaries: number;
  };
  total_sessions: number;
  filter: {
    review_status: string | null;
    search: string | null;
  };
  sessions: Session[];
};

type IntakeQRResponse = {
  session_id: number;
  qr_code: string;
  expires_at: string;
  expires_in_minutes: number;
};

type SoapSection = {
  title: string;
  description: string;
  content: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";
const THEME_CHANGE_EVENT = "clinicbot-theme-change";

function subscribeToTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_CHANGE_EVENT, callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

function getThemeSnapshot() {
  return localStorage.getItem("clinicbot_theme") === "dark";
}

function getServerThemeSnapshot() {
  return false;
}

const NAV_ITEMS = [
  { label: "Dashboard", value: "", icon: "⌂" },
  { label: "Pending Reviews", value: "pending", icon: "◷" },
  { label: "Reviewed", value: "reviewed", icon: "✓" },
  { label: "Approved", value: "approved", icon: "✚" },
];

export default function DoctorDashboard() {
  const router = useRouter();

  const [dashboard, setDashboard] =
    useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");

  const [selectedSession, setSelectedSession] =
    useState<Session | null>(null);
  const [selectedPatient, setSelectedPatient] =
    useState<Patient | null>(null);

  const [qrData, setQrData] =
    useState<IntakeQRResponse | null>(null);
  const [qrLoadingSessionId, setQrLoadingSessionId] =
    useState<number | null>(null);
  const [qrError, setQrError] = useState("");

  const [pdfLoadingSessionId, setPdfLoadingSessionId] =
    useState<number | null>(null);
  const [pdfError, setPdfError] = useState("");

  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewStatusValue, setReviewStatusValue] =
    useState("reviewed");
  const [savingReview, setSavingReview] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  const darkMode = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  const toggleTheme = () => {
    const nextTheme = !darkMode;

    localStorage.setItem(
      "clinicbot_theme",
      nextTheme ? "dark" : "light"
    );

    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  // DASHBOARD API

  const fetchDashboard = useCallback(
    async (searchValue: string, statusValue: string) => {
      const token = localStorage.getItem("access_token");

      if (!token) {
        router.push("/login");
        return;
      }

      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams();

        if (searchValue.trim()) {
          params.set("search", searchValue.trim());
        }

        if (statusValue) {
          params.set("review_status", statusValue);
        }

        const queryString = params.toString();

        const response = await fetch(
          `${API_URL}/doctor/dashboard${
            queryString ? `?${queryString}` : ""
          }`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (response.status === 401 || response.status === 403) {
          localStorage.removeItem("access_token");
          router.push("/login");
          return;
        }

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            data?.detail || "Unable to load doctor dashboard."
          );
        }

        if (!data || !Array.isArray(data.sessions)) {
          throw new Error("The dashboard returned an invalid response.");
        }

        setDashboard(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to connect to ClinicBot."
        );
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchDashboard("", "");
    }, 0);

    return () => window.clearTimeout(timer);
  }, [fetchDashboard]);

  // QR CODE

  async function generatePatientQR(sessionId: number) {
    const token = localStorage.getItem("access_token");

    if (!token) {
      router.push("/login");
      return;
    }

    setQrLoadingSessionId(sessionId);
    setQrError("");
    setQrData(null);

    try {
      const response = await fetch(
        `${API_URL}/intake/sessions/${sessionId}/qr`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json().catch(() => null);

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("access_token");
        router.push("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(
          data?.detail || "Unable to generate QR code."
        );
      }

      if (
        !data ||
        typeof data.qr_code !== "string" ||
        !data.qr_code.startsWith("data:image/png;base64,")
      ) {
        throw new Error("Invalid QR code image received from server.");
      }

      setQrData({
        session_id: data.session_id,
        qr_code: data.qr_code,
        expires_at: data.expires_at,
        expires_in_minutes: data.expires_in_minutes,
      });
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : "Unable to generate QR code."
      );
    } finally {
      setQrLoadingSessionId(null);
    }
  }

  // EXPORT APPROVED CLINICAL SUMMARY AS PDF

  async function exportSessionPDF(sessionId: number) {
    const token = localStorage.getItem("access_token");

    if (!token) {
      router.push("/login");
      return;
    }

    setPdfLoadingSessionId(sessionId);
    setPdfError("");

    try {
      const response = await fetch(
        `${API_URL}/doctor/sessions/${sessionId}/pdf`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("access_token");
        router.push("/login");
        return;
      }

      if (!response.ok) {
        const contentType = response.headers.get("content-type") || "";
        let message = "Unable to export the clinical summary PDF.";

        if (contentType.includes("application/json")) {
          const data = await response.json().catch(() => null);
          message = data?.detail || message;
        } else {
          const text = await response.text().catch(() => "");
          if (text.trim()) message = text;
        }

        throw new Error(message);
      }

      const pdfBlob = await response.blob();

      if (!pdfBlob.size) {
        throw new Error("The server returned an empty PDF file.");
      }

      const downloadUrl = window.URL.createObjectURL(pdfBlob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = `clinicbot-session-${sessionId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : "Unable to export the clinical summary PDF."
      );
    } finally {
      setPdfLoadingSessionId(null);
    }
  }

  // SEARCH AND FILTERS

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    fetchDashboard(search, reviewStatus);
  }

  function handleStatusChange(
    event: ChangeEvent<HTMLSelectElement>
  ) {
    const value = event.target.value;
    setReviewStatus(value);
    fetchDashboard(search, value);
  }

  function changeNavigationStatus(status: string) {
    setReviewStatus(status);
    fetchDashboard(search, status);
    setMobileMenuOpen(false);
  }

  // MODALS

  function openSession(session: Session) {
    setSelectedSession(session);
    setReviewNotes(session.clinical_summary?.doctor_notes || "");
    setReviewStatusValue(
      session.clinical_summary?.review_status || "reviewed"
    );
    setReviewMessage("");
  }

  function closeSession() {
    setSelectedSession(null);
    setReviewMessage("");
    setReviewNotes("");
    setReviewStatusValue("reviewed");
  }

  function openPatientHistory(patient: Patient) {
    setSelectedPatient(patient);
  }

  function closePatientHistory() {
    setSelectedPatient(null);
  }

  // SAVE REVIEW

  async function saveReview() {
    if (!selectedSession?.clinical_summary) {
      setReviewMessage(
        "No clinical summary is available to review."
      );
      return;
    }

    const token = localStorage.getItem("access_token");

    if (!token) {
      router.push("/login");
      return;
    }

    setSavingReview(true);
    setReviewMessage("");

    try {
      const sessionId =
        selectedSession.intake_session.session_id;

      const response = await fetch(
        `${API_URL}/doctor/sessions/${sessionId}/review`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            review_status: reviewStatusValue,
            doctor_notes: reviewNotes.trim() || null,
          }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.detail || "Unable to save clinical review."
        );
      }

      setSelectedSession((current) => {
        if (!current?.clinical_summary) return current;

        return {
          ...current,
          clinical_summary: {
            ...current.clinical_summary,
            review_status: reviewStatusValue,
            doctor_notes: reviewNotes.trim() || null,
            updated_at: new Date().toISOString(),
          },
        };
      });

      setReviewMessage("Clinical summary updated successfully.");
      setShowSuccessToast(true);

      await fetchDashboard(search, reviewStatus);
    } catch (err) {
      setReviewMessage(
        err instanceof Error
          ? err.message
          : "Unable to save clinical review."
      );
    } finally {
      setSavingReview(false);
    }
  }

  // LOGOUT

  function logout() {
    localStorage.removeItem("access_token");
    router.push("/login");
  }

  // HELPERS

  function getStatusStyle(status?: string) {
    switch (status?.toLowerCase()) {
      case "approved":
        return darkMode
          ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-700";
      case "reviewed":
        return darkMode
          ? "border-sky-800 bg-sky-950/60 text-sky-300"
          : "border-sky-200 bg-sky-50 text-sky-700";
      case "pending":
        return darkMode
          ? "border-amber-800 bg-amber-950/60 text-amber-300"
          : "border-amber-200 bg-amber-50 text-amber-700";
      default:
        return darkMode
          ? "border-slate-700 bg-slate-800 text-slate-300"
          : "border-slate-200 bg-slate-100 text-slate-600";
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

  function formatDate(date: string) {
    if (!date) return "Date unavailable";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return date;

    return parsedDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function getCommonComplaints(items: Session[]) {
    const counts: Record<string, number> = {};

    items.forEach((session) => {
      const complaint =
        session.intake_session.chief_complaint?.trim();

      if (!complaint) return;

      const normalized =
        complaint.charAt(0).toUpperCase() + complaint.slice(1);

      counts[normalized] = (counts[normalized] || 0) + 1;
    });

    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }

  function getReviewActivity(items: Session[]) {
    return items
      .filter((session) => session.clinical_summary)
      .sort((a, b) => {
        const dateA = new Date(
          a.clinical_summary?.updated_at || ""
        ).getTime();

        const dateB = new Date(
          b.clinical_summary?.updated_at || ""
        ).getTime();

        return dateB - dateA;
      })
      .slice(0, 5);
  }

  // SOAP SUMMARY PARSER

  function parseSoapSummary(summary: string): SoapSection[] {
    const normalized = summary.replace(/\r\n/g, "\n");

    const definitions = [
      {
        title: "Subjective",
        description: "Patient-reported symptoms, concerns and history.",
        names: ["Subjective", "S"],
      },
      {
        title: "Objective",
        description: "Available objective or documented clinical information.",
        names: ["Objective", "O"],
      },
      {
        title: "Assessment",
        description: "Clinical assessment for professional review.",
        names: ["Assessment", "A"],
      },
      {
        title: "Plan",
        description: "Documented next steps or considerations for professional review.",
        names: ["Plan", "P"],
      },
    ];

    const sections: SoapSection[] = [];
    let currentSection: SoapSection | null = null;

    for (const line of normalized.split("\n")) {
      const trimmed = line.trim();

      const matchedDefinition = definitions.find((definition) =>
        definition.names.some((name) => {
          const escaped = name.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
          );

          return new RegExp(
            `^${escaped}(?:\\s*[-:.]\\s*|\\s*$)`,
            "i"
          ).test(trimmed);
        })
      );

      if (matchedDefinition) {
        currentSection = {
          title: matchedDefinition.title,
          description: matchedDefinition.description,
          content: "",
        };

        sections.push(currentSection);

        const headingMatch = trimmed.match(
          /^(?:Subjective|Objective|Assessment|Plan|S|O|A|P)\s*[-:.]\s*(.*)$/i
        );

        if (headingMatch?.[1]) {
          currentSection.content = headingMatch[1].trim();
        }

        continue;
      }

      if (currentSection) {
        currentSection.content +=
          (currentSection.content ? "\n" : "") + line;
      }
    }

    const validSections = sections
      .map((section) => ({
        ...section,
        content: section.content.trim(),
      }))
      .filter((section) => section.content.length > 0);

    if (validSections.length === 0) {
      return [
        {
          title: "Clinical Summary",
          description: "Clinical documentation for professional review.",
          content: normalized.trim(),
        },
      ];
    }

    return validSections;
  }

  // DERIVED DATA

  const sessions = dashboard?.sessions ?? [];
  const commonComplaints = getCommonComplaints(sessions);
  const reviewActivity = getReviewActivity(sessions);

  const maxComplaintCount = Math.max(
    1,
    commonComplaints[0]?.[1] ?? 1
  );

  const selectedSummary =
    selectedSession?.clinical_summary ?? null;

  const isFallbackSummary =
    selectedSummary?.fallback_used === true ||
    selectedSummary?.ai_generated === false ||
    selectedSummary?.summary?.includes(
      "AI SUMMARY UNAVAILABLE — FALLBACK DRAFT"
    ) === true;

  const structuredData = selectedSummary?.structured_data ?? null;
  const generationLabel = isFallbackSummary
    ? "Fallback draft — AI unavailable"
    : selectedSummary?.ai_generated === true || structuredData !== null
      ? "AI-generated structured summary"
      : "Generation source not confirmed";

  function formatSourceQuestion(value: string) {
    return value.replaceAll("_", " ").replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );
  }

  function severityClasses(value: string) {
    switch (value.toLowerCase()) {
      case "severe":
        return "border-red-200 bg-red-50 text-red-700";
      case "moderate":
        return "border-amber-200 bg-amber-50 text-amber-700";
      case "mild":
        return "border-emerald-200 bg-emerald-50 text-emerald-700";
      default:
        return darkMode
          ? "border-slate-600 bg-slate-800 text-slate-300"
          : "border-slate-200 bg-slate-50 text-slate-600";
    }
  }

  const patientSessions = selectedPatient
    ? sessions.filter(
        (session) =>
          session.patient.patient_id === selectedPatient.patient_id
      )
    : [];

  const statistics = dashboard?.statistics;

  const statCards = [
    {
      label: "Total Sessions",
      value: statistics?.total_sessions ?? dashboard?.total_sessions ?? 0,
      description: "Patient intake sessions",
      icon: "▣",
      iconStyle: "bg-sky-50 text-sky-700",
      accent: "bg-sky-500",
    },
    {
      label: "Pending Reviews",
      value: statistics?.pending_reviews ?? 0,
      description: "Awaiting doctor review",
      icon: "◷",
      iconStyle: "bg-amber-50 text-amber-700",
      accent: "bg-amber-500",
    },
    {
      label: "Reviewed Summaries",
      value: statistics?.reviewed_summaries ?? 0,
      description: "Clinically reviewed",
      icon: "✓",
      iconStyle: "bg-sky-50 text-sky-700",
      accent: "bg-sky-500",
    },
    {
      label: "Approved Summaries",
      value: statistics?.approved_summaries ?? 0,
      description: "Approved clinical records",
      icon: "✚",
      iconStyle: "bg-emerald-50 text-emerald-700",
      accent: "bg-emerald-500",
    },
  ];

  // THEME CLASSES

  const pageBg = darkMode ? "bg-[#0B1729]" : "bg-[#E8F6FD]";
  const surface = darkMode
    ? "border-slate-700/80 bg-[#13243A]"
    : "border-[#D6E8F4] bg-white";
  const mutedSurface = darkMode ? "bg-[#1A3048]" : "bg-[#EEF6FC]";
  const headingText = darkMode ? "text-white" : "text-[#0C3B5A]";
  const bodyText = darkMode ? "text-slate-200" : "text-[#29465D]";
  const mutedText = darkMode ? "text-slate-400" : "text-[#71869A]";
  const inputStyle = darkMode
    ? "border-slate-700 bg-[#0E1C30] text-white placeholder:text-slate-500"
    : "border-[#DCE8EF] bg-[#F7FAFC] text-[#0C3B5A] placeholder:text-[#94A8B8]";

  const divider = darkMode ? "border-slate-700" : "border-[#E5EDF2]";

  const cardShadow = darkMode
    ? "shadow-[0_8px_28px_rgba(0,0,0,0.12)]"
    : "shadow-[0_5px_24px_rgba(20,60,90,0.045)]";

  // UI

  return (
    <div
      className={`min-h-screen font-sans text-[15px] antialiased transition-colors duration-300 ${pageBg} ${
        darkMode ? "text-slate-100" : "text-[#29465D]"
      }`}
      style={{
        fontFamily: "inherit",
      }}
    >
      {/* SUCCESS TOAST */}

      {showSuccessToast && (
        <div
          className="fixed right-4 top-4 z-[100] w-[calc(100%-2rem)] max-w-sm sm:right-6 sm:top-6"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xl">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-lg font-bold text-emerald-700">
              ✓
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">
                Review saved
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Clinical summary updated successfully.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSuccessToast(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* SIDEBAR */}

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[300px] flex-col border-r border-[#183B59] bg-[#0C3B5A] lg:flex">
        <div className="flex h-[88px] items-center border-b border-white/10 px-6">
          <Logo size={46} light subtitle="CLINICAL INTAKE AGENT" />
        </div>

        <div className="px-5 pt-8">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7F9BB1]">
            Workspace
          </p>

          <nav className="space-y-2" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => changeNavigationStatus(item.value)}
                className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-xl px-3 py-3.5 text-left text-[13px] font-semibold transition-all duration-200 ${
                  reviewStatus === item.value
                    ? "bg-[#0E8192] text-white shadow-lg shadow-[#061B30]/30"
                    : "text-[#B4C7D6] hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {reviewStatus === item.value && (
                  <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#75F0E6]" />
                )}
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg transition ${
                    reviewStatus === item.value
                      ? "bg-white/15 text-white"
                      : "bg-white/[0.07] text-[#8EB8C9] group-hover:bg-white/10"
                  }`}
                >
                  {item.icon}
                </span>
                {item.label}
                {reviewStatus === item.value && (
                  <span className="ml-auto h-2 w-2 rounded-full bg-[#8AF2E6]" />
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-auto border-t border-white/10 p-4">
          <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#6DE0D8] bg-[#DDF9F6] text-xs font-bold text-[#075B68]">
                {dashboard ? getInitials(dashboard.doctor.name) : "DR"}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {dashboard?.doctor.name || "Doctor"}
                </p>
                <p className="mt-0.5 text-xs text-[#91AFC2]">
                  Authorized Doctor
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="mb-2 flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 px-3.5 py-3 text-[13px] font-medium text-[#D1E0EA] transition hover:border-[#39BFC0]/50 hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-3">
              <span className="text-lg text-[#7BDDD7]">
                {darkMode ? "☀" : "☾"}
              </span>
              {darkMode ? "Light appearance" : "Dark appearance"}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6DD5D0]">
              {darkMode ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-[13px] font-medium text-[#B4C7D6] transition hover:bg-red-500/10 hover:text-red-300"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.07] text-lg">
              ↗
            </span>
            Sign out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <div className="lg:pl-[300px]">
        {/* HEADER */}

        <header
          className={`sticky top-0 z-20 border-b backdrop-blur-xl ${
            darkMode
              ? "border-slate-700/80 bg-[#102239]/95"
              : "border-[#E1EBF1]/90 bg-white/90"
          }`}
        >
          <div className="flex min-h-[88px] items-center justify-between gap-4 px-5 py-4 sm:px-8 xl:px-10">
            <div className="min-w-0">
              <p className={`text-[12px] font-medium ${mutedText}`}>
                Welcome back, Doctor
              </p>
              <h2 className={`mt-1 text-[21px] font-bold tracking-tight sm:text-[25px] ${headingText}`}>
                Good to see you,{" "}
                <span className="text-[#0369A1]">
                  {dashboard?.doctor.name || "Doctor"}
                </span>
              </h2>
              <p className={`mt-1 hidden text-[13px] sm:block ${mutedText}`}>
                Your clinical workspace and patient overview.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((current) => !current)}
                className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg lg:hidden ${surface} ${bodyText}`}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
              >
                ☰
              </button>

              <button
                type="button"
                onClick={() => fetchDashboard(search, reviewStatus)}
                className={`hidden items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-semibold transition hover:border-[#0284C7] hover:text-[#0369A1] sm:flex ${surface} ${bodyText}`}
              >
                <span className="text-base">↻</span>
                Refresh
              </button>

              <div className={`hidden h-9 w-px sm:block ${darkMode ? "bg-slate-700" : "bg-[#E2EBF0]"}`} />

              <div className="hidden items-center gap-3 sm:flex">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#0C3B5A] to-[#0369A1] text-xs font-bold text-white ring-4 ring-[#DDF5F4]">
                  {dashboard ? getInitials(dashboard.doctor.name) : "DR"}
                </div>
                <div>
                  <p className={`text-[13px] font-semibold ${headingText}`}>
                    {dashboard?.doctor.name || "Doctor"}
                  </p>
                  <p className={`mt-0.5 text-[11px] ${mutedText}`}>
                    Medical professional
                  </p>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* MOBILE NAVIGATION */}

        {mobileMenuOpen && (
          <div className={`border-b px-5 py-4 shadow-lg lg:hidden ${surface}`}>
            <nav aria-label="Mobile navigation" className="space-y-2">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => changeNavigationStatus(item.value)}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[13px] font-semibold transition ${
                    reviewStatus === item.value
                      ? "bg-[#E6F7F7] text-[#0369A1]"
                      : `${bodyText} hover:bg-[#EFF8FA] hover:text-[#0369A1]`
                  }`}
                >
                  <span className="text-lg">{item.icon}</span>
                  {item.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => fetchDashboard(search, reviewStatus)}
                className={`w-full rounded-xl px-4 py-3 text-left text-[13px] font-semibold ${bodyText}`}
              >
                ↻ Refresh Dashboard
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className={`w-full rounded-xl px-4 py-3 text-left text-[13px] font-semibold ${bodyText}`}
              >
                {darkMode ? "☀ Switch to Light Mode" : "☾ Switch to Dark Mode"}
              </button>

              <button
                type="button"
                onClick={logout}
                className="w-full rounded-xl px-4 py-3 text-left text-[13px] font-semibold text-red-600 hover:bg-red-50"
              >
                ↗ Sign out
              </button>
            </nav>
          </div>
        )}

        {/* DASHBOARD BODY */}

        <main className="w-full max-w-none px-5 py-7 sm:px-8 sm:py-9 xl:px-12">
          {/* ERROR */}

          {error && (
            <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] font-medium text-red-700">
                {error}
              </p>
              <button
                type="button"
                onClick={() => fetchDashboard(search, reviewStatus)}
                className="text-left text-[13px] font-bold text-red-700 underline"
              >
                Try again
              </button>
            </div>
          )}

          {/* PAGE INTRODUCTION */}

          <section className="mb-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#BDE8E7] bg-[#DCEFFA] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0369A1]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0CA6A8]" />
                  Clinical workspace
                </div>
                <h2 className={`text-[25px] font-bold tracking-tight sm:text-[29px] ${headingText}`}>
                  Dashboard Overview
                </h2>
                <p className={`mt-1.5 text-[13px] ${mutedText}`}>
                  Monitor patient intake, review clinical summaries, and manage your workflow.
                </p>
              </div>

              <p className={`text-[12px] ${mutedText}`}>
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            </div>
          </section>

          {/* STATISTICS */}

          <section className="mb-8">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className={`text-[16px] font-bold ${headingText}`}>
                  Practice at a glance
                </h3>
                <p className={`mt-1 text-[12px] ${mutedText}`}>
                  Key patient intake and review statistics
                </p>
              </div>
              <span className={`hidden rounded-full px-3 py-1.5 text-[11px] font-semibold sm:inline-flex ${darkMode ? "bg-[#1A3048] text-[#9BBBCB]" : "bg-[#EAF4F8] text-[#607D91]"}`}>
                Live overview
              </span>
            </div>

            <div className="stat-grid grid gap-6 sm:grid-cols-2">
              {statCards.map((stat, index) => (
                <div
                  key={stat.label}
                  className={`group relative overflow-hidden rounded-2xl border p-5 transition duration-200 hover:-translate-y-1 hover:shadow-xl ${surface} ${cardShadow}`}
                >
                  <div className={`absolute right-0 top-0 h-24 w-24 -translate-y-8 translate-x-8 rounded-full opacity-[0.07] ${stat.accent}`} />
                  <div className="relative flex items-start justify-between">
                    <div>
                      <p className={`text-[12px] font-semibold ${mutedText}`}>
                        {stat.label}
                      </p>
                      <p className={`mt-3 text-[32px] font-bold leading-none tracking-tight ${headingText}`}>
                        {stat.value}
                      </p>
                    </div>
                    <div className={`flex h-11 w-11 items-center justify-center rounded-[14px] text-xl ${stat.iconStyle}`}>
                      {stat.icon}
                    </div>
                  </div>
                  <p className={`relative mt-3 text-[11px] ${mutedText}`}>
                    {stat.description}
                  </p>
                  <div className={`mt-5 h-[3px] overflow-hidden rounded-full ${darkMode ? "bg-slate-700" : "bg-[#EAF1F5]"}`}>
                    <div
                      className={`h-full rounded-full ${stat.accent}`}
                      style={{ width: `${[82, 42, 66, 54][index]}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ANALYTICS PANELS */}

          <div className="lists-wide mb-8 grid grid-cols-1 gap-6 min-[1700px]:grid-cols-2">
            {/* COMMON COMPLAINTS */}

            <section className={`rounded-2xl border p-5 sm:p-6 ${surface} ${cardShadow}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className={`text-[16px] font-bold ${headingText}`}>
                    Common Complaints
                  </h3>
                  <p className={`mt-1 text-[12px] ${mutedText}`}>
                    Most reported patient complaints
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DCEFFA] text-lg text-[#0369A1]">
                  ✚
                </div>
              </div>

              <div className="mt-6 space-y-5">
                {commonComplaints.length > 0 ? (
                  commonComplaints.map(([complaint, count], index) => (
                    <div
                      key={complaint}
                      className="flex items-center gap-4"
                    >
                      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${darkMode ? "bg-[#1D4055] text-[#83DCD9]" : "bg-[#EAF7F8] text-[#0369A1]"}`}>
                        0{index + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <p className={`truncate text-[13px] font-semibold ${bodyText}`}>
                            {complaint}
                          </p>
                          <span className={`shrink-0 text-[11px] font-bold ${mutedText}`}>
                            {count} {count === 1 ? "case" : "cases"}
                          </span>
                        </div>
                        <div className={`h-[7px] overflow-hidden rounded-full ${darkMode ? "bg-slate-700" : "bg-[#EAF1F5]"}`}>
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#0369A1] to-[#36C7C3]"
                            style={{
                              width: `${(count / maxComplaintCount) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className={`rounded-xl p-6 text-center ${mutedSurface}`}>
                    <p className={`text-[13px] ${mutedText}`}>
                      No complaint data available
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* REVIEW ACTIVITY */}

            <section className={`rounded-2xl border p-5 sm:p-6 ${surface} ${cardShadow}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className={`text-[16px] font-bold ${headingText}`}>
                    Recent Review Activity
                  </h3>
                  <p className={`mt-1 text-[12px] ${mutedText}`}>
                    Latest clinical summary updates
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3FF] text-lg text-[#3978B9]">
                  ✓
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {reviewActivity.length > 0 ? (
                  reviewActivity.map((session) => {
                    const summary = session.clinical_summary;

                    return (
                      <div
                        key={session.intake_session.session_id}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition hover:border-[#8DCFD0] ${
                          darkMode
                            ? "border-slate-700 bg-[#172B42]"
                            : "border-[#E8EFF3] bg-[#F8FBFD]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#DDF7F5] to-[#BCEAE8] text-[11px] font-bold text-[#0369A1]">
                            {getInitials(session.patient.full_name)}
                          </div>
                          <div className="min-w-0">
                            <p className={`truncate text-[12px] font-semibold ${bodyText}`}>
                              {session.patient.full_name}
                            </p>
                            <p className={`mt-1 text-[10px] ${mutedText}`}>
                              Session #{session.intake_session.session_id}
                              {" · "}
                              {formatDate(
                                summary?.updated_at ||
                                  session.intake_session.created_at
                              )}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold capitalize ${getStatusStyle(
                            summary?.review_status
                          )}`}
                        >
                          {summary?.review_status || "pending"}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className={`rounded-xl p-6 text-center ${mutedSurface}`}>
                    <p className={`text-[13px] ${mutedText}`}>
                      No review activity yet
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* QR ERROR */}

          {qrError && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4"
            >
              <p className="text-[13px] font-medium text-red-700">
                {qrError}
              </p>
              <button
                type="button"
                onClick={() => setQrError("")}
                className="text-[12px] font-bold text-red-700 hover:text-red-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {pdfError && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4"
            >
              <p className="text-[13px] font-medium text-red-700">
                {pdfError}
              </p>
              <button
                type="button"
                onClick={() => setPdfError("")}
                className="text-[12px] font-bold text-red-700 hover:text-red-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* QR CODE PANEL */}

          {qrData && (
            <section className={`mb-6 rounded-2xl border p-5 sm:p-6 ${surface} ${cardShadow}`}>
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                <div className="flex justify-center rounded-2xl border border-[#E2EDF2] bg-[#F5FAFC] p-4">
                  <img
                    src={qrData.qr_code}
                    alt={`Patient intake QR code for session ${qrData.session_id}`}
                    className="h-48 w-48 object-contain"
                  />
                </div>

                <div className="flex-1">
                  <span className="inline-flex rounded-full border border-[#BDE8E7] bg-[#DCEFFA] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
                    QR code generated
                  </span>

                  <h3 className={`mt-3 text-xl font-bold ${headingText}`}>
                    Patient Intake QR Code
                  </h3>

                  <p className={`mt-2 text-[13px] ${mutedText}`}>
                    Session #{qrData.session_id}
                  </p>

                  <p className={`mt-2 text-[13px] ${bodyText}`}>
                    This QR code expires in{" "}
                    <strong>{qrData.expires_in_minutes} minutes</strong>.
                  </p>

                  <p className={`mt-1 text-[11px] ${mutedText}`}>
                    Expiration: {new Date(qrData.expires_at).toLocaleString()}
                  </p>

                  <div className="mt-5 flex flex-wrap gap-3">
                    <a
                      href={qrData.qr_code}
                      download={`clinicbot-intake-session-${qrData.session_id}.png`}
                      className="rounded-xl bg-[#0369A1] px-5 py-3 text-[12px] font-bold text-white shadow-md shadow-[#0369A1]/15 transition hover:bg-[#075985]"
                    >
                      ↓ Download QR Code
                    </a>

                    <button
                      type="button"
                      onClick={() => setQrData(null)}
                      className={`rounded-xl border px-5 py-3 text-[12px] font-semibold transition ${surface} ${bodyText}`}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* PATIENT SESSIONS TABLE */}

          <section className={`overflow-hidden rounded-2xl border ${surface} ${cardShadow}`}>
            <div className={`border-b px-5 py-5 sm:px-6 ${divider}`}>
              <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className={`text-[17px] font-bold ${headingText}`}>
                      Patient Intake Sessions
                    </h2>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${darkMode ? "bg-[#164252] text-[#8DE2DF]" : "bg-[#E3F7F6] text-[#0369A1]"}`}>
                      {dashboard?.total_sessions ?? sessions.length} records
                    </span>
                  </div>
                  <p className={`mt-1.5 text-[12px] ${mutedText}`}>
                    Review patient information and clinical summaries.
                  </p>
                </div>

                {/* SEARCH AND FILTER */}

                <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-end 2xl:w-auto">
                  <form
                    onSubmit={handleSearch}
                    className="relative w-full min-w-0 sm:w-72"
                  >
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-[#91A8B8]">
                      ⌕
                    </span>
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search patient name or email..."
                      className={`block w-full rounded-xl border py-3 pl-10 pr-4 text-[12px] outline-none transition focus:border-[#0284C7] focus:ring-4 focus:ring-[#0284C7]/10 ${inputStyle}`}
                    />
                    <button type="submit" className="sr-only">
                      Search
                    </button>
                  </form>

                  <select
                    value={reviewStatus}
                    onChange={handleStatusChange}
                    className={`w-full rounded-xl border px-4 py-3 text-[12px] font-semibold outline-none transition focus:border-[#0284C7] sm:w-44 ${inputStyle}`}
                    aria-label="Filter by review status"
                  >
                    <option value="">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="approved">Approved</option>
                  </select>
                </div>
              </div>
            </div>

            {loading && (
              <div className="flex items-center justify-center px-6 py-20">
                <div className="text-center">
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-[#D8E9EF] border-t-[#0369A1]" />
                  <p className={`mt-4 text-[12px] font-medium ${mutedText}`}>
                    Loading patient sessions...
                  </p>
                </div>
              </div>
            )}

            {!loading && dashboard && sessions.length === 0 && (
              <div className="px-6 py-20 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DCEFFA] text-2xl text-[#0369A1]">
                  ⌕
                </div>
                <h3 className={`mt-4 text-[15px] font-bold ${headingText}`}>
                  No sessions found
                </h3>
                <p className={`mt-1 text-[12px] ${mutedText}`}>
                  Try changing your search or review filter.
                </p>
              </div>
            )}

            {!loading && dashboard && sessions.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1050px] text-left text-[12px]">
                  <thead className={darkMode ? "bg-[#192E45]" : "bg-[#F1F8FB]"}>
                    <tr>
                      {[
                        "Patient",
                        "Chief Complaint",
                        "Duration",
                        "Session",
                        "Review Status",
                        "Actions",
                      ].map((heading) => (
                        <th
                          key={heading}
                          className={`px-6 py-4 text-[10px] font-bold uppercase tracking-[0.12em] ${
                            darkMode ? "text-slate-400" : "text-[#71899B]"
                          } ${heading === "Actions" ? "text-right" : ""}`}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className={`divide-y ${darkMode ? "divide-slate-700" : "divide-[#EDF2F5]"}`}>
                    {sessions.map((session) => (
                      <tr
                        key={session.intake_session.session_id}
                        className={`transition-colors ${session.red_flag_info?.has_red_flag ? (darkMode ? "bg-red-950/30 red-row" : "bg-red-50 red-row") : ""} ${
                          darkMode
                            ? "hover:bg-[#1A3048]"
                            : "hover:bg-[#F4FAFC]"
                        }`}
                      >
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#DFF6F5] to-[#BCE9E7] text-[11px] font-bold text-[#0369A1]">
                              {getInitials(session.patient.full_name)}
                            </div>
                            <div className="min-w-0">
                              <p className={`text-[12px] font-bold ${bodyText} capitalize`}>
                                {session.patient.full_name}
                              </p>
                              <p className={`mt-1 max-w-[220px] truncate text-[10px] ${mutedText}`}>
                                {session.patient.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="max-w-[320px] px-6 py-5">
                          <p className={`truncate text-[12px] font-medium ${bodyText}`}>
                            {session.intake_session.chief_complaint || "Not provided"}
                          </p>
                          {session.red_flag_info?.has_red_flag && (
                            <span
                              title={session.red_flag_info.flags.join(", ")}
                              className="mt-1.5 inline-block max-w-full whitespace-normal rounded-2xl border border-red-300 bg-red-100 px-3 py-1.5 text-[10px] font-bold leading-snug text-red-700"
                            >
                              Red flag: {session.red_flag_info.flags[0]}
                              {session.red_flag_info.flags.length > 1
                                ? ` +${session.red_flag_info.flags.length - 1}`
                                : ""}
                            </span>
                          )}
                        </td>

                        <td className={`px-6 py-5 text-[11px] ${mutedText}`}>
                          {session.intake_session.symptom_duration || "Not recorded"}
                        </td>

                        <td className="px-6 py-5">
                          <span className={`inline-flex rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${
                            darkMode
                              ? "border-slate-700 bg-slate-800 text-slate-300"
                              : "border-[#E1EBF1] bg-[#F6F9FB] text-[#60798D]"
                          }`}>
                            #{session.intake_session.session_id}
                          </span>
                          <p className={`mt-1.5 text-[10px] capitalize ${mutedText}`}>
                            {session.intake_session.status}
                          </p>
                        </td>

                        <td className="px-6 py-5">
                          {session.clinical_summary ? (
                            <span
                              className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-bold capitalize ${getStatusStyle(
                                session.clinical_summary.review_status
                              )}`}
                            >
                              {session.clinical_summary.review_status}
                            </span>
                          ) : (
                            <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-semibold ${
                              darkMode
                                ? "border-slate-700 bg-slate-800 text-slate-400"
                                : "border-[#E5EBEF] bg-[#F5F7F9] text-[#91A0AC]"
                            }`}>
                              No summary
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                generatePatientQR(session.intake_session.session_id)
                              }
                              disabled={qrLoadingSessionId !== null}
                              className="rounded-lg border border-[#B9E4E5] bg-[#EAF8F8] px-3 py-2 text-[10px] font-bold text-[#0369A1] transition hover:bg-[#D8F2F1] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {qrLoadingSessionId === session.intake_session.session_id
                                ? "Generating..."
                                : "QR Code"}
                            </button>

                            <button
                              type="button"
                              onClick={() => openPatientHistory(session.patient)}
                              className={`rounded-lg border px-3 py-2 text-[10px] font-semibold transition ${
                                darkMode
                                  ? "border-slate-600 bg-slate-800 text-slate-200 hover:border-[#3AB9BC]"
                                  : "border-[#DFE9EF] bg-white text-[#547087] hover:border-[#8CCFD0] hover:bg-[#F0FAFA] hover:text-[#0369A1]"
                              }`}
                            >
                              History
                            </button>

                            {session.clinical_summary?.review_status?.toLowerCase() ===
                              "approved" && (
                              <button
                                type="button"
                                onClick={() =>
                                  exportSessionPDF(
                                    session.intake_session.session_id
                                  )
                                }
                                disabled={pdfLoadingSessionId !== null}
                                className="rounded-lg border border-[#B9D9C8] bg-[#ECF8F0] px-3 py-2 text-[10px] font-bold text-[#247448] transition hover:bg-[#DDF1E5] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {pdfLoadingSessionId ===
                                session.intake_session.session_id
                                  ? "Exporting..."
                                  : "Export PDF"}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openSession(session)}
                              className="rounded-lg bg-[#0369A1] px-4 py-2 text-[10px] font-bold text-white shadow-sm transition hover:bg-[#075985] hover:shadow-md"
                            >
                              Review
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <button
            type="button"
            onClick={() => fetchDashboard(search, reviewStatus)}
            className={`mt-4 w-full rounded-xl border px-4 py-3 text-[12px] font-semibold shadow-sm sm:hidden ${surface} ${bodyText}`}
          >
            ↻ Refresh Dashboard
          </button>

          <footer className="mt-9 pb-4 text-center">
            <p className={`text-[11px] font-medium ${mutedText}`}>
              ClinicBot · AI-assisted clinical documentation
            </p>
            <p className={`mt-1 text-[10px] ${mutedText}`}>
              Clinical summaries require professional doctor review.
            </p>
          </footer>
        </main>
      </div>

      {/* PATIENT HISTORY MODAL */}

      {selectedPatient && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#06172A]/70 px-3 py-4 backdrop-blur-md sm:px-6 sm:py-8">
          <div className="mx-auto max-w-5xl">
            <div className={`overflow-hidden rounded-3xl border shadow-2xl ${surface}`}>
              <div className={`flex items-center justify-between border-b px-5 py-5 sm:px-7 ${divider}`}>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                    Patient records
                  </p>
                  <h2 className={`mt-1 text-[20px] font-bold ${headingText}`}>
                    Patient Session History
                  </h2>
                  <p className={`mt-1 text-[12px] ${mutedText}`}>
                    {selectedPatient.full_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closePatientHistory}
                  className={`rounded-xl border px-4 py-2.5 text-[12px] font-semibold transition ${surface} ${bodyText}`}
                >
                  Close ×
                </button>
              </div>

              <div className={`grid gap-4 border-b px-5 py-5 sm:grid-cols-4 sm:px-7 ${
                darkMode
                  ? "border-slate-700 bg-[#172B42]"
                  : "border-[#E5EDF2] bg-[#F4F9FB]"
              }`}>
                {[
                  { label: "Patient", value: selectedPatient.full_name },
                  { label: "Age", value: selectedPatient.age ?? "Not provided" },
                  { label: "Gender", value: selectedPatient.gender || "Not provided" },
                  { label: "Phone", value: selectedPatient.phone || "Not provided" },
                ].map((item) => (
                  <div key={item.label}>
                    <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                      {item.label}
                    </p>
                    <p className={`mt-1.5 text-[13px] font-semibold capitalize ${bodyText}`}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="px-5 py-6 sm:px-7">
                <h3 className={`mb-1 text-[16px] font-bold ${headingText}`}>
                  Previous Intake Sessions
                </h3>
                <p className={`mb-5 text-[12px] ${mutedText}`}>
                  Patient records currently available in the loaded dashboard results.
                </p>

                <div className="space-y-4">
                  {patientSessions.map((session) => (
                    <div
                      key={session.intake_session.session_id}
                      className={`rounded-2xl border p-5 ${surface}`}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg border border-[#BDE8E7] bg-[#E8F8F7] px-2.5 py-1.5 text-[10px] font-bold text-[#0369A1]">
                              Session #{session.intake_session.session_id}
                            </span>
                            {session.clinical_summary && (
                              <span
                                className={`rounded-full border px-2.5 py-1 text-[10px] font-bold capitalize ${getStatusStyle(
                                  session.clinical_summary.review_status
                                )}`}
                              >
                                {session.clinical_summary.review_status}
                              </span>
                            )}
                          </div>

                          <h4 className={`mt-3 text-[14px] font-bold ${headingText}`}>
                            {session.intake_session.chief_complaint || "No chief complaint provided"}
                          </h4>

                          <p className={`mt-1 text-[11px] ${mutedText}`}>
                            Duration: {session.intake_session.symptom_duration || "Not provided"}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            closePatientHistory();
                            openSession(session);
                          }}
                          className="rounded-xl bg-[#0369A1] px-4 py-2.5 text-[11px] font-bold text-white transition hover:bg-[#075985]"
                        >
                          Open Review →
                        </button>
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                          { label: "Symptoms", count: session.symptoms?.length ?? 0 },
                          { label: "Medical History", count: session.medical_history?.length ?? 0 },
                          { label: "Medications", count: session.medications?.length ?? 0 },
                          { label: "Allergies", count: session.allergies?.length ?? 0 },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className={`rounded-xl p-3.5 ${mutedSurface}`}
                          >
                            <p className={`text-[10px] font-medium ${mutedText}`}>
                              {item.label}
                            </p>
                            <p className={`mt-1 text-[20px] font-bold ${headingText}`}>
                              {item.count}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {patientSessions.length === 0 && (
                    <div className={`rounded-2xl border border-dashed p-8 text-center ${divider}`}>
                      <p className={`text-[13px] font-semibold ${mutedText}`}>
                        No previous sessions found in the loaded results.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CLINICAL REVIEW MODAL */}

      {selectedSession && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#06172A]/70 px-3 py-4 backdrop-blur-md sm:px-6 sm:py-8">
          <div className="mx-auto max-w-6xl">
            <div className={`overflow-hidden rounded-3xl border shadow-2xl ${surface}`}>
              {/* MODAL HEADER */}

              <div className={`border-b px-5 py-5 sm:px-7 ${divider}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#DFF7F5] to-[#B8E9E6] text-[13px] font-bold text-[#0369A1]">
                      {getInitials(selectedSession.patient.full_name)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className={`text-[19px] font-bold ${headingText}`}>
                          {selectedSession.patient.full_name}
                        </h2>

                        {selectedSummary && (
                          <span
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold capitalize ${getStatusStyle(
                              selectedSummary.review_status
                            )}`}
                          >
                            {selectedSummary.review_status}
                          </span>
                        )}
                      </div>

                      <p className={`mt-1 text-[11px] ${mutedText}`}>
                        Session #{selectedSession.intake_session.session_id}
                        {" · "}
                        {formatDate(selectedSession.intake_session.created_at)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={closeSession}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xl transition ${
                      darkMode
                        ? "text-slate-400 hover:bg-slate-800"
                        : "text-[#7890A2] hover:bg-[#EDF5F8]"
                    }`}
                    aria-label="Close clinical review"
                  >
                    ×
                  </button>
                </div>
              </div>

              {/* MODAL CONTENT */}

              <div className="grid lg:grid-cols-[minmax(0,1fr)_350px]">
                {/* CLINICAL DETAILS */}

                <div className="min-w-0 p-5 sm:p-7">
                  {/* PATIENT OVERVIEW */}

                  <div className={`mb-6 rounded-2xl border p-5 ${
                    darkMode
                      ? "border-slate-700 bg-[#172B42]"
                      : "border-[#DDEBF1] bg-[#F3F9FB]"
                  }`}>
                    <div className="mb-4">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                        Patient overview
                      </p>
                      <h3 className={`mt-1 text-[15px] font-bold ${headingText}`}>
                        Pre-consultation information
                      </h3>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        { label: "Age", value: selectedSession.patient.age ?? "Not provided" },
                        { label: "Gender", value: selectedSession.patient.gender || "Not provided" },
                        { label: "Phone", value: selectedSession.patient.phone || "Not provided" },
                        { label: "Language", value: selectedSession.patient.preferred_language || "Not provided" },
                      ].map((item) => (
                        <div key={item.label}>
                          <p className={`text-[10px] font-medium ${mutedText}`}>
                            {item.label}
                          </p>
                          <p className={`mt-1 text-[12px] font-semibold capitalize ${bodyText}`}>
                            {item.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className={`mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2 ${divider}`}>
                      <div>
                        <p className={`text-[10px] font-medium ${mutedText}`}>
                          Chief complaint
                        </p>
                        <p className={`mt-1.5 text-[12px] font-semibold leading-6 ${bodyText}`}>
                          {selectedSession.intake_session.chief_complaint || "Not provided"}
                        </p>
                      </div>
                      <div>
                        <p className={`text-[10px] font-medium ${mutedText}`}>
                          Symptom duration
                        </p>
                        <p className={`mt-1.5 text-[12px] font-semibold ${bodyText}`}>
                          {selectedSession.intake_session.symptom_duration || "Not provided"}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* CLINICAL INFORMATION CARDS */}

                  <div className="mb-7 grid gap-4 sm:grid-cols-2">
                    {/* SYMPTOMS */}

                    <div className={`rounded-2xl border p-5 ${surface}`}>
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className={`text-[13px] font-bold ${headingText}`}>
                          Symptoms
                        </h3>
                        <span className="rounded-lg bg-[#DCEFFA] px-2.5 py-1 text-[10px] font-bold text-[#0369A1]">
                          {selectedSession.symptoms?.length ?? 0}
                        </span>
                      </div>

                      {(selectedSession.symptoms?.length ?? 0) > 0 ? (
                        <div className="space-y-2">
                          {selectedSession.symptoms.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-xl px-3.5 py-3 ${mutedSurface}`}
                            >
                              <p className={`text-[12px] font-semibold ${bodyText}`}>
                                {item.name}
                              </p>
                              {(item.severity || item.duration) && (
                                <p className={`mt-1 text-[10px] ${mutedText}`}>
                                  {item.severity ? `Severity: ${item.severity}` : ""}
                                  {item.severity && item.duration ? " · " : ""}
                                  {item.duration ? `Duration: ${item.duration}` : ""}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-[12px] ${mutedText}`}>
                          No symptoms reported.
                        </p>
                      )}
                    </div>

                    {/* MEDICAL HISTORY */}

                    <div className={`rounded-2xl border p-5 ${surface}`}>
                      <h3 className={`mb-4 text-[13px] font-bold ${headingText}`}>
                        Medical History
                      </h3>

                      {(selectedSession.medical_history?.length ?? 0) > 0 ? (
                        <div className="space-y-2">
                          {selectedSession.medical_history.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-xl px-3.5 py-3 ${mutedSurface}`}
                            >
                              <p className={`text-[12px] font-semibold ${bodyText}`}>
                                {item.condition}
                              </p>
                              {item.details && (
                                <p className={`mt-1 text-[10px] leading-5 ${mutedText}`}>
                                  {item.details}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-[12px] ${mutedText}`}>
                          No medical history reported.
                        </p>
                      )}
                    </div>

                    {/* MEDICATIONS */}

                    <div className={`rounded-2xl border p-5 ${surface}`}>
                      <h3 className={`mb-4 text-[13px] font-bold ${headingText}`}>
                        Current Medications
                      </h3>

                      {(selectedSession.medications?.length ?? 0) > 0 ? (
                        <div className="space-y-2">
                          {selectedSession.medications.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-xl px-3.5 py-3 ${mutedSurface}`}
                            >
                              <p className={`text-[12px] font-semibold ${bodyText}`}>
                                {item.name}
                              </p>
                              {(item.dosage || item.frequency) && (
                                <p className={`mt-1 text-[10px] ${mutedText}`}>
                                  {item.dosage || ""}
                                  {item.dosage && item.frequency ? " · " : ""}
                                  {item.frequency || ""}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-[12px] ${mutedText}`}>
                          No medications reported.
                        </p>
                      )}
                    </div>

                    {/* ALLERGIES */}

                    <div className={`rounded-2xl border p-5 ${
                      darkMode
                        ? "border-red-900/70 bg-red-950/20"
                        : "border-red-100 bg-[#FFF8F7]"
                    }`}>
                      <h3 className="mb-4 text-[13px] font-bold text-red-700">
                        Allergies
                      </h3>

                      {(selectedSession.allergies?.length ?? 0) > 0 ? (
                        <div className="space-y-2">
                          {selectedSession.allergies.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-xl px-3.5 py-3 ${
                                darkMode ? "bg-[#172B42]" : "bg-white"
                              }`}
                            >
                              <p className="text-[12px] font-semibold text-red-700">
                                {item.allergen}
                              </p>
                              {item.reaction && (
                                <p className="mt-1 text-[10px] text-red-500">
                                  Reaction: {item.reaction}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[12px] text-red-400">
                          No allergies reported.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mb-7">
                    <PatientHistoryDrawer
                      key={selectedSession.intake_session.session_id}
                      sessionId={selectedSession.intake_session.session_id}
                      apiUrl={API_URL}
                     currentComplaint={selectedSession.intake_session.chief_complaint}
                    />
                  </div>

                  {/* CLINICAL SUMMARY */}

                  <div>
                    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                          AI-assisted documentation
                        </p>
                        <h3 className={`mt-1 text-[19px] font-bold ${headingText}`}>
                          Clinical Summary
                        </h3>
                      </div>
                      <p className={`text-[10px] ${mutedText}`}>
                        Requires professional review
                      </p>
                    </div>

                    {selectedSummary ? (
                      <div className="space-y-4">
                        {/* AI GENERATION SOURCE */}
                        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
                          isFallbackSummary
                            ? "border-amber-300 bg-amber-50"
                            : structuredData || selectedSummary.ai_generated === true
                              ? darkMode
                                ? "border-emerald-800 bg-emerald-950/30"
                                : "border-emerald-200 bg-emerald-50"
                              : `${surface}`
                        }`}>
                          <span className={`text-[11px] font-bold ${
                            isFallbackSummary
                              ? "text-amber-800"
                              : structuredData || selectedSummary.ai_generated === true
                                ? "text-emerald-700"
                                : bodyText
                          }`}>
                            {generationLabel}
                          </span>
                          {structuredData && (
                            <span className="rounded-full border border-[#0284C7]/30 bg-[#0284C7]/10 px-2.5 py-1 text-[10px] font-semibold text-[#0369A1]">
                              Structured data available
                            </span>
                          )}
                        </div>

                        {/* STRUCTURED CLINICAL DATA */}
                        {structuredData && (
                          <div className="space-y-4">
                            <section className={`rounded-2xl border p-5 ${surface}`}>
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className={`text-[10px] font-bold uppercase tracking-[0.14em] ${mutedText}`}>
                                    Structured assessment
                                  </p>
                                  <h4 className={`mt-1 text-[14px] font-bold ${headingText}`}>
                                    Overall reported severity
                                  </h4>
                                </div>
                                <span className={`rounded-full border px-3 py-1.5 text-[11px] font-bold capitalize ${severityClasses(structuredData.overall_severity || "unknown")}`}>
                                  {structuredData.overall_severity || "Unknown"}
                                </span>
                              </div>
                              <p className={`mt-3 text-[10px] leading-5 ${mutedText}`}>
                                Severity is based on the information provided in the intake and is not a diagnosis.
                              </p>
                            </section>

                            <section className={`rounded-2xl border p-5 ${surface}`}>
                              <div className="mb-3 flex items-center justify-between gap-2">
                                <h4 className={`text-[13px] font-bold ${headingText}`}>
                                  Red flags
                                </h4>
                                <span className="rounded-full bg-red-50 px-2.5 py-1 text-[10px] font-bold text-red-700">
                                  {structuredData.red_flags?.length ?? 0} reported
                                </span>
                              </div>
                              {structuredData.red_flags?.length ? (
                                <div className="space-y-3">
                                  {structuredData.red_flags.map((flag, index) => (
                                    <div key={`red-flag-${index}`} className="rounded-xl border border-red-200 bg-red-50 p-4">
                                      <p className="text-[12px] font-bold text-red-800">{flag.description}</p>
                                      <p className="mt-2 text-[11px] leading-5 text-red-800">
                                        <span className="font-bold">Evidence: </span>{flag.evidence}
                                      </p>
                                      <p className="mt-1 text-[10px] text-red-700">
                                        <span className="font-bold">Source: </span>{formatSourceQuestion(flag.source_question || "not specified")}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className={`rounded-xl px-4 py-3 text-[11px] ${mutedSurface} ${bodyText}`}>
                                  No red flags were identified in the structured intake summary. This does not replace clinical assessment.
                                </p>
                              )}
                            </section>

                            <section className={`rounded-2xl border p-5 ${surface}`}>
                              <h4 className={`mb-3 text-[13px] font-bold ${headingText}`}>
                                Clinical findings
                              </h4>
                              {structuredData.findings?.length ? (
                                <div className="space-y-3">
                                  {structuredData.findings.map((finding, index) => (
                                    <div key={`finding-${index}`} className={`rounded-xl border p-4 ${divider} ${mutedSurface}`}>
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <p className={`text-[12px] font-semibold ${headingText}`}>{finding.point}</p>
                                        <div className="flex flex-wrap gap-2">
                                          <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold capitalize ${severityClasses(finding.severity || "unknown")}`}>
                                            {finding.severity || "unknown"}
                                          </span>
                                          {finding.red_flag && (
                                            <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[9px] font-bold text-red-700">
                                              Red flag
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <p className={`mt-2 text-[11px] leading-5 ${bodyText}`}>
                                        <span className="font-bold">Evidence: </span>{finding.evidence}
                                      </p>
                                      <p className={`mt-1 text-[10px] ${mutedText}`}>
                                        <span className="font-bold">Source: </span>{formatSourceQuestion(finding.source_question || "not specified")}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className={`text-[11px] ${mutedText}`}>No structured findings were returned.</p>
                              )}
                            </section>

                            <section className={`rounded-2xl border p-5 ${surface}`}>
                              <h4 className={`mb-3 text-[13px] font-bold ${headingText}`}>
                                Structured SOAP summary
                              </h4>
                              <div className="grid gap-3 sm:grid-cols-2">
                                {([
                                  ["Subjective", structuredData.soap?.subjective],
                                  ["Objective", structuredData.soap?.objective],
                                  ["Assessment", structuredData.soap?.assessment],
                                  ["Plan", structuredData.soap?.plan],
                                ] as const).map(([label, content]) => (
                                  <div key={label} className={`rounded-xl p-4 ${mutedSurface}`}>
                                    <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>{label}</p>
                                    <p className={`mt-2 whitespace-pre-wrap text-[11px] leading-5 ${bodyText}`}>
                                      {content?.trim() || "Not provided in structured output."}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </section>
                          </div>
                        )}

                        {isFallbackSummary && (
                          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
                            <div className="flex gap-3">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-sm font-bold text-amber-700">
                                !
                              </div>
                              <div>
                                <p className="text-[12px] font-bold text-amber-900">
                                  AI SUMMARY UNAVAILABLE — FALLBACK DRAFT
                                </p>
                                <p className="mt-1 text-[11px] leading-5 text-amber-800">
                                  Gemini AI was unavailable when this summary
                                  was generated. This draft is based on
                                  patient-provided information and has not
                                  been verified by AI. The doctor must
                                  independently review the original intake
                                  information.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {parseSoapSummary(selectedSummary.summary || "").map(
                          (section, index) => (
                            <div
                              key={`${section.title}-${index}`}
                              className={`rounded-2xl border p-5 ${surface}`}
                            >
                              <div className="mb-3 flex items-start gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#DCEFFA] text-[12px] font-bold text-[#0369A1]">
                                  {section.title.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <h4 className={`text-[13px] font-bold ${headingText}`}>
                                    {section.title}
                                  </h4>
                                  <p className={`mt-0.5 text-[10px] ${mutedText}`}>
                                    {section.description}
                                  </p>
                                </div>
                              </div>

                              <div className={`whitespace-pre-wrap rounded-xl px-4 py-4 text-[12px] leading-6 ${
                                darkMode
                                  ? "bg-[#0F2034] text-slate-300"
                                  : "bg-[#F4F8FA] text-[#405A6D]"
                              }`}>
                                {section.content}
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    ) : (
                      <div className={`rounded-2xl border border-dashed p-10 text-center ${
                        darkMode
                          ? "border-slate-700 bg-[#172B42]"
                          : "border-[#CFE3F1] bg-[#F7FAFC]"
                      }`}>
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#DCEFFA] text-xl text-[#0369A1]">
                          —
                        </div>
                        <p className={`mt-4 text-[13px] font-semibold ${headingText}`}>
                          No clinical summary available
                        </p>
                        <p className={`mx-auto mt-1 max-w-sm text-[11px] leading-5 ${mutedText}`}>
                          A clinical summary has not been generated for this intake session.
                        </p>
                      </div>
                    )}
                  </div>

                  {selectedSummary && (
                    <PrescriptionForm
                      key={selectedSession.intake_session.session_id}
                      sessionId={selectedSession.intake_session.session_id}
                      apiUrl={API_URL}
                      reviewStatus={selectedSummary.review_status ?? "pending"}
                    />
                  )}
                </div>

                {/* DOCTOR REVIEW PANEL */}

                <aside className={`border-t p-5 sm:p-6 lg:border-l lg:border-t-0 ${
                  darkMode
                    ? "border-slate-700 bg-[#102239]"
                    : "border-[#E3EDF2] bg-[#F4F9FB]"
                }`}>
                  <div className="lg:sticky lg:top-24">
                    <div className="mb-5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                        Doctor action
                      </p>
                      <h3 className={`mt-1 text-[20px] font-bold ${headingText}`}>
                        Review Summary
                      </h3>
                      <p className={`mt-2 text-[12px] leading-6 ${mutedText}`}>
                        Confirm the review status and add notes for the clinical record.
                      </p>
                    </div>

                    {selectedSummary ? (
                      <>
                        <div className={`rounded-2xl border p-5 ${surface} ${cardShadow}`}>
                          <label
                            htmlFor="review-status"
                            className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}
                          >
                            Review status
                          </label>

                          <select
                            id="review-status"
                            value={reviewStatusValue}
                            onChange={(event) =>
                              setReviewStatusValue(event.target.value)
                            }
                            className={`mt-3 w-full rounded-xl border px-3.5 py-3 text-[12px] font-semibold capitalize outline-none transition focus:border-[#0284C7] ${inputStyle}`}
                          >
                            <option value="pending">Pending</option>
                            <option value="reviewed">Reviewed</option>
                            <option value="approved">Approved</option>
                          </select>

                          <div className="mt-5">
                            <label
                              htmlFor="doctor-notes"
                              className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}
                            >
                              Doctor notes
                            </label>

                            <textarea
                              id="doctor-notes"
                              value={reviewNotes}
                              onChange={(event) =>
                                setReviewNotes(event.target.value)
                              }
                              rows={7}
                              placeholder="Add your clinical review notes..."
                              className={`mt-3 w-full resize-none rounded-xl border px-4 py-3 text-[12px] leading-6 outline-none transition placeholder:text-slate-400 focus:border-[#0284C7] focus:ring-4 focus:ring-[#0284C7]/10 ${inputStyle}`}
                            />

                            <p className={`mt-2 text-right text-[10px] ${mutedText}`}>
                              {reviewNotes.length} characters
                            </p>
                          </div>

                          {reviewMessage && (
                            <div
                              className={`mt-4 rounded-xl border px-4 py-3 text-[11px] font-medium ${
                                reviewMessage.includes("successfully")
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-red-200 bg-red-50 text-red-700"
                              }`}
                              role="status"
                            >
                              {reviewMessage}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={saveReview}
                            disabled={savingReview}
                            className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#0369A1] to-[#0284C7] px-4 py-3.5 text-[12px] font-bold text-white shadow-lg shadow-[#0369A1]/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {savingReview
                              ? "Saving review..."
                              : "✓ Save Clinical Review"}
                          </button>
                        </div>

                        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                          <div className="flex gap-3">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-[12px] font-bold text-amber-700">
                              !
                            </div>
                            <div>
                              <p className="text-[11px] font-bold text-amber-900">
                                Professional review required
                              </p>
                              <p className="mt-1 text-[10px] leading-5 text-amber-800">
                                AI-assisted summaries are documentation
                                support only. The doctor must verify the
                                patient information and remains responsible
                                for the clinical review.
                              </p>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className={`rounded-2xl border p-6 ${surface}`}>
                        <p className={`text-[13px] font-semibold ${headingText}`}>
                          Review unavailable
                        </p>
                        <p className={`mt-2 text-[11px] leading-5 ${mutedText}`}>
                          There is no generated clinical summary to review for this session.
                        </p>
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* MODAL FOOTER */}

              <div className={`flex items-center justify-between border-t px-5 py-4 sm:px-7 ${divider}`}>
                <p className={`hidden text-[10px] sm:block ${mutedText}`}>
                  ClinicBot · Clinical review workspace
                </p>
                <button
                  type="button"
                  onClick={closeSession}
                  className={`ml-auto rounded-xl border px-5 py-2.5 text-[11px] font-semibold transition ${
                    darkMode
                      ? "border-slate-600 text-slate-200 hover:bg-slate-800"
                      : "border-[#CFE3F1] text-[#60798D] hover:bg-[#F2F7FA]"
                  }`}
                >
                  Close Review
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
