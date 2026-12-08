"use client";

import { useState, type CSSProperties } from "react";

type Props = {
  sessionId: number;
  apiUrl: string;
  currentComplaint?: string | null;
};

type BaselineAllergy = { allergen: string; reaction: string | null };
type BaselineHistory = {
  condition_name: string;
  details: string | null;
  history_type: string;
};
type BaselineMedication = {
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
};

type PastVisit = {
  session_id: number;
  date: string | null;
  chief_complaint: string | null;
  symptom_duration: string | null;
  review_status: string | null;
  severity: string | null;
  prescription: {
    issued_at: string;
    is_dispensed: boolean;
    items: {
      medication_name: string;
      dosage: string | null;
      frequency: string | null;
      duration: string | null;
    }[];
  } | null;
};

type HistoryData = {
  baseline: {
    allergies: BaselineAllergy[];
    medical_history: BaselineHistory[];
    medications: BaselineMedication[];
  };
  past_visits: PastVisit[];
};

function getToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("access_token") ?? "";
}

function formatDate(value: string | null): string {
  if (!value) return "Date unavailable";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
}

// Keyword match on the complaint text. It will not catch misspellings.
function keywords(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4);
}

function isSimilar(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const wa = keywords(a);
  const wb = new Set(keywords(b));
  return wa.some((w) => wb.has(w));
}

const typeLabel: Record<string, string> = {
  condition: "Condition",
  surgery: "Surgery",
  hospitalization: "Hospitalization",
};

export default function PatientHistoryDrawer({
  sessionId,
  apiUrl,
  currentComplaint,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<HistoryData | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `${apiUrl}/doctor/sessions/${sessionId}/patient-history`,
        { headers: { Authorization: `Bearer ${getToken()}` } }
      );
      if (!res.ok) {
        setError(
          res.status === 404
            ? "History is not available for this session."
            : `Could not load history (${res.status}).`
        );
        return;
      }
      setData((await res.json()) as HistoryData);
      setLoaded(true);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !loaded && !loading) {
      void load();
    }
  }

  const box: CSSProperties = {
    border: "1px solid #cbd5e1",
    borderRadius: 12,
    background: "#fff",
    color: "#0C3B5A",
    overflow: "hidden",
  };
  const sectionTitle: CSSProperties = {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#60798d",
    margin: "14px 0 6px",
  };
  const chip: CSSProperties = {
    display: "inline-block",
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    marginRight: 6,
    marginBottom: 6,
  };

  const baseline = data?.baseline;
  const baselineEmpty =
    baseline &&
    baseline.allergies.length === 0 &&
    baseline.medical_history.length === 0 &&
    baseline.medications.length === 0;

  const similarVisits = (data?.past_visits ?? []).filter((v) =>
    isSimilar(currentComplaint, v.chief_complaint)
  );
  const lastWithRx = similarVisits.find((v) => v.prescription);

  return (
    <div style={box}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "14px 16px",
          background: "#f3f9fb",
          border: "none",
          cursor: "pointer",
          fontSize: 14,
          fontWeight: 700,
          color: "#0C3B5A",
          textAlign: "left",
        }}
      >
        <span>
          Patient history &amp; safety profile
          {loaded && data
            ? ` · ${data.past_visits.length} earlier visit${
                data.past_visits.length === 1 ? "" : "s"
              }`
            : ""}
        </span>
        <span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div style={{ padding: 16 }}>
          {loading && <p style={{ margin: 0 }}>Loading history...</p>}

          {error && (
            <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>
              {error}{" "}
              <button
                type="button"
                onClick={() => void load()}
                style={{
                  border: "none",
                  background: "none",
                  color: "#1d4ed8",
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                Try again
              </button>
            </p>
          )}

          {data && baseline && (
            <>
              {baselineEmpty && (
                <p style={{ fontSize: 13, color: "#475569", marginTop: 0 }}>
                  This patient has not filled in a medical profile yet. Ask about
                  allergies and current medicines before prescribing.
                </p>
              )}

              <div style={{ ...sectionTitle, marginTop: 0, color: "#b91c1c" }}>
                Allergies
              </div>
              {baseline.allergies.length === 0 ? (
                <p style={{ fontSize: 13, margin: 0, color: "#475569" }}>
                  None recorded.
                </p>
              ) : (
                <div>
                  {baseline.allergies.map((a, i) => (
                    <span
                      key={i}
                      style={{
                        ...chip,
                        background: "#fee2e2",
                        border: "1px solid #dc2626",
                        color: "#991b1b",
                      }}
                    >
                      {a.allergen}
                      {a.reaction ? ` (${a.reaction})` : ""}
                    </span>
                  ))}
                </div>
              )}

              <div style={sectionTitle}>Conditions, surgeries &amp; hospital stays</div>
              {baseline.medical_history.length === 0 ? (
                <p style={{ fontSize: 13, margin: 0, color: "#475569" }}>
                  None recorded.
                </p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, listStyle: "disc" }}>
                  {baseline.medical_history.map((h, i) => (
                    <li key={i}>
                      <strong>{h.condition_name}</strong>{" "}
                      <span style={{ color: "#60798d", fontSize: 12 }}>
                        ({typeLabel[h.history_type] ?? h.history_type})
                      </span>
                      {h.details ? (
                        <div style={{ fontSize: 13, color: "#475569" }}>
                          {h.details}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              <div style={sectionTitle}>Regular medicines</div>
              {baseline.medications.length === 0 ? (
                <p style={{ fontSize: 13, margin: 0, color: "#475569" }}>
                  None recorded.
                </p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, listStyle: "disc" }}>
                  {baseline.medications.map((m, i) => (
                    <li key={i}>
                      <strong>{m.medication_name}</strong>{" "}
                      {[m.dosage, m.frequency].filter(Boolean).join(" · ")}
                    </li>
                  ))}
                </ul>
              )}

              <div style={sectionTitle}>Earlier visits</div>

              {similarVisits.length > 0 && (
                <div
                  style={{
                    background: "#fef3c7",
                    border: "1px solid #d97706",
                    borderRadius: 8,
                    padding: 10,
                    fontSize: 13,
                    marginBottom: 8,
                    color: "#78350f",
                  }}
                >
                  <strong>Follow-up check:</strong> {similarVisits.length} earlier
                  visit{similarVisits.length === 1 ? "" : "s"} with a similar
                  complaint.
                  {lastWithRx?.prescription
                    ? ` Last prescribed: ${lastWithRx.prescription.items
                        .map((it) => it.medication_name)
                        .join(", ")} (${formatDate(
                        lastWithRx.prescription.issued_at
                      )}).`
                    : " No medicine was prescribed for those visits."}
                </div>
              )}

              {data.past_visits.length === 0 ? (
                <p style={{ fontSize: 13, margin: 0, color: "#475569" }}>
                  No earlier visits for this patient.
                </p>
              ) : (
                data.past_visits.map((v) => (
                  <div
                    key={v.session_id}
                    style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: 10,
                      padding: 12,
                      marginBottom: 8,
                      background: "#f8fafc",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong style={{ fontSize: 14 }}>
                        {v.chief_complaint || "No complaint recorded"}
                        {isSimilar(currentComplaint, v.chief_complaint) ? (
                          <span
                            style={{
                              marginLeft: 8,
                              fontSize: 11,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: "#fef3c7",
                              border: "1px solid #d97706",
                              color: "#92400e",
                            }}
                          >
                            Similar complaint
                          </span>
                        ) : null}
                      </strong>
                      <span style={{ fontSize: 12, color: "#60798d" }}>
                        Session #{v.session_id} · {formatDate(v.date)}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
                      {v.symptom_duration
                        ? `Duration: ${v.symptom_duration}`
                        : "Duration not recorded"}
                      {v.review_status ? ` · Review: ${v.review_status}` : ""}
                      {v.severity ? ` · Severity: ${v.severity}` : ""}
                    </div>

                    {v.prescription ? (
                      <div style={{ marginTop: 8, fontSize: 13 }}>
                        <span style={{ fontWeight: 700 }}>Prescribed</span>{" "}
                        <span style={{ color: "#60798d" }}>
                          {formatDate(v.prescription.issued_at)}
                          {v.prescription.is_dispensed ? " · dispensed" : ""}
                        </span>
                        <ul style={{ margin: "4px 0 0", paddingLeft: 18, listStyle: "disc" }}>
                          {v.prescription.items.map((it, i) => (
                            <li key={i}>
                              {it.medication_name}{" "}
                              {[it.dosage, it.frequency, it.duration]
                                .filter(Boolean)
                                .join(" · ")}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div style={{ marginTop: 8, fontSize: 12, color: "#60798d" }}>
                        No prescription issued for this visit.
                      </div>
                    )}
                  </div>
                ))
              )}

              <p style={{ fontSize: 11, color: "#60798d", marginBottom: 0 }}>
                Patient-reported information. Verify important details with the patient.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}