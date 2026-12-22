import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../shared/gameTypes.ts';
import { playMicToggleSound, triggerHaptic } from '../lib/soundFx.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function mapSpeechLang(language: LanguageCode): string {
  if (language === 'en') return 'en-US';
  if (language === 'fr') return 'fr-FR';
  return 'pt-PT';
}

function cleanTranscript(raw: string): string {
  return raw
    .trim()
    .replace(/^[.,!?;:"""'']+|[.,!?;:"""'']+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 60);
}

export function useVoiceDictation(
  language: LanguageCode,
  onErrorNotify?: (msg: string) => void,
) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [listeningKey, setListeningKey] = useState<string | null>(null);
  const isSupported = Boolean(getSpeechRecognitionCtor());

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    setListeningKey(null);
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  const toggleListening = useCallback(
    (key: string, onTranscript: (text: string) => void) => {
      if (listeningKey === key) {
        stopListening();
        playMicToggleSound(false);
        return;
      }

      stopListening();

      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        onErrorNotify?.('Ditado por voz não está disponível neste navegador.');
        return;
      }

      try {
        const rec = new Ctor();
        rec.lang = mapSpeechLang(language);
        rec.continuous = false;
        rec.interimResults = true;
        rec.maxAlternatives = 1;

        rec.onresult = (event) => {
          let best = '';
          let hasFinal = false;
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            if (res && res[0]?.transcript) {
              best += ` ${res[0].transcript}`;
              if (res.isFinal) hasFinal = true;
            }
          }
          const cleaned = cleanTranscript(best);
          if (cleaned) {
            onTranscript(cleaned);
          }
          if (hasFinal) {
            stopListening();
          }
        };

        rec.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            onErrorNotify?.('Permissão do microfone bloqueada para ditado por voz.');
          } else if (event.error === 'no-speech') {
            onErrorNotify?.('Nenhuma voz detectada. Tenta falar mais perto do microfone.');
          } else if (event.error !== 'aborted') {
            onErrorNotify?.('Não foi possível transcrever a voz neste momento.');
          }
          stopListening();
        };

        rec.onend = () => {
          recognitionRef.current = null;
          setListeningKey(null);
        };

        recognitionRef.current = rec;
        setListeningKey(key);
        playMicToggleSound(true);
        triggerHaptic('tap');
        rec.start();
      } catch {
        stopListening();
        onErrorNotify?.('Não foi possível iniciar o ditado por voz.');
      }
    },
    [language, listeningKey, onErrorNotify, stopListening],
  );

  return {
    isSupported,
    listeningKey,
    toggleListening,
    stopListening,
  };
}
