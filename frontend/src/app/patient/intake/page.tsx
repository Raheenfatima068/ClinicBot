"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useRouter } from "next/navigation";
// SPEECH: voice input hook (file sits next to this page)
import { useSpeechToText } from "./useSpeechToText";

// ==============================
// TYPES
// ==============================

type QuestionResponse = {
  question?: string;
  field?: string;
};

type SavedAnswer = {
  field: string;
  question: string;
  answer: string;
};

type ApiResponse = {
  message?: string;
  detail?: string | object;
  id?: number;
  display_number?: number;
  question?: string;
  field?: string;
  answer?: string;
  valid?: boolean;
  session_id?: number;
  status?: string;
  answers?: SavedAnswer[];
  updated?: boolean;
};

type IntakeSession = {
  id: number;
  display_number: number;
  patient_id: number;
  chief_complaint: string | null;
  symptom_duration: string | null;
  previous_experience?: string | null;
  status: string;
};

type ClinicalSummaryResponse = {
  session_id: number;
  summary_id: number;
  review_status: string;
  summary: string;
  generation_status?: string;
  ai_generated?: boolean;
  fallback_used?: boolean;
  message?: string;
  doctor_notes?: string | null;
  created_at?: string;
  updated_at?: string;
};

// ==============================
// CONSTANTS
// ==============================

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

const ACTIVE_INTAKE_SESSION_KEY =
  "clinicbot_active_intake_session_id";

// Seven-question progress.
const progressMap: Record<string, number> = {
  chief_complaint: 14,
  symptom_duration: 29,
  symptoms: 43,
  medical_history: 57,
  medications: 71,
  allergies: 86,
  previous_experience: 100,
  complete: 100,
};

// ==============================
// HELPER FUNCTIONS
// ==============================

function getErrorMessage(
  data: ApiResponse | null,
  fallback: string
): string {
  if (!data) {
    return fallback;
  }

  if (typeof data.detail === "string") {
    return data.detail;
  }

  if (data.message) {
    return data.message;
  }

  if (data.detail && typeof data.detail === "object") {
    return JSON.stringify(data.detail);
  }

  return fallback;
}

async function readApiResponse(
  response: Response
): Promise<ApiResponse | null> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function formatStatus(status: string): string {
  if (!status) {
    return "Unknown";
  }

  return status
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase()
    );
}

function getStatusClasses(status: string): string {
  switch (status.toLowerCase()) {
    case "approved":
      return "bg-green-100 text-green-700";

    case "reviewed":
      return "bg-blue-100 text-blue-700";

    case "pending":
      return "bg-amber-100 text-amber-700";

    default:
      return "bg-slate-100 text-slate-700";
  }
}

function getStatusMessage(status: string): string {
  switch (status.toLowerCase()) {
    case "approved":
      return "Your doctor has reviewed and approved your summary. You are ready for your consultation.";

    case "reviewed":
      return "Your doctor has reviewed your summary. Bring any questions to your consultation.";

    default:
      return "Your summary is waiting for your doctor's review. This page will show the new status once it is reviewed.";
  }
}

// ==============================
// MAIN COMPONENT
// ==============================

export default function PatientIntakePage() {
  const router = useRouter();

  const [token, setToken] = useState<string | null>(null);

  // Actual database session ID.
  // Used for all API requests and QR validation.
  const [sessionId, setSessionId] = useState<number | null>(null);

  // Patient-friendly session number.
  // Used only for displaying the session number.
  const [sessionDisplayNumber, setSessionDisplayNumber] =
    useState<number | null>(null);

  const [question, setQuestion] = useState(
    "Loading your intake session..."
  );

  const [answer, setAnswer] = useState("");
  const [currentField, setCurrentField] = useState("");

  const [answerHistory, setAnswerHistory] = useState<
    SavedAnswer[]
  >([]);

  const [editingPrevious, setEditingPrevious] = useState(false);

  const [progress, setProgress] = useState(0);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);

  const [clinicalSummary, setClinicalSummary] =
    useState<ClinicalSummaryResponse | null>(null);

  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryMessage, setSummaryMessage] = useState("");

  const [existingSessionView, setExistingSessionView] =
    useState(false);

  const sessionStartRef = useRef(false);

  // SPEECH: language choice and the speech-to-text hook.
  // Finished sentences are appended to the answer text box.
  const [speechLang, setSpeechLang] = useState("en-US");

  const speech = useSpeechToText(speechLang, (text) =>
    setAnswer((previous) =>
      (previous ? previous.trimEnd() + " " : "") + text.trim()
    )
  );

  // ==============================
  // SAVE SESSION ID
  // ==============================

  const saveSessionIdToUrl = useCallback(
    (currentSessionId: number) => {
      localStorage.setItem(
        ACTIVE_INTAKE_SESSION_KEY,
        String(currentSessionId)
      );

      const currentUrl = new URL(window.location.href);

      currentUrl.searchParams.set(
        "session_id",
        String(currentSessionId)
      );

      currentUrl.searchParams.delete("qr_token");

      window.history.replaceState(
        window.history.state,
        "",
        `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
      );
    },
    []
  );

  // ==============================
  // RESTORE LOGIN TOKEN
  // ==============================

  useEffect(() => {
    let cancelled = false;

    const restoreToken = () => {
      const storedToken = localStorage.getItem(
        "patient_access_token"
      );

      if (!storedToken) {
        const currentUrl =
          window.location.pathname + window.location.search;

        router.replace(
          `/patient/login?returnTo=${encodeURIComponent(currentUrl)}`
        );

        return;
      }

      if (!cancelled) {
        setToken(storedToken);
      }
    };

    restoreToken();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // ==============================
  // FETCH CLINICAL SUMMARY
  // ==============================

  const fetchClinicalSummary = useCallback(
    async (
      accessToken: string,
      currentSessionId: number,
      generateIfMissing = true
    ) => {
      setSummaryLoading(true);
      setSummaryMessage("");
      setClinicalSummary(null);

      const summaryUrl =
        `${API_BASE_URL}/ai/sessions/${currentSessionId}/soap-summary`;

      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      };

      const wait = (milliseconds: number) =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, milliseconds);
        });

      try {
        let response = await fetch(summaryUrl, {
          method: "GET",
          headers,
          cache: "no-store",
        });

        if (response.status === 404) {
          const missingBody = await response
            .clone()
            .json()
            .catch(() => null);

          const detail =
            typeof missingBody?.detail === "string"
              ? missingBody.detail.toLowerCase()
              : "";

          if (detail.includes("session not found")) {
            throw new Error(
              "This intake session was not found."
            );
          }

          if (!generateIfMissing) {
            throw new Error(
              "The saved clinical summary could not be found."
            );
          }

          const generateResponse = await fetch(summaryUrl, {
            method: "POST",
            headers,
          });

          if (!generateResponse.ok) {
            const body = await readApiResponse(
              generateResponse
            );

            throw new Error(
              getErrorMessage(
                body,
                `Summary generation failed (${generateResponse.status}).`
              )
            );
          }
        }

        // Poll while background summary generation is running.
        for (let attempt = 0; attempt < 20; attempt++) {
          if (attempt > 0 || response.status === 404) {
            await wait(1500);

            response = await fetch(summaryUrl, {
              method: "GET",
              headers,
              cache: "no-store",
            });
          }

          if (response.status === 404) {
            continue;
          }

          if (!response.ok) {
            const body = await readApiResponse(response);

            if (response.status === 401) {
              throw new Error(
                "Your login session has expired. Please log in again."
              );
            }

            if (response.status === 403) {
              throw new Error(
                "You do not have permission to view this clinical summary."
              );
            }

            throw new Error(
              getErrorMessage(
                body,
                `Could not load the clinical summary (${response.status}).`
              )
            );
          }

          const data =
            (await response.json()) as ClinicalSummaryResponse;

          const generationStatus =
            data.generation_status?.toLowerCase();

          if (generationStatus === "failed") {
            throw new Error(
              data.message ||
                "Clinical summary generation failed. Please try again."
            );
          }

          if (
            generationStatus === "pending" ||
            generationStatus === "processing"
          ) {
            continue;
          }

          if (
            typeof data.summary !== "string" ||
            !data.summary.trim()
          ) {
            continue;
          }

          setClinicalSummary(data);
          setSummaryMessage("");
          return;
        }

        throw new Error(
          "The clinical summary is still being generated. Please try again shortly."
        );
      } catch (err) {
        setClinicalSummary(null);

        setSummaryMessage(
          err instanceof Error
            ? err.message
            : "Unable to load the clinical summary."
        );
      } finally {
        setSummaryLoading(false);
      }
    },
    []
  );

  // ==============================
  // GET NEXT QUESTION
  // ==============================

  const getNextQuestion = useCallback(
    async (
      accessToken: string,
      currentSessionId: number
    ) => {
      try {
        setError("");

        const response = await fetch(
          `${API_BASE_URL}/conversation/sessions/${currentSessionId}/next-question`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: "application/json",
            },
            cache: "no-store",
          }
        );

        const data = (await readApiResponse(
          response
        )) as QuestionResponse | null;

        if (!response.ok) {
          throw new Error(
            getErrorMessage(
              data as ApiResponse | null,
              "Unable to load the next question."
            )
          );
        }

        if (!data?.question || !data?.field) {
          throw new Error(
            "The server returned an invalid question."
          );
        }

        setQuestion(data.question);
        setCurrentField(data.field);
        setProgress(progressMap[data.field] ?? 0);

        if (data.field === "complete") {
          setProgress(100);
          setCompleted(true);
          setEditingPrevious(false);

          await fetchClinicalSummary(
            accessToken,
            currentSessionId,
            true
          );
        } else {
          setCompleted(false);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load the next question."
        );
      }
    },
    [fetchClinicalSummary]
  );

  // ==============================
  // LOAD EXISTING SESSION
  // ==============================

  const loadExistingSession = useCallback(
    async (
      accessToken: string,
      existingSessionId: number
    ) => {
      if (
        !Number.isSafeInteger(existingSessionId) ||
        existingSessionId <= 0
      ) {
        setError("The requested session ID is invalid.");
        setLoading(false);
        sessionStartRef.current = false;
        return;
      }

      try {
        setLoading(true);
        setError("");
        setAnswer("");
        setSessionId(null);
        setSessionDisplayNumber(null);
        setCurrentField("");
        setAnswerHistory([]);
        setEditingPrevious(false);
        setProgress(0);
        setCompleted(false);
        setExistingSessionView(false);
        setClinicalSummary(null);
        setSummaryMessage("");
        setQuestion("Loading your saved intake...");

        const response = await fetch(
          `${API_BASE_URL}/intake/sessions`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: "application/json",
            },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          const data = await readApiResponse(response);

          throw new Error(
            getErrorMessage(
              data,
              `Unable to load your sessions (${response.status}).`
            )
          );
        }

        const sessions =
          (await response.json()) as IntakeSession[];

        if (!Array.isArray(sessions)) {
          throw new Error(
            "The server returned an invalid session list."
          );
        }

        const existingSession = sessions.find(
          (session) => session.id === existingSessionId
        );

        if (!existingSession) {
          localStorage.removeItem(ACTIVE_INTAKE_SESSION_KEY);

          const staleUrl = new URL(window.location.href);
          staleUrl.searchParams.delete("session_id");

          window.history.replaceState(
            window.history.state,
            "",
            `${staleUrl.pathname}${staleUrl.search}${staleUrl.hash}`
          );

          throw new Error(
            `Intake session #${existingSessionId} was not found in your patient account.`
          );
        }

        // Store the actual database ID.
        setSessionId(existingSession.id);

        // Store the patient-facing display number.
        setSessionDisplayNumber(
          existingSession.display_number
        );

        saveSessionIdToUrl(existingSession.id);

        // Retrieve all previously saved answers.
        const answersResponse = await fetch(
          `${API_BASE_URL}/conversation/sessions/${existingSession.id}/answers`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: "application/json",
            },
            cache: "no-store",
          }
        );

        const answersData =
          await readApiResponse(answersResponse);

        if (!answersResponse.ok) {
          throw new Error(
            getErrorMessage(
              answersData,
              "Unable to retrieve your saved answers."
            )
          );
        }

        const savedAnswers = Array.isArray(
          answersData?.answers
        )
          ? answersData.answers
          : [];

        setAnswerHistory(savedAnswers);

        // Retrieve the next unanswered question.
        const questionResponse = await fetch(
          `${API_BASE_URL}/conversation/sessions/${existingSession.id}/next-question`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: "application/json",
            },
            cache: "no-store",
          }
        );

        const questionData =
          await readApiResponse(questionResponse);

        if (!questionResponse.ok) {
          throw new Error(
            getErrorMessage(
              questionData,
              "Unable to check the saved intake status."
            )
          );
        }

        if (
          !questionData?.field ||
          typeof questionData.field !== "string"
        ) {
          throw new Error(
            "The server returned an invalid intake status."
          );
        }

        const isComplete =
          questionData.field === "complete";

        setQuestion(
          questionData.question ?? "Saved intake session"
        );

        setCurrentField(questionData.field);

        setCompleted(isComplete);
        setExistingSessionView(isComplete);
        setProgress(progressMap[questionData.field] ?? 0);

        if (isComplete) {
          await fetchClinicalSummary(
            accessToken,
            existingSession.id,
            true
          );
        }
      } catch (err) {
        sessionStartRef.current = false;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to reopen the saved intake session."
        );
      } finally {
        setLoading(false);
      }
    },
    [fetchClinicalSummary, saveSessionIdToUrl]
  );

  // ==============================
  // VALIDATE QR SESSION
  // ==============================

  const validateAndLoadQrSession = useCallback(
    async (
      accessToken: string,
      requestedSessionId: number,
      qrToken: string
    ) => {
      try {
        setLoading(true);
        setError("");

        if (
          !Number.isSafeInteger(requestedSessionId) ||
          requestedSessionId <= 0
        ) {
          throw new Error(
            "The QR code contains an invalid session ID."
          );
        }

        if (!qrToken.trim()) {
          throw new Error("The QR code token is missing.");
        }

        const response = await fetch(
          `${API_BASE_URL}/intake/qr/validate`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              token: qrToken,
            }),
            cache: "no-store",
          }
        );

        const data = await readApiResponse(response);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(
              data,
              "This QR code is invalid, expired, or has already been used."
            )
          );
        }

        if (!data || data.valid !== true) {
          throw new Error(
            "QR code validation was unsuccessful."
          );
        }

        if (data.session_id !== requestedSessionId) {
          throw new Error(
            "The QR code does not match the requested intake session."
          );
        }

        await loadExistingSession(
          accessToken,
          requestedSessionId
        );
      } catch (err) {
        sessionStartRef.current = false;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to validate the QR code."
        );

        setLoading(false);
      }
    },
    [loadExistingSession]
  );

  // ==============================
  // CREATE NEW SESSION
  // ==============================

  const createSession = useCallback(
    async (accessToken: string) => {
      try {
        setLoading(true);
        setError("");
        setAnswer("");
        setSessionId(null);
        setSessionDisplayNumber(null);
        setCurrentField("");
        setAnswerHistory([]);
        setEditingPrevious(false);
        setProgress(0);
        setCompleted(false);
        setClinicalSummary(null);
        setSummaryMessage("");
        setExistingSessionView(false);

        const response = await fetch(
          `${API_BASE_URL}/intake/sessions`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: "application/json",
            },
          }
        );

        const data = await readApiResponse(response);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(
              data,
              "Unable to create your intake session."
            )
          );
        }

        if (
          !data ||
          typeof data.id !== "number" ||
          typeof data.display_number !== "number"
        ) {
          throw new Error(
            "The server did not return a valid intake session ID or display number."
          );
        }

        // Keep the original database ID for backend operations.
        saveSessionIdToUrl(data.id);
        setSessionId(data.id);

        // Set the friendly patient-facing number.
        setSessionDisplayNumber(data.display_number);

        await getNextQuestion(accessToken, data.id);
      } catch (err) {
        sessionStartRef.current = false;

        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while starting your intake."
        );
      } finally {
        setLoading(false);
      }
    },
    [getNextQuestion, saveSessionIdToUrl]
  );

  // ==============================
  // INITIAL SESSION RESTORATION
  // ==============================

  useEffect(() => {
    if (!token || sessionStartRef.current) {
      return;
    }

    sessionStartRef.current = true;

    const params = new URLSearchParams(
      window.location.search
    );

    const urlSessionId = params.get("session_id");

    const storedSessionId = localStorage.getItem(
      ACTIVE_INTAKE_SESSION_KEY
    );

    const requestedSessionId =
      urlSessionId || storedSessionId;

    const qrToken = params.get("qr_token");

    const startSession = async () => {
      if (requestedSessionId !== null) {
        const parsedSessionId = Number(requestedSessionId);

        if (qrToken) {
          await validateAndLoadQrSession(
            token,
            parsedSessionId,
            qrToken
          );
        } else {
          await loadExistingSession(
            token,
            parsedSessionId
          );
        }

        return;
      }

      if (qrToken) {
        setError(
          "The QR code is missing its intake session ID."
        );
        setLoading(false);
        sessionStartRef.current = false;
        return;
      }

      await createSession(token);
    };

    void startSession();
  }, [
    token,
    createSession,
    loadExistingSession,
    validateAndLoadQrSession,
  ]);

  // ==============================
  // RETRY SESSION
  // ==============================

  async function retrySession() {
    if (!token || loading) {
      return;
    }

    const params = new URLSearchParams(
      window.location.search
    );

    const requestedSessionId =
      params.get("session_id") ||
      localStorage.getItem(ACTIVE_INTAKE_SESSION_KEY);

    const qrToken = params.get("qr_token");

    if (requestedSessionId !== null) {
      sessionStartRef.current = true;

      const parsedSessionId = Number(requestedSessionId);

      if (qrToken) {
        await validateAndLoadQrSession(
          token,
          parsedSessionId,
          qrToken
        );
      } else {
        await loadExistingSession(
          token,
          parsedSessionId
        );
      }

      return;
    }

    sessionStartRef.current = true;
    await createSession(token);
  }

  // ==============================
  // PREVIOUS BUTTON
  // ==============================

  function handlePrevious() {
    // SPEECH: stop the microphone before changing question.
    speech.stop();

    if (
      answerHistory.length === 0 ||
      submitting ||
      completed
    ) {
      return;
    }

    // Get the most recently saved answer.
    const previousAnswer =
      answerHistory[answerHistory.length - 1];

    // Remove it from the local history temporarily.
    setAnswerHistory((previous) =>
      previous.slice(0, -1)
    );

    // Display its question and saved answer.
    setCurrentField(previousAnswer.field);
    setQuestion(previousAnswer.question);
    setAnswer(previousAnswer.answer);

    // Update the progress indicator.
    setProgress(
      progressMap[previousAnswer.field] ?? 0
    );

    setCompleted(false);
    setExistingSessionView(false);
    setEditingPrevious(true);
    setError("");
  }

  // ==============================
  // SUBMIT / UPDATE ANSWER
  // ==============================

  async function submitAnswer(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    // SPEECH: stop the microphone so it cannot write into the next answer.
    speech.stop();

    if (existingSessionView) {
      setError(
        "This completed intake session cannot be edited."
      );
      return;
    }

    if (!token || sessionId === null) {
      setError("Your intake session is not available.");
      return;
    }

    if (!currentField) {
      setError("The current question field is missing.");
      return;
    }

    const trimmedAnswer = answer.trim();

    if (!trimmedAnswer) {
      setError("Please enter an answer before continuing.");
      return;
    }

    try {
      setSubmitting(true);
      setError("");

      const answerUrl =
        `${API_BASE_URL}/conversation/sessions/${sessionId}/answer` +
        `?answer=${encodeURIComponent(trimmedAnswer)}` +
        `&field=${encodeURIComponent(currentField)}`;

      const response = await fetch(answerUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });

      const data = await readApiResponse(response);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(
            data,
            "Unable to save your answer."
          )
        );
      }

      // Save or replace the answer in local history.
      setAnswerHistory((previous) => {
        const updatedHistory = previous.filter(
          (item) => item.field !== currentField
        );

        return [
          ...updatedHistory,
          {
            field: currentField,
            question,
            answer: trimmedAnswer,
          },
        ];
      });

      setAnswer("");
      setEditingPrevious(false);

      // Load the next unanswered question.
      await getNextQuestion(token, sessionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save your answer."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ==============================
  // START A NEW INTAKE
  // ==============================

  async function startNewIntake() {
    if (!token || loading || submitting) {
      return;
    }

    const confirmed = window.confirm(
      "Start a new intake session? Your previous session will remain saved."
    );

    if (!confirmed) {
      return;
    }

    localStorage.removeItem(
      ACTIVE_INTAKE_SESSION_KEY
    );

    const currentUrl = new URL(window.location.href);

    currentUrl.searchParams.delete("session_id");
    currentUrl.searchParams.delete("qr_token");

    window.history.replaceState(
      window.history.state,
      "",
      `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
    );

    sessionStartRef.current = true;

    await createSession(token);
  }

  // ==============================
  // LOGOUT
  // ==============================

  function logout() {
    localStorage.removeItem("patient_access_token");
    localStorage.removeItem(ACTIVE_INTAKE_SESSION_KEY);

    router.replace("/patient/login");
  }

  // ==============================
  // REFRESH STATUS WHEN PATIENT RETURNS
  // ==============================

  useEffect(() => {
    if (!completed || !token || sessionId === null) {
      return;
    }

    const refreshOnFocus = () => {
      if (
        document.visibilityState === "visible" &&
        clinicalSummary?.review_status?.toLowerCase() ===
          "pending"
      ) {
        void fetchClinicalSummary(token, sessionId, false);
      }
    };

    document.addEventListener(
      "visibilitychange",
      refreshOnFocus
    );

    return () =>
      document.removeEventListener(
        "visibilitychange",
        refreshOnFocus
      );
  }, [
    completed,
    token,
    sessionId,
    clinicalSummary,
    fetchClinicalSummary,
  ]);

  // ==============================
  // LIVE STATUS: poll every 10 s while the review is pending
  // ==============================

  useEffect(() => {
    if (!completed || !token || sessionId === null) {
      return;
    }

    if (clinicalSummary?.review_status?.toLowerCase() !== "pending") {
      return;
    }

    const url = `${API_BASE_URL}/ai/sessions/${sessionId}/soap-summary`;

    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible") {
        return;
      }

      try {
        const response = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          cache: "no-store",
        });

        if (!response.ok) {
          return;
        }

        const data = (await response.json()) as ClinicalSummaryResponse;

        if (typeof data.summary !== "string" || !data.summary.trim()) {
          return;
        }

        setClinicalSummary((current) =>
          current
            ? {
                ...current,
                review_status: data.review_status,
                doctor_notes: data.doctor_notes ?? null,
                updated_at: data.updated_at,
              }
            : current
        );
      } catch {
        // Ignore a failed poll; the next one will try again.
      }
    }, 10000);

    return () => window.clearInterval(timer);
  }, [completed, token, sessionId, clinicalSummary?.review_status]);
  // ==============================
  // PAGE UI
  // ==============================

  // Seven intake steps.
  const intakeSteps = [
    { field: "chief_complaint", label: "Concern" },
    { field: "symptom_duration", label: "Duration" },
    { field: "symptoms", label: "Symptoms" },
    { field: "medical_history", label: "History" },
    { field: "medications", label: "Medication" },
    { field: "allergies", label: "Allergies" },
    {
      field: "previous_experience",
      label: "Previous Experience",
    },
  ];

  const activeStepIndex = intakeSteps.findIndex(
    (step) => step.field === currentField
  );

  return (
    <main className="min-h-screen bg-[#F0FDFA] text-slate-800">
      {/* Top navigation */}
      <header className="sticky top-0 z-20 border-b border-teal-100/80 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-[1800px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-6 w-6"
                aria-hidden="true"
              >
                <path
                  d="M12 3v18M3 12h18"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M7 7.5c1.2-1.2 2.8-1.8 5-1.8s3.8.6 5 1.8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  opacity=".65"
                />
              </svg>
            </div>
            <div>
              <p className="text-xl font-extrabold tracking-tight text-slate-900">
                Clinic<span className="text-teal-700">Bot</span>
              </p>
              <p className="text-xs font-medium tracking-wide text-slate-500">
                CLINICAL INTAKE AGENT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 sm:inline-flex">
              Patient Portal
            </span>

            {/* NEW: link to the patient's prescriptions page */}
            <button
              type="button"
              onClick={() => {
                window.location.href = "/patient/prescriptions";
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-semibold text-teal-800 shadow-sm transition hover:bg-teal-100 sm:px-4"
            >
              My prescriptions
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 sm:px-4"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  d="M10 17l5-5-5-5M15 12H3m9-8h5a2 2 0 012 2v12a2 2 0 01-2 2h-5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Page introduction */}
        <div className="mb-7">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-100 bg-white/80 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-teal-800 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-teal-600" />
            Pre-consultation
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Let&apos;s understand your health.
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
                Answer a few questions so your healthcare provider can
                review your information before your consultation.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 sm:pb-1">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4 text-teal-700"
                aria-hidden="true"
              >
                <path
                  d="M12 3l7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 12l2 2 4-4"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Your information is handled securely
            </div>
          </div>
        </div>

        {/* Main intake card */}
        <section className="overflow-hidden rounded-3xl border border-teal-100 bg-white shadow-[0_18px_55px_rgba(15,118,110,0.08)]">
          {/* Card heading */}
          <div className="border-b border-slate-100 bg-gradient-to-r from-white via-white to-teal-50/70 px-5 py-5 sm:px-8 sm:py-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  Your health information
                </h2>
                <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                  {sessionDisplayNumber !== null
                    ? `Intake session #${sessionDisplayNumber}`
                    : "Preparing your secure intake session"}
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${
                  completed
                    ? "bg-green-50 text-green-700 ring-1 ring-inset ring-green-200"
                    : "bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-100"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    completed ? "bg-green-600" : "bg-teal-600"
                  }`}
                />
                {completed ? "Completed" : "In progress"}
              </span>
            </div>

            {/* Progress */}
            <div className="mt-6">
              <div className="mb-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-700">
                  Your progress
                </span>
                <span className="font-bold tabular-nums text-teal-800">
                  {progress}% complete
                </span>
              </div>

              <div
                className="h-2.5 overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Intake progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-teal-700 to-teal-400 transition-all duration-500 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>

              {/* Seven-step progress indicator */}
              <div className="mt-5 grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 lg:grid-cols-7">
                {intakeSteps.map((step, index) => {
                  const isCurrent =
                    !completed && index === activeStepIndex;

                  const isReached =
                    completed ||
                    (activeStepIndex >= 0 &&
                      index < activeStepIndex) ||
                    (isCurrent && progress > 0);

                  return (
                    <div
                      key={step.field}
                      className="flex min-w-0 flex-col items-center gap-2 text-center"
                    >
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
                          isCurrent
                            ? "bg-teal-700 text-white ring-4 ring-teal-100"
                            : isReached
                            ? "bg-teal-100 text-teal-800"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {isReached && !isCurrent ? (
                          <svg
                            viewBox="0 0 20 20"
                            fill="none"
                            className="h-4 w-4"
                            aria-hidden="true"
                          >
                            <path
                              d="M4 10.5l4 4L16 6.5"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        ) : (
                          index + 1
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-semibold leading-tight sm:text-xs ${
                          isCurrent
                            ? "text-teal-800"
                            : isReached
                            ? "text-slate-600"
                            : "text-slate-400"
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-5 py-6 sm:px-8 sm:py-8">
            {error && (
              <div
                role="alert"
                className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 8v5m0 3h.01M10.3 3.9L2.8 17a2 2 0 001.7 3h15a2 2 0 001.7-3l-7.5-13.1a2 2 0 00-3.4 0z"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">
                      Something needs your attention
                    </p>
                    <p className="mt-1 break-words leading-6">
                      {error}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void retrySession()}
                        disabled={loading || !token}
                        className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Try again
                      </button>

                      {(error.toLowerCase().includes("login session") ||
                        error.toLowerCase().includes("credentials")) && (
                        <button
                          type="button"
                          onClick={logout}
                          className="rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-800 transition hover:bg-red-100"
                        >
                          Log in again
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {loading ? (
              <div className="flex flex-col items-center py-14 text-center">
                <div className="relative mb-5 h-12 w-12">
                  <div
                    className="h-12 w-12 animate-spin rounded-full border-4 border-teal-100 border-t-teal-700"
                    aria-label="Loading"
                  />
                </div>
                <p className="font-bold text-slate-800">
                  Loading your intake session
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  Please wait while we prepare your questions.
                </p>
              </div>
            ) : completed ? (
              <div className="space-y-5">
                {/* Completion message */}
                <div className="overflow-hidden rounded-2xl border border-green-200 bg-gradient-to-br from-green-50 to-emerald-50 p-5 sm:p-6">
                  <div className="flex items-start gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-green-100 text-green-700">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-6 w-6"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 12.5l4.5 4.5L19 7"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <div>
                      <p className="text-lg font-extrabold text-green-900">
                        Intake completed
                      </p>
                      <p className="mt-1.5 text-sm leading-6 text-green-800">
                        Your answers have been saved. Your doctor should
                        review the information before making clinical
                        decisions.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Clinical summary */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-700">
                        Your report
                      </p>
                      <h3 className="mt-1 text-lg font-extrabold text-slate-900">
                        Clinical Summary
                      </h3>
                    </div>

                    {clinicalSummary && (
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-bold ${getStatusClasses(
                          clinicalSummary.review_status
                        )}`}
                      >
                        {formatStatus(clinicalSummary.review_status)}
                      </span>
                    )}
                  </div>

                  {summaryLoading ? (
                    <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
                      Generating or loading your clinical summary...
                    </div>
                  ) : clinicalSummary ? (
                    <>
                      {clinicalSummary.fallback_used && (
                        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                          <strong>Fallback draft:</strong> Gemini AI was
                          unavailable. This summary is based on
                          patient-provided information and has not been
                          verified by AI. Your doctor must review it.
                        </div>
                      )}

                      <div className="mt-5 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700 sm:p-5">
                        {clinicalSummary.summary}
                      </div>

                      {clinicalSummary.doctor_notes && (
                        <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                          <h4 className="font-bold text-slate-800">
                            Doctor&apos;s Notes
                          </h4>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                            {clinicalSummary.doctor_notes}
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="mt-5 rounded-xl bg-slate-50 p-4">
                      <p className="text-sm leading-6 text-slate-600">
                        {summaryMessage ||
                          "Your clinical summary is not available yet."}
                      </p>

                      {token && sessionId !== null && (
                        <button
                          type="button"
                          onClick={() =>
                            void fetchClinicalSummary(token, sessionId, true)
                          }
                          disabled={summaryLoading}
                          className="mt-3 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
                        >
                          Retry summary
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Next steps */}
                {clinicalSummary && (
                  <div className="rounded-2xl border border-teal-100 bg-teal-50/80 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-extrabold text-teal-950">
                        What happens next?
                      </h3>

                      {token && sessionId !== null && (
                        <button
                          type="button"
                          onClick={() =>
                            void fetchClinicalSummary(token, sessionId, false)
                          }
                          disabled={summaryLoading}
                          className="rounded-xl border border-teal-200 bg-white px-3 py-2 text-xs font-bold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                        >
                          Refresh status
                        </button>
                      )}
                    </div>

                    <p className="mt-3 text-sm font-semibold leading-6 text-teal-950">
                      {getStatusMessage(clinicalSummary.review_status)}
                    </p>

                    <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6 text-teal-900">
                      <li>
                        Your doctor reviews your summary before your
                        consultation.
                      </li>
                      <li>
                        The status above changes from Pending to Reviewed
                        or Approved once your doctor has checked it. Use
                        Refresh status, or come back to this page later.
                      </li>
                      <li>
                        You do not need to repeat this information. Bring
                        any questions to your appointment.
                      </li>
                    </ol>
                  </div>
                )}

                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  <strong>If you feel worse or unsafe:</strong> do not wait
                  for your appointment. If your symptoms get worse, or you
                  are thinking about harming yourself, contact your local
                  emergency number or go to the nearest emergency
                  department now.
                </div>

                <button
                  type="button"
                  onClick={() => void startNewIntake()}
                  disabled={loading || submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-teal-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Start a new intake for a different concern
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path
                      d="M5 12h14m-6-6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <p className="text-center text-xs leading-5 text-slate-500">
                  This summary supports clinical documentation. It is not
                  a diagnosis or a substitute for medical advice.
                </p>
              </div>
            ) : (
              <form onSubmit={submitAnswer}>
                <div className="mb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-700">
                    {editingPrevious ? "Review your answer" : "Your question"}
                  </p>
                  <label
                    htmlFor="patient-answer"
                    className="mt-2 block text-xl font-extrabold leading-8 tracking-tight text-slate-900 sm:text-2xl"
                  >
                    {question}
                  </label>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    Take your time and provide as much detail as you feel
                    comfortable sharing.
                  </p>
                </div>

                {editingPrevious && (
                  <div className="mb-5 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="mt-0.5 h-5 w-5 shrink-0"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 8v4m0 4h.01M10.3 3.9L2.8 17a2 2 0 001.7 3h15a2 2 0 001.7-3l-7.5-13.1a2 2 0 00-3.4 0z"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <p className="leading-6">
                      You are editing a previous answer. Select{" "}
                      <strong>Update Answer</strong> to save your changes.
                    </p>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2 transition focus-within:border-teal-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-50">
                  <textarea
                    id="patient-answer" dir="auto"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="Type your answer here..."
                    rows={6}
                    required
                    disabled={submitting || !sessionId}
                    className="min-h-40 w-full resize-y rounded-xl border-0 bg-transparent p-4 text-sm leading-7 text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 disabled:cursor-not-allowed disabled:bg-slate-100 sm:text-base"
                  />
                </div>

                {/* SPEECH: microphone button, language picker, status and notice */}
                {speech.supported && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={speech.listening ? speech.stop : speech.start}
                      disabled={submitting || !sessionId}
                      aria-pressed={speech.listening}
                      className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        speech.listening
                          ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
                          : "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <rect
                          x="9"
                          y="3"
                          width="6"
                          height="11"
                          rx="3"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        />
                        <path
                          d="M5 11a7 7 0 0014 0M12 18v3"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      {speech.listening ? "Stop recording" : "Speak your answer"}
                    </button>

                    <select
                      value={speechLang}
                      onChange={(event) => setSpeechLang(event.target.value)}
                      disabled={speech.listening}
                      aria-label="Speech language"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 disabled:opacity-50"
                    >
                      <option value="en-US">English</option>
                      <option value="ur-PK">اردو (Urdu)</option>
                    </select>

                    {speech.listening && (
                      <span className="text-xs font-semibold text-red-700">
                        Listening...
                      </span>
                    )}
                  </div>
                )}

                {speech.listening && speech.interim && (
                  <p className="mt-2 text-sm italic text-slate-500">
                    {speech.interim}
                  </p>
                )}

                {speech.error && (
                  <p role="alert" className="mt-2 text-sm text-red-700">
                    {speech.error}
                  </p>
                )}

                {speech.supported && (
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Check the text before you continue, because speech
                    recognition can make mistakes. In Chrome, your voice is
                    processed by Google&apos;s speech service.
                  </p>
                )}

                <div className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-500">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    className="mt-0.5 h-4 w-4 shrink-0 text-teal-700"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 3l7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3z"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9 12l2 2 4-4"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <p>
                    Please provide accurate information. You can describe
                    your symptoms in your own words.
                  </p>
                </div>

                <div className="mt-7 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                  {answerHistory.length > 0 ? (
                    <button
                      type="button"
                      onClick={handlePrevious}
                      disabled={submitting}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          d="M19 12H5m6 6l-6-6 6-6"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      Previous
                    </button>
                  ) : (
                    <span className="hidden text-xs text-slate-400 sm:block">
                      Your answers are saved as you continue.
                    </span>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !sessionId ||
                      !answer.trim() ||
                      !currentField
                    }
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-700 px-7 py-3 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-teal-800 hover:shadow-md disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting
                      ? "Saving..."
                      : editingPrevious
                      ? "Update Answer"
                      : "Continue"}
                    {!submitting && (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 12h14m-6-6l6 6-6 6"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Privacy and product note */}
        <div className="mx-auto mt-6 flex max-w-2xl items-start justify-center gap-2 px-2 text-center text-xs leading-5 text-slate-500">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="mt-0.5 h-4 w-4 shrink-0 text-teal-700"
            aria-hidden="true"
          >
            <path
              d="M12 3l7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3z"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </svg>
          {/* UPDATED wording: prescriptions are issued only by doctors */}
          <p>
            Your answers help prepare information for your healthcare
            provider. ClinicBot does not independently diagnose
            conditions or prescribe medication. Prescriptions are issued
            only by your licensed doctor.
          </p>
        </div>
      </div>
    </main>
  );
}