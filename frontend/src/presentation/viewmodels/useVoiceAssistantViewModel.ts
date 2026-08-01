import { useState, useEffect, useRef, useCallback } from 'react';
import { AppActions, VOICE_COMMANDS, detectLang, matchIntent } from '../../config/voiceCommands';
import { ApiService } from '../../data/datasources/api';
import { AssistantResponse } from '../../domain/entities';

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking';

interface UseVoiceAssistantOptions {
  appActions: AppActions;
  context?: string;
}

export function useVoiceAssistantViewModel({ appActions, context = '' }: UseVoiceAssistantOptions) {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [transcript, setTranscript] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(false);
  const [isSessionActive, setIsSessionActive] = useState(false);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const appActionsRef = useRef(appActions);
  const contextRef = useRef(context);
  const isActiveRef = useRef(false);
  const voiceStateRef = useRef<VoiceState>('idle');

  useEffect(() => { appActionsRef.current = appActions; }, [appActions]);
  useEffect(() => { contextRef.current = context; }, [context]);

  const updateVoiceState = useCallback((s: VoiceState) => {
    voiceStateRef.current = s;
    setVoiceState(s);
  }, []);

  useEffect(() => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      setIsSupported(true);
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = 'es-MX';
      recognitionRef.current = rec;
    }
  }, []);

  const startListening = useCallback(() => {
    if (!isActiveRef.current) return;
    updateVoiceState('listening');
    setTranscript('');
    try { recognitionRef.current?.start(); } catch { /* already running */ }
  }, [updateVoiceState]);

  const speak = useCallback((text: string) => {
    if (!window.speechSynthesis) {
      if (isActiveRef.current) startListening();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const lang = detectLang(text);
    utterance.lang = lang === 'es' ? 'es-MX' : 'en-US';
    utterance.rate = 0.92;
    utterance.pitch = 0.85;
    updateVoiceState('speaking');
    utterance.onend = () => {
      if (isActiveRef.current) {
        setTimeout(() => startListening(), 400);
      } else {
        updateVoiceState('idle');
      }
    };
    utterance.onerror = () => {
      if (isActiveRef.current) setTimeout(() => startListening(), 400);
      else updateVoiceState('idle');
    };
    window.speechSynthesis.speak(utterance);
  }, [updateVoiceState, startListening]);

  const handleFinalTranscript = useCallback(async (text: string) => {
    const lang = detectLang(text);
    if (recognitionRef.current) {
      recognitionRef.current.lang = lang === 'es' ? 'es-MX' : 'en-US';
    }

    recognitionRef.current?.stop();
    setTranscript('');

    const intent = matchIntent(text);
    if (intent) {
      intent.action(appActionsRef.current);
      const confirmation = lang === 'es' ? intent.confirmationEs : intent.confirmationEn;
      setResponse(confirmation);
      speak(confirmation);
      return;
    }

    updateVoiceState('processing');
    try {
      const result: AssistantResponse = await ApiService.queryAssistant({
        text,
        lang,
        context: contextRef.current,
      });
      setResponse(result.response_text);
      if (result.action) {
        const matchedIntent = VOICE_COMMANDS.find(i => i.id === result.action);
        if (matchedIntent) matchedIntent.action(appActionsRef.current);
      }
      speak(result.response_text);
    } catch {
      const errMsg = lang === 'es'
        ? 'Lo siento, señor. No pude procesar esa solicitud en este momento.'
        : 'I apologize. I was unable to process that request at this time.';
      setResponse(errMsg);
      speak(errMsg);
    }
  }, [speak, updateVoiceState]);

  useEffect(() => {
    const rec = recognitionRef.current;
    if (!rec) return;

    rec.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += t;
        else interim += t;
      }
      setTranscript(final || interim);
      if (final) handleFinalTranscript(final.trim());
    };

    rec.onerror = (e: SpeechRecognitionErrorEvent) => {
      if ((e.error === 'no-speech' || e.error === 'audio-capture') && isActiveRef.current) {
        setTimeout(() => {
          if (isActiveRef.current && voiceStateRef.current === 'listening') {
            try { rec.start(); } catch {}
          }
        }, 300);
        return;
      }
      setTranscript('');
    };

    rec.onend = () => {
      if (isActiveRef.current && voiceStateRef.current === 'listening') {
        setTimeout(() => {
          if (isActiveRef.current) {
            try { rec.start(); } catch {}
          }
        }, 300);
      }
    };
  }, [handleFinalTranscript]);

  const toggle = useCallback(() => {
    if (isActiveRef.current) {
      isActiveRef.current = false;
      setIsSessionActive(false);
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
      updateVoiceState('idle');
      setTranscript('');
      setResponse(null);
    } else {
      isActiveRef.current = true;
      setIsSessionActive(true);
      updateVoiceState('speaking');
      setTranscript('');
      const greeting = 'Hola, bienvenido Iván. Sistema JARVIS en línea. ¿En qué puedo asistirte hoy?';
      setResponse(greeting);
      speak(greeting);
    }
  }, [speak, updateVoiceState]);

  return { voiceState, transcript, response, toggle, isSupported, isSessionActive };
}
