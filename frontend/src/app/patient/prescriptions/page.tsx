"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

type Item = {
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
};

type Rx = {
  id: number;
  session_id: number;
  doctor_name: string | null;
  issued_at: string;
  general_advice: string | null;
  is_dispensed: boolean;
  verification_code: string;
  items: Item[];
};

export default function PatientPrescriptionsPage() {
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [error, setError] = useState("");
  const [list, setList] = useState<Rx[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const token = localStorage.getItem("patient_access_token");
      if (!token) {
        setNeedsLogin(true);
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${API_URL}/patients/prescriptions`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        if (res.status === 401) {
          setNeedsLogin(true);
        } else if (!res.ok) {
          setError("Could not load your prescriptions.");
        } else {
          const data = await res.json();
          setList(data.prescriptions ?? []);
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
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#f1f5f9",
        padding: 16,
        fontFamily: "inherit",
        color: "#0C3B5A",
      }}
    >
      <style>{`
        @media print {
          .no-print { display: none !important; }
          main { background: #fff !important; padding: 0 !important; }
          .rx-card { break-inside: avoid; box-shadow: none !important; }
        }
      `}</style>

      <div style={{ maxWidth: 640, margin: "24px auto" }}>
        <div
          className="no-print"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
        >
          <h1 style={{ fontSize: 22, margin: 0 }}>My prescriptions</h1>
          <a href="/patient" style={{ fontSize: 14, color: "#0369A1" }}>
            Back
          </a>
        </div>

        {loading && <p>Loading...</p>}

        {!loading && needsLogin && (
          <p>
            Please{" "}
            <a href="/patient/login" style={{ color: "#1d4ed8" }}>
              log in
            </a>{" "}
            to see your prescriptions.
          </p>
        )}

        {!loading && error && (
          <p role="alert" style={{ color: "#b91c1c" }}>
            {error}
          </p>
        )}

        {!loading && !needsLogin && !error && list.length === 0 && (
          <p>You have no prescriptions yet.</p>
        )}

        {list.map((rx) => (
          <div
            key={rx.id}
            className="rx-card"
            style={{
              background: "#fff",
              border: "1px solid #cbd5e1",
              borderRadius: 12,
              padding: 18,
              marginTop: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>ClinicBot prescription</div>
                <div style={{ fontSize: 13, color: "#475569" }}>
                  {rx.doctor_name ?? "Doctor"} · {new Date(rx.issued_at).toLocaleDateString()}
                </div>
              </div>
              <span
                style={{
                  alignSelf: "flex-start",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: rx.is_dispensed ? "#fef3c7" : "#dcfce7",
                  color: rx.is_dispensed ? "#92400e" : "#166534",
                }}
              >
                {rx.is_dispensed ? "Dispensed" : "Active"}
              </span>
            </div>

            <ol style={{ paddingLeft: 20, listStyle: "decimal", marginTop: 14 }}>
              {rx.items.map((it, i) => (
                <li key={i} style={{ marginBottom: 8 }}>
                  <strong>{it.medication_name}</strong>{" "}
                  {[it.dosage, it.frequency, it.duration].filter(Boolean).join(" · ")}
                  {it.instructions ? (
                    <div style={{ fontSize: 13, color: "#475569" }}>{it.instructions}</div>
                  ) : null}
                </li>
              ))}
            </ol>

            {rx.general_advice ? (
              <p style={{ fontSize: 14 }}>
                <strong>Advice:</strong> {rx.general_advice}
              </p>
            ) : null}

            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 8 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${API_URL}/verify/${rx.verification_code}/qr`}
                alt="Prescription QR code"
                width={120}
                height={120}
                style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 6 }}
              />
              <div style={{ fontSize: 12, color: "#475569" }}>
                Show this QR code at the pharmacy. They can scan it to confirm the prescription
                is genuine.
              </div>
            </div>

            <button
              type="button"
              className="no-print"
              onClick={() => window.print()}
              style={{
                marginTop: 14,
                padding: "8px 14px",
                borderRadius: 8,
                border: "none",
                background: "#0369A1",
                color: "#fff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Print
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}