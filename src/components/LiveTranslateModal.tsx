import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Languages, Mic, MicOff, Volume2 } from 'lucide-react';
import { ModalShell } from './Modals';

interface LiveTranslateModalProps {
  onClose: () => void;
}

const TARGET_LANGS = [
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'it', label: 'Italian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ar', label: 'Arabic' },
  { code: 'zh', label: 'Chinese (Mandarin)' },
  { code: 'en', label: 'English' },
];

function floatToPcm16Base64(input: Float32Array): string {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const sampleCount = bytes.byteLength / 2;
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export function LiveTranslateModal({ onClose }: LiveTranslateModalProps) {
  const [targetLang, setTargetLang] = useState('fr');
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState('Ready — pick a target language and start microphone.');
  const [error, setError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);

  const stopSession = () => {
    try {
      processorRef.current?.disconnect();
      processorRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
        inputCtxRef.current.close().catch(() => undefined);
      }
      inputCtxRef.current = null;
      if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
        outputCtxRef.current.close().catch(() => undefined);
      }
      outputCtxRef.current = null;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    } finally {
      nextStartTimeRef.current = 0;
      setActive(false);
    }
  };

  useEffect(() => {
    return () => stopSession();
  }, []);

  const scheduleAudioChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const floatData = pcm16Base64ToFloat32(base64Pcm);
    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.copyToChannel(floatData, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    src.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
  };

  const startSession = async () => {
    setError(null);
    setInputTranscript('');
    setOutputTranscript('');
    setStatus('Connecting to live speech interpreter...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/live-translate?target=${encodeURIComponent(targetLang)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setActive(true);
        setStatus('Listening — speak naturally into your microphone.');
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        source.connect(processor);
        processor.connect(inputCtx.destination);
        processor.onaudioprocess = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const b64 = floatToPcm16Base64(ev.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: b64 }));
        };
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            setError(msg.error);
            stopSession();
            return;
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) => `${prev} ${msg.inputTranscript}`.trim());
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) => `${prev} ${msg.outputTranscript}`.trim());
          }
          if (msg.audio) {
            scheduleAudioChunk(msg.audio);
          }
          if (msg.interrupted) {
            nextStartTimeRef.current = outputCtx.currentTime;
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onerror = () => {
        setError('Live translation connection failed. Please confirm server Gemini API access supports Live API.');
        stopSession();
      };

      ws.onclose = () => {
        setActive(false);
        setStatus('Session ended.');
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone permission denied or unavailable.');
      stopSession();
    }
  };

  return (
    <ModalShell title="Live Speech Translation" onClose={() => { stopSession(); onClose(); }} maxWidth="max-w-lg">
      <div className="space-y-4 text-xs">
        <p className="text-[var(--muted)] leading-relaxed">
          Speak into your microphone for low-latency voice-to-voice translation across languages while reviewing reports with international teams.
        </p>

        <div className="flex flex-wrap items-end gap-3.5">
          <label className="flex-1 min-w-[180px] flex flex-col gap-2">
            <span className="font-semibold text-[var(--text)]">Translate spoken audio into</span>
            <select
              disabled={active}
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm disabled:opacity-60"
            >
              {TARGET_LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </label>
          {!active ? (
            <button
              type="button"
              onClick={startSession}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] bg-[var(--accent-blue)] text-white font-semibold hover:opacity-90 min-h-[40px]"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              Start live translation
            </button>
          ) : (
            <button
              type="button"
              onClick={stopSession}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] bg-[var(--error)] text-white font-semibold hover:opacity-90 min-h-[40px]"
            >
              <MicOff className="w-4 h-4" aria-hidden="true" />
              Stop
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-[var(--muted)]">
          <Languages className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
          <span>{status}</span>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-[8px] border border-[var(--error)] bg-[var(--error-bg)] text-[var(--error)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <div className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] min-h-[68px] space-y-1">
            <div className="font-semibold text-[var(--muted)]">Heard transcript</div>
            <p className="text-[var(--text)] leading-relaxed">{inputTranscript || '—'}</p>
          </div>
          <div className="p-3 rounded-[8px] border border-[var(--accent-blue)]/40 bg-[var(--surface-subtle)] min-h-[68px] space-y-1">
            <div className="font-semibold text-[var(--accent-blue)] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Translated speech transcript
            </div>
            <p className="text-[var(--text)] leading-relaxed">{outputTranscript || '—'}</p>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
