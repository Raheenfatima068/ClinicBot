
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

type MedicalHistory = {
  id?: number;
  condition_name: string;
  details: string;
  history_type: string;
};

type Medication = {
  id?: number;
  medication_name: string;
  dosage: string;
  frequency: string;
};

type Allergy = {
  id?: number;
  allergen: string;
  reaction: string;
};

export default function MedicalProfilePage() {
  const router = useRouter();

  const [medicalHistories, setMedicalHistories] =
    useState<MedicalHistory[]>([]);

  const [medications, setMedications] =
    useState<Medication[]>([]);

  const [allergies, setAllergies] =
    useState<Allergy[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Load saved medical profile
  useEffect(() => {
    const fetchMedicalProfile = async () => {
      const token = localStorage.getItem("patient_access_token");

      if (!token) {
        router.push("/patient/login");
        return;
      }

      try {
        const response = await fetch(
          `${API_URL}/patients/medical-profile`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401 || response.status === 403) {
          setError(
            "Unable to access your medical profile. Please sign in and check your consent status."
          );
          setLoading(false);
          return;
        }

        if (!response.ok) {
          throw new Error("Failed to load medical profile.");
        }

        const data = await response.json();

        setMedicalHistories(data.medical_histories || []);
        setMedications(data.medications || []);
        setAllergies(data.allergies || []);
      } catch {
        setError("Unable to load your medical profile. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchMedicalProfile();
  }, [router]);

  // Add medical history
  const addMedicalHistory = () => {
    setMedicalHistories([
      ...medicalHistories,
      {
        condition_name: "",
        details: "",
        history_type: "condition",
      },
    ]);
  };

  // Add medication
  const addMedication = () => {
    setMedications([
      ...medications,
      {
        medication_name: "",
        dosage: "",
        frequency: "",
      },
    ]);
  };

  // Add allergy
  const addAllergy = () => {
    setAllergies([
      ...allergies,
      {
        allergen: "",
        reaction: "",
      },
    ]);
  };

  // Save complete medical profile
  const saveMedicalProfile = async () => {
    setMessage("");
    setError("");

    const token = localStorage.getItem("patient_access_token");

    if (!token) {
      router.push("/patient/login");
      return;
    }

    // Validate required fields
    if (
      medicalHistories.some((item) => !item.condition_name.trim()) ||
      medications.some((item) => !item.medication_name.trim()) ||
      allergies.some((item) => !item.allergen.trim())
    ) {
      setError("Please complete all required fields before saving.");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        medical_histories: medicalHistories.map(
          ({ condition_name, details, history_type }) => ({
            condition_name,
            details,
            history_type,
          })
        ),

        medications: medications.map(
          ({ medication_name, dosage, frequency }) => ({
            medication_name,
            dosage,
            frequency,
          })
        ),

        allergies: allergies.map(({ allergen, reaction }) => ({
          allergen,
          reaction,
        })),
      };

      const response = await fetch(
        `${API_URL}/patients/medical-profile`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to save your medical profile."
        );
      }

      setMessage("Your medical profile has been saved successfully!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while saving."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F0FDFA]">
        <p className="font-semibold text-[#0F766E]">
          Loading your medical profile...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F0FDFA] text-[#1E293B]">

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Logo size={48} subtitle="Clinical Intake Agent" />

          <span className="rounded-full bg-teal-50 px-4 py-2 text-sm font-semibold text-[#0F766E]">
            Patient Portal
          </span>
        </div>
      </header>

      {/* Main Content */}
      <section className="mx-auto max-w-5xl px-5 py-10 sm:px-8">

        <button
          type="button"
          onClick={() => router.push("/patient/intake")}
          className="mb-6 text-sm font-semibold text-[#0F766E] hover:underline"
        >
          ← Back to Patient Intake
        </button>

        <div className="mb-8">
          <span className="rounded-full bg-teal-100 px-4 py-2 text-xs font-bold text-[#0F766E]">
            PATIENT HEALTH RECORD
          </span>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
            My Medical Profile
          </h1>

          <p className="mt-3 max-w-2xl leading-7 text-slate-600">
            Add your medical history, previous surgeries, daily medicines,
            and allergies. Your saved information can be reused during
            future visits.
          </p>
        </div>

        {/* Messages */}
        {message && (
          <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
            {message}
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Medical History */}
        <section className="mb-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                Medical History
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Include chronic conditions, surgeries, and hospitalizations.
              </p>
            </div>

            <button
              type="button"
              onClick={addMedicalHistory}
              className="rounded-xl bg-teal-50 px-4 py-2 text-sm font-bold text-[#0F766E] hover:bg-teal-100"
            >
              + Add History
            </button>
          </div>

          {medicalHistories.length === 0 && (
            <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
              No medical history added yet.
            </p>
          )}

          <div className="space-y-5">
            {medicalHistories.map((item, index) => (
              <div
                key={item.id ?? `history-${index}`}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-bold text-slate-700">
                    History Record {index + 1}
                  </h3>

                  <button
                    type="button"
                    onClick={() =>
                      setMedicalHistories(
                        medicalHistories.filter((_, i) => i !== index)
                      )
                    }
                    className="text-sm font-semibold text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Record Type *
                    </label>

                    <select
                      value={item.history_type}
                      onChange={(e) => {
                        const updated = [...medicalHistories];
                        updated[index].history_type = e.target.value;
                        setMedicalHistories(updated);
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    >
                      <option value="condition">Chronic Condition</option>
                      <option value="surgery">Previous Surgery</option>
                      <option value="hospitalization">Hospitalization</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Condition / Surgery Name *
                    </label>

                    <input
                      value={item.condition_name}
                      onChange={(e) => {
                        const updated = [...medicalHistories];
                        updated[index].condition_name = e.target.value;
                        setMedicalHistories(updated);
                      }}
                      placeholder="e.g. Asthma"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-semibold">
                      Additional Details
                    </label>

                    <textarea
                      value={item.details}
                      onChange={(e) => {
                        const updated = [...medicalHistories];
                        updated[index].details = e.target.value;
                        setMedicalHistories(updated);
                      }}
                      placeholder="Enter diagnosis, dates, or other relevant details..."
                      rows={3}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Medications */}
        <section className="mb-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                Daily Medications
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                List the medicines you currently take.
              </p>
            </div>

            <button
              type="button"
              onClick={addMedication}
              className="rounded-xl bg-teal-50 px-4 py-2 text-sm font-bold text-[#0F766E] hover:bg-teal-100"
            >
              + Add Medication
            </button>
          </div>

          {medications.length === 0 && (
            <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
              No medications added yet.
            </p>
          )}

          <div className="space-y-5">
            {medications.map((item, index) => (
              <div
                key={item.id ?? `medication-${index}`}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-bold text-slate-700">
                    Medication {index + 1}
                  </h3>

                  <button
                    type="button"
                    onClick={() =>
                      setMedications(
                        medications.filter((_, i) => i !== index)
                      )
                    }
                    className="text-sm font-semibold text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Medicine Name *
                    </label>
                    <input
                      value={item.medication_name}
                      onChange={(e) => {
                        const updated = [...medications];
                        updated[index].medication_name = e.target.value;
                        setMedications(updated);
                      }}
                      placeholder="Medicine name"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Dosage
                    </label>
                    <input
                      value={item.dosage}
                      onChange={(e) => {
                        const updated = [...medications];
                        updated[index].dosage = e.target.value;
                        setMedications(updated);
                      }}
                      placeholder="e.g. 10 mg"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Frequency
                    </label>
                    <input
                      value={item.frequency}
                      onChange={(e) => {
                        const updated = [...medications];
                        updated[index].frequency = e.target.value;
                        setMedications(updated);
                      }}
                      placeholder="e.g. Once daily"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Allergies */}
        <section className="mb-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                Allergies
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Add any known food, medicine, or other allergies.
              </p>
            </div>

            <button
              type="button"
              onClick={addAllergy}
              className="rounded-xl bg-teal-50 px-4 py-2 text-sm font-bold text-[#0F766E] hover:bg-teal-100"
            >
              + Add Allergy
            </button>
          </div>

          {allergies.length === 0 && (
            <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
              No allergies added yet.
            </p>
          )}

          <div className="space-y-5">
            {allergies.map((item, index) => (
              <div
                key={item.id ?? `allergy-${index}`}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-bold text-slate-700">
                    Allergy {index + 1}
                  </h3>

                  <button
                    type="button"
                    onClick={() =>
                      setAllergies(
                        allergies.filter((_, i) => i !== index)
                      )
                    }
                    className="text-sm font-semibold text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Allergen *
                    </label>
                    <input
                      value={item.allergen}
                      onChange={(e) => {
                        const updated = [...allergies];
                        updated[index].allergen = e.target.value;
                        setAllergies(updated);
                      }}
                      placeholder="e.g. Peanuts"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Reaction
                    </label>
                    <input
                      value={item.reaction}
                      onChange={(e) => {
                        const updated = [...allergies];
                        updated[index].reaction = e.target.value;
                        setAllergies(updated);
                      }}
                      placeholder="e.g. Skin rash"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Information Note */}
        <div className="mb-7 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm leading-6 text-amber-800">
            <strong>Important:</strong> Please provide accurate medical
            information. This profile supports clinical documentation and
            does not replace professional medical advice.
          </p>
        </div>

        {/* Save Button */}
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:justify-end">

          <button
            type="button"
            onClick={() => router.push("/patient/intake")}
            className="rounded-xl border border-slate-300 bg-white px-6 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Back to Intake
          </button>

          <button
            type="button"
            onClick={saveMedicalProfile}
            disabled={saving}
            className="rounded-xl bg-[#0F766E] px-8 py-3 font-bold text-white shadow-lg shadow-teal-900/10 transition hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Medical Profile"}
          </button>

        </div>

      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white px-5 py-5 text-center">
        <p className="text-xs text-slate-400">
          © 2026 ClinicBot · Clinical Intake & Documentation Portal
        </p>
      </footer>

    </main>
  );
}
