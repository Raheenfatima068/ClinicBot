"use client";

import { useEffect, useState, type CSSProperties } from "react";

type Props = {
  sessionId: number;
  apiUrl: string;
  reviewStatus: string;
};

type ItemForm = {
  medication_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
};

type SafetyWarning = {
  drug: string;
  severity: "high" | "moderate" | "low";
  type: string;
  message: string;
};

type SuggestionWarning = {
  severity: "high" | "moderate" | "low";
  message: string;
};

type SuggestionOption = {
  ingredient: string;
  brand_name: string | null;
  form: string | null;
  note: string | null;
  reviewed_by: string;
  warnings: SuggestionWarning[];
  flagged: boolean;
};

type SuggestionGroup = {
  condition: string;
  options: SuggestionOption[];
};

// Red when any warning is high severity, amber for everything else.
function flagStyle(option: SuggestionOption) {
  return option.warnings.some((w) => w.severity === "high")
    ? { bg: "#fee2e2", border: "#dc2626", text: "#991b1b" }
    : { bg: "#fef3c7", border: "#d97706", text: "#92400e" };
}

type IssuedItem = {
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
};

type IssuedPrescription = {
  id: number;
  verification_code: string;
  general_advice: string | null;
  issued_at: string;
  is_dispensed: boolean;
  items: IssuedItem[];
};

const emptyItem = (): ItemForm => ({
  medication_name: "",
  dosage: "",
  frequency: "",
  duration: "",
  instructions: "",
});

const severityStyle: Record<string, { bg: string; border: string; label: string }> = {
  high: { bg: "#fee2e2", border: "#dc2626", label: "HIGH RISK" },
  moderate: { bg: "#fef3c7", border: "#d97706", label: "MODERATE" },
  low: { bg: "#e0f2fe", border: "#0284c7", label: "NOTE" },
};

// The token is read at the moment it is needed (inside event handlers and
// effects), because localStorage does not exist while Next.js renders on the server.
function getToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("access_token") ?? "";
}

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${getToken()}`,
  };
}

async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (detail?.message) return detail.message;
    if (Array.isArray(detail)) {
      return detail.map((d: { msg?: string }) => d.msg ?? "Invalid input").join("; ");
    }
  } catch {
    // ignore parse errors
  }
  return `Request failed (${res.status}).`;
}

export default function PrescriptionForm({
  sessionId,
  apiUrl,
  reviewStatus,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [issued, setIssued] = useState<IssuedPrescription | null>(null);
  const [items, setItems] = useState<ItemForm[]>([emptyItem()]);
  const [advice, setAdvice] = useState("");
  const [warnings, setWarnings] = useState<SafetyWarning[] | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<SuggestionGroup[]>([]);
  const [suggestionNote, setSuggestionNote] = useState("");

  // Load an existing prescription for this session, if any.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`${apiUrl}/doctor/sessions/${sessionId}/prescription`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (cancelled) return;
        if (res.ok) {
          setIssued(await res.json());
        } else if (res.status !== 404) {
          setError(await readError(res));
        }
      } catch {
        if (!cancelled) setError("Could not reach the server.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, sessionId]);

  // Load commonly used options (decision support only). A failure is ignored
  // because the form works without them.
  useEffect(() => {
    let cancelled = false;

    async function loadSuggestions() {
      try {
        const res = await fetch(
          `${apiUrl}/doctor/sessions/${sessionId}/medicine-suggestions`,
          { headers: { Authorization: `Bearer ${getToken()}` } }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setSuggestions((data.matched ?? []) as SuggestionGroup[]);
        setSuggestionNote(data.disclaimer ?? "");
      } catch {
        // ignore: suggestions are optional
      }
    }

    loadSuggestions();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, sessionId]);

  function resetSafety() {
    setWarnings(null);
    setAcknowledged(false);
  }

  function updateItem(index: number, field: keyof ItemForm, value: string) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
    resetSafety();
  }

  function addItem() {
    setItems((prev) => [...prev, emptyItem()]);
    resetSafety();
  }

  function removeItem(index: number) {
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)));
    resetSafety();
  }

  // Fills only the medicine name. The doctor enters dose, frequency and duration.
  function addSuggestion(name: string) {
    setItems((prev) => {
      const emptyIndex = prev.findIndex((it) => !it.medication_name.trim());
      if (emptyIndex >= 0) {
        return prev.map((it, i) =>
          i === emptyIndex ? { ...it, medication_name: name } : it
        );
      }
      return [...prev, { ...emptyItem(), medication_name: name }];
    });
    resetSafety();
  }

  function cleanedItems() {
    return items
      .filter((it) => it.medication_name.trim())
      .map((it) => ({
        medication_name: it.medication_name.trim(),
        dosage: it.dosage.trim() || null,
        frequency: it.frequency.trim() || null,
        duration: it.duration.trim() || null,
        instructions: it.instructions.trim() || null,
      }));
  }

  async function handleCheck() {
    setError("");
    const cleaned = cleanedItems();
    if (cleaned.length === 0) {
      setError("Add at least one medicine.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        `${apiUrl}/doctor/sessions/${sessionId}/prescription/check`,
        {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ items: cleaned }),
        }
      );
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      const data = await res.json();
      setWarnings(data.warnings as SafetyWarning[]);
      setAcknowledged(false);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleIssue() {
    setError("");
    const cleaned = cleanedItems();
    if (cleaned.length === 0 || warnings === null) return;
    setBusy(true);
    try {
      const res = await fetch(`${apiUrl}/doctor/sessions/${sessionId}/prescription`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          items: cleaned,
          general_advice: advice.trim() || null,
          acknowledge_warnings: acknowledged,
        }),
      });
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      setIssued(await res.json());
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const box: CSSProperties = {
    border: "1px solid #cbd5e1",
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
    background: "#fff",
    color: "#0C3B5A",
  };
  const input: CSSProperties = {
    padding: "6px 8px",
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    fontSize: 14,
    minWidth: 0,
    background: "#fff",
    color: "#0C3B5A",
  };
  const button: CSSProperties = {
    padding: "8px 14px",
    borderRadius: 8,
    border: "none",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  };

  if (loading) {
    return <div style={box}>Loading prescription...</div>;
  }

  // ---------- Already issued ----------
  if (issued) {
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const verifyUrl = `${baseUrl}/verify/${issued.verification_code}`;

    return (
      <div style={box}>
        <h3 style={{ margin: 0 }}>Prescription issued</h3>
        <p style={{ fontSize: 13, color: "#475569" }}>
          Issued {new Date(issued.issued_at).toLocaleString()} ·{" "}
          {issued.is_dispensed ? "Dispensed" : "Active"}
        </p>
        <ol style={{ paddingLeft: 20, listStyle: "decimal" }}>
          {issued.items.map((it, i) => (
            <li key={i} style={{ marginBottom: 6 }}>
              <strong>{it.medication_name}</strong>{" "}
              {[it.dosage, it.frequency, it.duration].filter(Boolean).join(" · ")}
              {it.instructions ? <div style={{ fontSize: 13 }}>{it.instructions}</div> : null}
            </li>
          ))}
        </ol>
        {issued.general_advice ? <p>Advice: {issued.general_advice}</p> : null}

        <div
          style={{
            marginTop: 12,
            background: "#fff",
            display: "inline-block",
            padding: 8,
            border: "1px solid #e2e8f0",
            borderRadius: 8,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${apiUrl}/verify/${issued.verification_code}/qr`}
            alt="Prescription verification QR code"
            width={110}
            height={110}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </div>
        <p style={{ fontSize: 12, color: "#475569", wordBreak: "break-all" }}>
          Verification link: {verifyUrl}
        </p>
      </div>
    );
  }

  // ---------- Not allowed yet ----------
  const canPrescribe = reviewStatus === "reviewed" || reviewStatus === "approved";
  if (!canPrescribe) {
    return (
      <div style={box}>
        <h3 style={{ margin: 0 }}>Prescription</h3>
        <p style={{ fontSize: 14, color: "#475569" }}>
          Mark the clinical summary as reviewed or approved (with doctor notes) before
          issuing a prescription.
        </p>
      </div>
    );
  }

  // ---------- Form ----------
  const hasWarnings = warnings !== null && warnings.length > 0;
  const canIssue = warnings !== null && (!hasWarnings || acknowledged) && !busy;

  return (
    <div style={box}>
      <h3 style={{ margin: 0 }}>Issue prescription</h3>

      {suggestions.length > 0 ? (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            border: "1px solid #cbd5e1",
            borderRadius: 8,
            background: "#f8fafc",
          }}
        >
          <strong style={{ fontSize: 14 }}>Commonly used options</strong>
          <p style={{ fontSize: 12, color: "#475569", margin: "4px 0 8px" }}>
            {suggestionNote}
          </p>
          {suggestions.map((group) => (
            <div key={group.condition} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{group.condition}</div>
              {group.options.map((o, i) => {
                const name = o.brand_name ?? o.ingredient;
                const c = o.flagged ? flagStyle(o) : null;
                return (
                  <div
                    key={`${name}-${i}`}
                    style={{
                      marginTop: 6,
                      padding: 8,
                      borderRadius: 6,
                      border: `1px solid ${c ? c.border : "#e2e8f0"}`,
                      background: c ? c.bg : "#fff",
                      fontSize: 13,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        alignItems: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        <strong>{name}</strong>
                        {o.brand_name ? ` (${o.ingredient})` : ""}
                        {o.form ? `, ${o.form}` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => addSuggestion(name)}
                        style={{
                          ...button,
                          padding: "4px 10px",
                          fontSize: 12,
                          background: "#0369A1",
                          color: "#fff",
                          marginLeft: "auto",
                        }}
                      >
                        Add to prescription
                      </button>
                    </div>
                    {o.note ? <div style={{ color: "#475569" }}>{o.note}</div> : null}
                    {o.warnings.map((w, j) => (
                      <div
                        key={j}
                        style={{ color: c ? c.text : "#334155", fontWeight: 600 }}
                      >
                        {w.message}
                      </div>
                    ))}
                    <div style={{ fontSize: 11, color: "#64748b" }}>
                      Reviewed by: {o.reviewed_by}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {items.map((it, i) => (
        <div
          key={i}
          style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}
        >
          <input
            style={{ ...input, flex: "2 1 180px" }}
            placeholder="Medicine name"
            value={it.medication_name}
            onChange={(e) => updateItem(i, "medication_name", e.target.value)}
          />
          <input
            style={{ ...input, flex: "1 1 90px" }}
            placeholder="Dosage"
            value={it.dosage}
            onChange={(e) => updateItem(i, "dosage", e.target.value)}
          />
          <input
            style={{ ...input, flex: "1 1 110px" }}
            placeholder="Frequency"
            value={it.frequency}
            onChange={(e) => updateItem(i, "frequency", e.target.value)}
          />
          <input
            style={{ ...input, flex: "1 1 90px" }}
            placeholder="Duration"
            value={it.duration}
            onChange={(e) => updateItem(i, "duration", e.target.value)}
          />
          <input
            style={{ ...input, flex: "2 1 180px" }}
            placeholder="Instructions (optional)"
            value={it.instructions}
            onChange={(e) => updateItem(i, "instructions", e.target.value)}
          />
          <button
            type="button"
            onClick={() => removeItem(i)}
            disabled={items.length === 1}
            style={{ ...button, background: "#e2e8f0", color: "#334155" }}
          >
            Remove
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={addItem}
        style={{ ...button, background: "#e2e8f0", color: "#334155", marginTop: 12 }}
      >
        + Add medicine
      </button>

      <textarea
        style={{ ...input, width: "100%", marginTop: 12, minHeight: 60, boxSizing: "border-box" }}
        placeholder="General advice for the patient (optional)"
        value={advice}
        onChange={(e) => setAdvice(e.target.value)}
      />

      {warnings !== null && !hasWarnings ? (
        <div
          style={{
            marginTop: 12,
            padding: 10,
            borderRadius: 8,
            background: "#dcfce7",
            border: "1px solid #16a34a",
            fontSize: 14,
          }}
        >
          No safety warnings found for these medicines.
        </div>
      ) : null}

      {hasWarnings && warnings ? (
        <div style={{ marginTop: 12 }}>
          {warnings.map((w, i) => {
            const s = severityStyle[w.severity] ?? severityStyle.low;
            return (
              <div
                key={i}
                role="alert"
                style={{
                  background: s.bg,
                  border: `1px solid ${s.border}`,
                  borderRadius: 8,
                  padding: 10,
                  marginBottom: 8,
                  fontSize: 14,
                }}
              >
                <strong>{s.label}</strong> · {w.drug}
                <div>{w.message}</div>
              </div>
            );
          })}
          <label style={{ display: "flex", gap: 8, fontSize: 14, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            I have reviewed these warnings and want to proceed. This will be recorded.
          </label>
        </div>
      ) : null}

      {error ? (
        <p role="alert" style={{ color: "#b91c1c", fontSize: 14 }}>
          {error}
        </p>
      ) : null}

      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button
          type="button"
          onClick={handleCheck}
          disabled={busy}
          style={{ ...button, background: "#0369A1", color: "#fff" }}
        >
          {busy ? "Working..." : "Check safety"}
        </button>
        <button
          type="button"
          onClick={handleIssue}
          disabled={!canIssue}
          style={{
            ...button,
            background: canIssue ? "#1d4ed8" : "#94a3b8",
            color: "#fff",
            cursor: canIssue ? "pointer" : "not-allowed",
          }}
        >
          Issue prescription
        </button>
      </div>
    </div>
  );
}