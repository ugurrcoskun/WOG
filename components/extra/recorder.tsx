"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { LiquidGlassOrb } from "@/components/ui/liquid-glass-orb";
import { api, message } from "./client";

export default function Recorder({ onText }: { onText: (text: string) => void }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterFrame = useRef(0);
  const startedAt = useRef(0);
  const discard = useRef(false);
  const mounted = useRef(true);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function stopMeter() {
    cancelAnimationFrame(meterFrame.current);
    meterFrame.current = 0;
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
    if (mounted.current) setAudioLevel(0);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      discard.current = true;
      stopMeter();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!audio) return;
    const url = URL.createObjectURL(audio);
    const task = setTimeout(() => setAudioUrl(url), 0);
    return () => {
      clearTimeout(task);
      URL.revokeObjectURL(url);
    };
  }, [audio]);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt.current) / 1000);
      setElapsed(seconds);
      if (seconds >= 90 && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  async function start() {
    setError("");
    setAudio(null);
    setElapsed(0);
    setStarting(true);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Bu tarayıcıda mikrofon kaydı kullanılamıyor. Metni doğrudan yazabilirsin.");
      setStarting(false);
      return;
    }
    try {
      const capture = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        capture.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = capture;
      const format = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((type) =>
        MediaRecorder.isTypeSupported(type)
      );
      const active = new MediaRecorder(
        capture,
        format ? { mimeType: format, audioBitsPerSecond: 32000 } : undefined
      );
      const chunks: Blob[] = [];
      recorder.current = active;
      discard.current = false;
      active.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      active.onstop = () => {
        stopMeter();
        capture.getTracks().forEach((t) => t.stop());
        if (!mounted.current) return;
        setRecording(false);
        if (!discard.current && chunks.length) setAudio(new Blob(chunks, { type: active.mimeType }));
      };

      // Real microphone amplitude meter drives the Liquid Glass Orb while recording.
      try {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioContextCtor) {
          const ctx = new AudioContextCtor();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(capture);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.78;
          source.connect(analyser);
          const samples = new Uint8Array(analyser.frequencyBinCount);
          const sampleLevel = () => {
            if (!mounted.current || recorder.current?.state !== "recording") return;
            analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (let i = 0; i < samples.length; i++) {
              const v = (samples[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / samples.length);
            setAudioLevel(Math.min(1, rms * 4.2));
            meterFrame.current = requestAnimationFrame(sampleLevel);
          };
          meterFrame.current = requestAnimationFrame(sampleLevel);
        }
      } catch {
        /* Audio level metering is optional; recording continues cleanly. */
      }

      active.start();
      startedAt.current = Date.now();
      setRecording(true);
    } catch {
      stopMeter();
      stream.current?.getTracks().forEach((track) => track.stop());
      setError("Mikrofon açılamadı. Tarayıcı iznini kontrol et veya metni aşağıya yaz.");
    } finally {
      if (mounted.current) setStarting(false);
    }
  }

  function stop(cancel: boolean) {
    discard.current = cancel;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function transcribe() {
    if (!audio) return;
    setError("");
    setBusy(true);
    try {
      const data = new FormData();
      data.append("audio", audio, "voice");
      const result = await api<{ text: string }>("/api/transcribe", "POST", data);
      onText(result.text);
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  const timer =
    String(Math.floor(elapsed / 60)).padStart(2, "0") +
    ":" +
    String(elapsed % 60).padStart(2, "0");

  return (
    <section className="wog-panel wog-recorder">
      <div className="wog-recorder-heading">
        <h2>{recording ? "Dinliyorum" : audio ? "Kaydı incele" : "Sesli kayıt"}</h2>
        <p>{recording ? timer : "En fazla 90 saniye kaydet veya transkripti doğrudan yaz."}</p>
      </div>
      <button
        className="wog-orb"
        type="button"
        aria-label={recording ? "Kaydı bitir" : "Kaydı başlat"}
        aria-pressed={recording}
        disabled={starting}
        onClick={() => (recording ? stop(false) : void start())}
      >
        <LiquidGlassOrb size="lg" active={recording} audioLevel={audioLevel}>
          {recording ? <Square size={30} strokeWidth={2.1} /> : <Mic size={42} strokeWidth={1.75} />}
        </LiquidGlassOrb>
      </button>
      {recording && (
        <button className="wog-button" type="button" onClick={() => stop(true)}>
          <X size={17} /> Kaydı iptal et
        </button>
      )}
      {audio && audioUrl && (
        <div className="wog-stack">
          <audio controls src={audioUrl} aria-label="Ses kaydını dinle" />
          <small>Metne çevirirken ses, kendi OpenAI API bağlantına gönderilir.</small>
          <div className="wog-extra-row">
            <button
              className="wog-button wog-primary"
              type="button"
              disabled={busy}
              onClick={() => void transcribe()}
            >
              {busy ? "Çözümleniyor…" : "Metne çevir"}
            </button>
            <button
              className="wog-button"
              type="button"
              onClick={() => {
                setAudio(null);
                setAudioUrl("");
              }}
            >
              Kaydı kaldır
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="wog-callout">
          {error}
        </p>
      )}
    </section>
  );
}
