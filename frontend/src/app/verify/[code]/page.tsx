"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8001";

type Item = {
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
};

type VerifyResult =
  | {
      valid: true;
      status: "active" | "dispensed";
      doctor_name: string | null;
      issued_at: string;
      general_advice: string | null;
      items: Item[];
      is_dispensed: boolean;
      dispensed_at: string | null;
    }
  | { valid: false; status: "tampered"; message: string };

type ViewState =
  | { kind: "loading" }
  | { kind: "notfound" }
  | { kind: "error" }
  | { kind: "result"; data: VerifyResult };

export default function VerifyPrescriptionPage() {
  const params = useParams<{ code?: string | string[] }>();
  const rawCode = params?.code;
  const code = Array.isArray(rawCode) ? rawCode[0] : rawCode;

  const [view, setView] = useState<ViewState>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [pharmacistToken, setPharmacistToken] = useState<string | null>(null);
  const [dispensing, setDispensing] = useState(false);
  const [actionError, setActionError] = useState("");

  // The token is read after the page loads, because localStorage
  // does not exist while Next.js renders on the server.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPharmacistToken(localStorage.getItem("pharmacist_access_token"));
    } catch {
      setPharmacistToken(null);
    }
  }, []);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`${API_URL}/verify/${encodeURIComponent(code!)}`, {
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 404) {
          setView({ kind: "notfound" });
          return;
        }
        if (!res.ok) {
          setView({ kind: "error" });
          return;
        }
        setView({ kind: "result", data: (await res.json()) as VerifyResult });
      } catch {
        if (!cancelled) setView({ kind: "error" });
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [code, reloadKey]);

  async function handleDispense() {
    if (!code || !pharmacistToken) return;
    setActionError("");
    setDispensing(true);
    try {
      const res = await fetch(
        `${API_URL}/pharmacy/dispense/${encodeURIComponent(code)}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${pharmacistToken}` },
        }
      );

      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem("pharmacist_access_token");
        setPharmacistToken(null);
        setActionError("Your pharmacist session has expired. Please sign in again.");
        return;
      }
      if (!res.ok && res.status !== 409) {
        setActionError("Could not mark this prescription as dispensed.");
        return;
      }
      if (res.status === 409) {
        const body = await res.json().catch(() => null);
        setActionError(
          typeof body?.detail === "string" ? body.detail : "This prescription cannot be dispensed."
        );
      }
      // Refresh the banner from the server.
      setReloadKey((k) => k + 1);
    } catch {
      setActionError("Could not reach the server.");
    } finally {
      setDispensing(false);
    }
  }

  function handleSignOut() {
    localStorage.removeItem("pharmacist_access_token");
    setPharmacistToken(null);
    setActionError("");
  }

  const page: React.CSSProperties = {
    minHeight: "100vh",
    background: "#f1f8fc",
    padding: "32px 16px", display: "flex", alignItems: "center", justifyContent: "center",
    fontFamily: "inherit",
    color: "#102a43",
  };
  const card: React.CSSProperties = {
    width: "100%", maxWidth: 760,
    margin: 0,
    background: "#fff",
    border: "1px solid #dbe7ee",
    borderRadius: 16,
    padding: 40,
    boxShadow: "0 6px 24px rgba(20,60,90,0.06)",
  };

  function banner(bg: string, border: string, color: string, title: string, text?: string) {
    return (
      <div
        role="status"
        style={{
          background: bg,
          border: `1px solid ${border}`,
          color,
          borderRadius: 12,
          padding: 20,
          marginBottom: 16,
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 21 }}>{title}</div>
        {text ? <div style={{ fontSize: 17, marginTop: 4 }}>{text}</div> : null}
      </div>
    );
  }

  let content: React.ReactNode;

  if (view.kind === "loading") {
    content = <p>Checking prescription...</p>;
  } else if (view.kind === "notfound") {
    content = banner(
      "#fee2e2",
      "#dc2626",
      "#991b1b",
      "Prescription not found",
      "This code does not match any prescription issued by ClinicBot. Do not dispense."
    );
  } else if (view.kind === "error") {
    content = banner(
      "#fef3c7",
      "#d97706",
      "#92400e",
      "Could not verify right now",
      "The verification service could not be reached. Please try again."
    );
  } else if (!view.data.valid) {
    content = banner(
      "#fee2e2",
      "#dc2626",
      "#991b1b",
      "Prescription NOT valid",
      "This prescription does not match its digital signature and may have been altered. Do not dispense."
    );
  } else {
    const d = view.data;
    const dot = " \u00b7 ";
    content = (
      <>
        {d.status === "active"
          ? banner(
              "#dcfce7",
              "#16a34a",
              "#166534",
              "Verified authentic prescription",
              "Active. Not yet dispensed."
            )
          : banner(
              "#fef3c7",
              "#d97706",
              "#92400e",
              "Authentic, but already dispensed",
              d.dispensed_at
                ? `Dispensed on ${new Date(d.dispensed_at).toLocaleString()}.`
                : "This prescription has already been used."
            )}

        <p style={{ margin: "0 0 6px", fontSize: 18 }}>
          <strong>Doctor:</strong> {d.doctor_name ?? "Not available"}
        </p>
        <p style={{ margin: "0 0 20px", fontSize: 18 }}>
          <strong>Issued:</strong> {new Date(d.issued_at).toLocaleString()}
        </p>

        <h2 style={{ fontSize: 16, textTransform: "uppercase", letterSpacing: 1, color: "#60798d" }}>
          Medicines
        </h2>
        <ol style={{ paddingLeft: 20, listStyle: "decimal" }}>
          {d.items.map((it, i) => (
            <li key={i} style={{ marginBottom: 8 }}>
              <strong>{it.medication_name}</strong>
              <div style={{ fontSize: 17 }}>
                {[it.dosage, it.frequency, it.duration].filter(Boolean).join(dot)}
              </div>
              {it.instructions ? (
                <div style={{ fontSize: 18, color: "#475569" }}>{it.instructions}</div>
              ) : null}
            </li>
          ))}
        </ol>

        {d.general_advice ? (
          <p style={{ fontSize: 17 }}>
            <strong>Advice:</strong> {d.general_advice}
          </p>
        ) : null}

        {d.status === "active" && (
          <div
            style={{
              marginTop: 16,
              paddingTop: 16,
              borderTop: "1px solid #dbe7ee",
            }}
          >
            {pharmacistToken ? (
              <>
                <button
                  type="button"
                  onClick={handleDispense}
                  disabled={dispensing}
                  style={{
                    width: "100%",
                    padding: "16px 18px",
                    borderRadius: 10,
                    border: "none",
                    background: dispensing ? "#94a3b8" : "#0f766e",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 18,
                    cursor: dispensing ? "not-allowed" : "pointer",
                  }}
                >
                  {dispensing ? "Marking as dispensed..." : "Mark as dispensed"}
                </button>
                <p style={{ fontSize: 14, color: "#60798d", margin: "8px 0 0" }}>
                  Pharmacist action. This is recorded and cannot be undone.{" "}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    style={{
                      border: "none",
                      background: "none",
                      color: "#1d4ed8",
                      cursor: "pointer",
                      textDecoration: "underline",
                      padding: 0,
                      fontSize: 14,
                    }}
                  >
                    Sign out
                  </button>
                </p>
              </>
            ) : (
              <a
                href={`/pharmacy/login?returnTo=${encodeURIComponent(`/verify/${code ?? ""}`)}`}
                style={{ fontSize: 17, color: "#0f766e", fontWeight: 600 }}
              >
                Pharmacist? Sign in to dispense
              </a>
            )}
          </div>
        )}

        {actionError ? (
          <p role="alert" style={{ color: "#b91c1c", fontSize: 16, marginBottom: 0 }}>
            {actionError}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <main style={page}>
      <div style={card}>
        <h1 style={{ margin: "0 0 6px", fontSize: 32 }}>ClinicBot</h1>
        <p style={{ margin: "0 0 24px", fontSize: 17, color: "#60798d" }}>
          Prescription verification
        </p>
        {content}
      </div>
    </main>
  );
}