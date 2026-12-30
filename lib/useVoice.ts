import { useCallback, useEffect, useRef, useState } from "react";

// Chrome and Edge ship this API, but TypeScript has no types for it.
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onresult: (e: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it from the icon in the address bar.",
  "service-not-allowed": "This browser has speech recognition turned off.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs an internet connection.",
};

type Handlers = {
  /** First words of a new sentence. */
  onSpeechStart: () => void;
  onSentence: (text: string) => void;
};

export function useVoice(handlers: Handlers) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState("");
  const analyser = useRef<AnalyserNode | null>(null);
  const session = useRef<{ stop: () => void; quiet: (on: boolean) => void } | null>(null);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  const stop = useCallback(() => {
    session.current?.stop();
    session.current = null;
    setListening(false);
    setHeard("");
  }, []);

  const start = useCallback(() => {
    if (session.current) return;
    const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
    const Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Engine) {
      setProblem("This browser can't recognise speech. Use Chrome or Edge.");
      return;
    }
    const rec = new Engine();
    let ended = false;
    let quiet = false;
    let speaking = false; // mid-sentence
    let retry = 0;
    let stream: MediaStream | undefined;
    let audio: AudioContext | undefined;

    const begin = () => {
      if (ended || quiet) return;
      try {
        rec.start();
      } catch {
        // Already running.
      }
    };
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language;
    rec.onresult = (e) => {
      if (quiet || ended) return;
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const words = e.results[i][0].transcript.trim();
        if (!words) continue;
        if (!speaking) {
          speaking = true;
          latest.current.onSpeechStart();
        }
        if (e.results[i].isFinal) {
          speaking = false;
          latest.current.onSentence(words);
        } else partial += `${words} `;
      }
      setHeard(partial.trim());
    };
    rec.onerror = ({ error }) => {
      if (!PROBLEMS[error]) return; // "no-speech" and "aborted" are normal
      setProblem(PROBLEMS[error]);
      stop();
    };
    // The browser ends a session after a silence, so start the next one.
    rec.onend = () => {
      speaking = false;
      setHeard("");
      if (!ended) retry = window.setTimeout(begin, 200);
    };

    session.current = {
      stop: () => {
        ended = true;
        clearTimeout(retry);
        rec.abort();
        speechSynthesis.cancel();
        analyser.current = null;
        stream?.getTracks().forEach((t) => t.stop());
        void audio?.close();
      },
      quiet: (on) => {
        quiet = on;
        if (on) rec.abort();
        else begin();
      },
    };
    setProblem("");
    setListening(true);
    begin();

    // Second tap on the microphone, only to draw the wave.
    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true } })
      .then((s) => {
        if (ended) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        audio = new AudioContext();
        const node = audio.createAnalyser();
        node.fftSize = 1024;
        audio.createMediaStreamSource(s).connect(node);
        analyser.current = node;
      })
      .catch(() => {}); // the recogniser reports microphone problems itself
  }, [stop]);

  /** Speak a reply, without listening to ourselves. */
  const say = useCallback((text: string) => {
    const current = session.current;
    if (!current) return;
    speechSynthesis.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = navigator.language;
    line.rate = 1.1;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      if (session.current === current && !speechSynthesis.speaking) current.quiet(false);
    };
    // Some voices never report that they finished.
    const limit = window.setTimeout(() => {
      speechSynthesis.cancel();
      finish();
    }, 2500 + text.length * 90);
    line.onend = finish;
    line.onerror = finish;
    current.quiet(true);
    speechSynthesis.speak(line);
  }, []);

  useEffect(() => stop, [stop]);

  return { listening, heard, problem, analyser, start, stop, say };
}
