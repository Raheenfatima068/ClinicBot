"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

type ResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type ErrorEvent = { error: string };

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: ResultEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// The server cannot know browser support, so its snapshot is always false.
// This avoids a hydration mismatch.
const subscribeNoop = () => () => {};

export function useSpeechToText(
  lang: string,
  onFinalText: (text: string) => void
) {
  const supported = useSyncExternalStore(
    subscribeNoop,
    () => getCtor() !== null,
    () => false
  );
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");

  const recRef = useRef<Recognition | null>(null);
  const callbackRef = useRef(onFinalText);

  useEffect(() => {
    callbackRef.current = onFinalText;
  }, [onFinalText]);

  // Stop the microphone if the page is left.
  useEffect(() => () => recRef.current?.abort(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recRef.current) return;

    setError("");
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (result.isFinal) {
          callbackRef.current(result[0].transcript);
        } else {
          live += result[0].transcript;
        }
      }
      setInterim(live);
    };

    rec.onerror = (e) => {
      if (e.error === "not-allowed") {
        setError("Microphone permission was denied.");
      } else if (e.error === "no-speech") {
        setError("No speech was heard. Please try again.");
      } else if (e.error === "network") {
        setError("Speech recognition needs an internet connection.");
      } else if (e.error !== "aborted") {
        setError("Speech recognition failed. You can type your answer instead.");
      }
    };

    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim("");
    };

    recRef.current = rec;
    setListening(true);
    rec.start();
  }, [lang]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  return { supported, listening, interim, error, start, stop };
}