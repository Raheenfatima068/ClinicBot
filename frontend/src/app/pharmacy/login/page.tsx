"use client";

import { FormEvent, useState, useSyncExternalStore } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

// Reads the role from the token for display only.
// The backend still checks the role on every dispense request.
function roleFromToken(token: string): string | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role ?? null;
  } catch {
    return null;
  }
}

// The URL is not known on the server, so the server snapshot is always false.
// After hydration React switches to the real value, with no mismatch.
function subscribeNoop() {
  return () => {};
}

function readDoneFlag() {
  return new URLSearchParams(window.location.search).get("done") === "1";
}

export default function PharmacyLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const done = useSyncExternalStore(subscribeNoop, readDoneFlag, () => false);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          typeof data?.detail === "string"
            ? data.detail
            : "Login failed. Please check your email and password."
        );
      }

      const token = data?.access_token;
      if (typeof token !== "string" || !token) {
        throw new Error("The server did not return a valid access token.");
      }
      if (roleFromToken(token) !== "pharmacist") {
        throw new Error("This account is not a pharmacist account.");
      }

      localStorage.setItem("pharmacist_access_token", token);

      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      window.location.href =
        returnTo && returnTo.startsWith("/verify/")
          ? returnTo
          : "/pharmacy/login?done=1";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  const field = {
    width: "100%",
    padding: "14px 16px",
    border: "1px solid #cbd5e1",
    borderRadius: 10,
    fontSize: 17,
    marginTop: 6,
    boxSizing: "border-box" as const,
  };

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#f1f5f9",
        padding: 24,
        fontFamily: "inherit",
        color: "#0C3B5A",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 560,
          background: "#fff",
          border: "1px solid #cbd5e1",
          borderRadius: 18,
          padding: 40,
        }}
      >
        <h1 style={{ fontSize: 32, margin: "0 0 6px" }}>Pharmacist login</h1>
        <p style={{ fontSize: 17, color: "#475569", margin: "0 0 24px" }}>
          Sign in to mark verified prescriptions as dispensed.
        </p>

        {done && (
          <p style={{ background: "#dcfce7", border: "1px solid #16a34a", borderRadius: 8, padding: 14, fontSize: 16 }}>
            Signed in. Scan a prescription QR code to open its verification page.
          </p>
        )}

        <form onSubmit={handleLogin}>
          <label style={{ fontSize: 17 }}>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={field} />
          </label>
          <label style={{ fontSize: 17, display: "block", marginTop: 18 }}>
            Password
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} style={field} />
          </label>

          {error && (
            <p role="alert" style={{ color: "#b91c1c", fontSize: 16 }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{ marginTop: 24, width: "100%", padding: "15px 16px", borderRadius: 10, border: "none", background: "#0369A1", color: "#fff", fontWeight: 600, fontSize: 17, cursor: "pointer" }}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}