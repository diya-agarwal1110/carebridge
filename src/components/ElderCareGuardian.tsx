import {spokenDates} from '../utils/spokenDate';
import {PersonalSchedule} from './CareForms';
import {ChartForm} from './CareForms';
import {useDocuments} from './LocalRecords';
import {api} from '../utils/api';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Contrast,
  Loader2,
  Mic,
  MicOff,
  SkipForward,
  Type as TypeIcon,
  Volume2,
} from 'lucide-react';
import type { CareBridgeState, DoseStatus } from '../types/carebridge';

interface ElderCareGuardianProps {
  assistantOnly?: boolean;
  state: CareBridgeState;
  largeText: boolean;
  highContrast: boolean;
  onToggleLargeText: () => void;
  onToggleHighContrast: () => void;
  onDoseLogged: (newState: CareBridgeState) => void;
}

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  0: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEvent extends Event {
  results: ArrayLike<SpeechRecognitionResult>;
}
interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const VOICE_PROMPTS = {
  hi: [
    'दवाइयों की पूरी समय सारणी बताओ',
    'मेरी अपॉइंटमेंट कब है?',
    'मेरे डॉक्टर कौन हैं?',
  ],
  en: [
    'Read my medicine schedule',
    'When is my appointment?',
    'Who is my doctor?',
  ],
};

export function ElderCareGuardian({
  state,
  largeText,
  highContrast,
  onToggleLargeText,
  onToggleHighContrast,
  onDoseLogged,
  assistantOnly = false,
}: ElderCareGuardianProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const {items:documents,error:documentError}=useDocuments();
  const [recordId,setRecordId]=useState('');
  const [voiceQuery, setVoiceQuery] = useState('');
  const [voiceReply, setVoiceReply] = useState<{
    answer: string;
    language: 'en' | 'hi';
  } | null>(null);
  const [askingVoice, setAskingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const handleLogDose = async (medId: string, status: DoseStatus) => {
    setUpdatingId(medId);
    try {
      const resp = await api('/api/schedule/dose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medId,
          status,
        }),
      });
      const data = await resp.json();

      if (resp.ok && data.state) {
        onDoseLogged(data.state);
      }else throw Error(data.error||'Unable to save dose status.');
    } catch(error){setVoiceError(error instanceof Error?error.message:'Unable to save dose status.');} finally {
      setUpdatingId(null);
    }
  };

  const [speed, setSpeed] = useState(0.85);
  const [speech, setSpeech] = useState<'idle' | 'loading' | 'playing'>('idle');
  const playback = useRef<{worker: Worker; context: AudioContext} | null>(null);
  const request = useRef(0);
  const stop = () => {
    request.current++;
    playback.current?.worker.terminate();
    void playback.current?.context.close();
    playback.current = null;
    setSpeech('idle');
  };
  useEffect(() => () => {
    request.current++;
    playback.current?.worker.terminate();
    void playback.current?.context.close();
    recognitionRef.current?.stop();
  }, []);

  const speak = (text: string, lang: 'en' | 'hi') => {
    stop();
    setVoiceError(null);
    setSpeech('loading');
    const fail = () => {
      stop();
      setVoiceError(lang === 'hi' ? 'आवाज़ शुरू नहीं हुई। फिर से सुनें दबाएँ।' : 'Audio could not start. Please try replay.');
    };
    try {
      const worker = new Worker(new URL('../utils/speech.worker.ts', import.meta.url), {type:'module'});
      const context = new AudioContext();
      playback.current = {worker, context};
      let next = 0;
      let pending = 0;
      let done = false;
      const active = () => playback.current?.worker === worker;
      void context.resume().catch(() => active() && fail());
      worker.onerror = () => active() && fail();
      worker.onmessage = ({data}) => {
        if (!active()) return;
        if (data.error) return fail();
        if (data.done) {
          done = true;
          if (!pending) next ? stop() : fail();
          return;
        }
        const buffer = context.createBuffer(1, data.samples.length, 24000);
        buffer.copyToChannel(data.samples, 0);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        pending++;
        source.onended = () => {
          pending--;
          if (active() && !pending) {
            if (done) stop();
            else setSpeech('loading');
          }
        };
        const start = Math.max(next, context.currentTime);
        source.start(start);
        next = start + buffer.duration + 0.55;
        setSpeech('playing');
      };
      worker.postMessage({text:spokenDates(text,lang), lang, speed});
    } catch { fail(); }
  };

  const askVoiceCompanion = async (queryText: string, langOverride?: 'en' | 'hi') => {
    const q = queryText.trim();
    if (!q) return;
    const activeLang = langOverride || language;
    setVoiceQuery(q);
    setVoiceError(null);
    stop();
    const normalize = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[?.!।]+$/, '').trim();
    const key = normalize(q);
    const hi = activeLang === 'hi';
    const intent = recordId?-1:VOICE_PROMPTS[activeLang].findIndex(prompt => normalize(prompt) === key);
    if (!recordId && (intent === 0 || (hi ? ['दवाइयाँ', 'दवा का समय'] : ['schedule', 'medicine schedule']).includes(key))) {
      readScheduleDirectly();
      return;
    }
    if (intent === 1 || intent === 2) {
      const answer = intent === 2
        ? (hi ? 'आपके डॉक्टर हैं ' : 'Your primary physician is ') + (state.patient.primaryPhysician || (hi ? '\u0926\u0930\u094d\u091c \u0928\u0939\u0940\u0902' : 'not recorded'))
        : state.appointments.map(a => hi
          ? `${a.doctorName}, ${a.hospital} में, ${spokenDates(a.dateTime,activeLang)}`
          : `${a.doctorName} at ${a.hospital} on ${spokenDates(a.dateTime,activeLang)}`).join('. ') ||
          (hi ? 'कोई अपॉइंटमेंट दर्ज नहीं है।' : 'No appointments are listed.');
      setVoiceReply({ answer, language: activeLang });
      speak(answer, activeLang);
      return;
    }
    const id = request.current;
    setAskingVoice(true);setVoiceReply(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    try {
      const resp = await api('/api/voice/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          language: activeLang,
          withAudio: false,recordId,
        }),
      });
      const data = await resp.json();
      if (id !== request.current) return;
      if (!recordId && resp.status === 403) {
        setVoiceReply(null);
        setVoiceError(hi ? 'अभी केवल त्वरित प्रश्न उपलब्ध हैं।' : 'Free-form questions are unavailable. Choose a quick prompt.');
        return;
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Voice assistant request failed.');
      }

      if (id !== request.current) return;
      setVoiceReply({answer:data.answer, language:activeLang});
      speak(data.answer, activeLang);
    } catch (err) {
      if (id !== request.current) return;
      setVoiceError(err instanceof Error ? err.message : 'Unable to reach Voice Companion.');
    } finally {
      setAskingVoice(false);
    }
  };

  const readScheduleDirectly = () => {
    stop();
    setVoiceError(null);
    const spokenTime = (value: string) => {
      if (language !== 'hi') return value;
      return value.replace(/Sunday/i, 'रविवार').replace(/(\d{1,2}):(\d{2})\s*(AM|PM)/i,
        (_, hour, minute, period) => {
          const h = Number(hour);
          const dayPart = period.toUpperCase() === 'AM' ? (h === 12 ? 'रात' : 'सुबह')
            : h === 12 || h < 5 ? 'दोपहर' : h < 8 ? 'शाम' : 'रात';
          return dayPart + ' ' + h + ' बजे' + (minute === '00' ? '' : ' ' + Number(minute) + ' मिनट');
        });
    };
    const summary =
      language === 'hi'
        ? state.activeSchedule
            .map((m) => `${m.name} ${m.strength}, इसका समय है ${spokenTime(m.scheduledTime)}`)
            .join('। ')
        : state.activeSchedule
            .map((m) => `${m.name} ${m.strength}, scheduled for ${m.scheduledTime}`)
            .join('. ');
    const intro =
      language === 'hi'
        ? 'दवाइयों की पूरी समय सारणी। '
        : 'Full medication schedule. ';
    const fullText = summary ? intro + summary : language === 'hi' ? 'कोई दवा दर्ज नहीं है।' : 'No medicines are listed.';
    setVoiceReply({
      answer: fullText,
      language,
    });
    speak(fullText, language);
  };

  const toggleDictation = () => {
    stop();
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError('Microphone speech recognition is not supported in this browser. Type or tap a prompt below.');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setVoiceError(null);
    const recognition = new SpeechRec();
    recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setVoiceQuery(transcript);
        void askVoiceCompanion(transcript, language);
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setVoiceError('Could not capture voice input. Try speaking clearly or tapping a quick prompt.');
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const cardSurface = highContrast
    ? 'bg-white border-2 border-slate-950 text-slate-950'
    : 'bg-white border border-slate-200 text-slate-900';

  return (
    <div className="space-y-6">
      {!assistantOnly && <>
      <section className={`${cardSurface} rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
        <div>
          <h1 className={`${largeText ? 'text-3xl' : 'text-2xl'} font-bold`}>
            ElderCare Guardian — Daily Medicines
          </h1>
          <p className={`${largeText ? 'text-base' : 'text-sm'} ${highContrast ? 'text-slate-900' : 'text-slate-600'} mt-1`}>
            Record today’s status for each medicine. Marking it missed alerts caregivers who have schedule and missed-dose access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleLargeText}
            aria-pressed={largeText}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border transition-colors min-h-[44px] whitespace-nowrap ${
              largeText
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <TypeIcon className="w-4 h-4" />
            Large Text: {largeText ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={onToggleHighContrast}
            aria-pressed={highContrast}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border transition-colors min-h-[44px] whitespace-nowrap ${
              highContrast
                ? 'bg-slate-950 text-white border-slate-950'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Contrast className="w-4 h-4" />
            High Contrast: {highContrast ? 'On' : 'Off'}
          </button>
        </div>
      </section>

      </>}
      <div className={assistantOnly ? "max-w-3xl" : "grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"}>
        {/* Daily Dose Checklist (7 Cols) */}
        {!assistantOnly && <section className="lg:col-span-7 space-y-4">
          <PersonalSchedule state={state} onSave={onDoseLogged}/><h2 className="text-xl font-bold">Doctor-confirmed schedule</h2>{!state.activeSchedule.length && <p>No doctor-confirmed medicines yet.</p>}
          {state.activeSchedule.map((med) => {
            const busy = updatingId === med.id;
            return (
              <div
                key={med.id}
                className={`${cardSurface} rounded-2xl p-6 space-y-4`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className={`${largeText ? 'text-2xl' : 'text-xl'} font-bold`}>
                        {med.name}
                      </h2>
                      <span
                        className={`font-mono font-semibold ${
                          largeText ? 'text-lg' : 'text-sm'
                        } ${highContrast ? 'text-slate-950' : 'text-emerald-700'}`}
                      >
                        {med.strength}
                      </span>
                    </div>
                    <p
                      className={`${largeText ? 'text-base' : 'text-sm'} ${
                        highContrast ? 'text-slate-900' : 'text-slate-600'
                      } mt-1`}
                    >
                      {med.timingSlot} · <span className="font-mono">{med.scheduledTime}</span> ·{' '}
                      {med.frequency}
                    </p>
                    <p
                      className={`${largeText ? 'text-base' : 'text-sm'} ${
                        highContrast ? 'text-slate-800' : 'text-slate-500'
                      } mt-1.5`}
                    >
                      {med.instructions}
                    </p>
                    <ChartForm url="/api/reminders" onSave={onDoseLogged} label="Save reminder" reset={false}>
                      <input type="hidden" name="medId" value={med.id}/>
                      <label>Personal reminder<input name="reminderTime" type="time" defaultValue={med.reminderTime||''}/></label>
                      <small>Shown in the dashboard. This does not change prescribed timing. Clear the time to remove it.</small>
                    </ChartForm>
                  </div>

                  <div className="shrink-0 text-sm font-semibold">
                    {med.doseStatus === 'taken' && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <CheckCircle2 className="w-5 h-5" />
                        Taken
                      </span>
                    )}
                    {med.doseStatus === 'pending' && (
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <Clock className="w-5 h-5" />
                        Pending
                      </span>
                    )}
                    {med.doseStatus === 'missed' && (
                      <span className="inline-flex items-center gap-1.5 text-red-700">
                        <AlertTriangle className="w-5 h-5" />
                        Missed (Alert Sent)
                      </span>
                    )}
                    {med.doseStatus === 'skipped' && (
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <SkipForward className="w-5 h-5" />
                        Skipped
                      </span>
                    )}
                  </div>
                </div>

                {/* Tactile 48px+ Dose Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogDose(med.id, 'taken')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold ${
                      largeText ? 'text-base' : 'text-sm'
                    } transition-colors ${
                      med.doseStatus === 'taken'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    Taken
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogDose(med.id, 'pending')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold ${
                      largeText ? 'text-base' : 'text-sm'
                    } transition-colors ${
                      med.doseStatus === 'pending'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    Pending
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogDose(med.id, 'skipped')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold ${
                      largeText ? 'text-base' : 'text-sm'
                    } transition-colors ${
                      med.doseStatus === 'skipped'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    Skipped
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogDose(med.id, 'missed')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold ${
                      largeText ? 'text-base' : 'text-sm'
                    } transition-colors ${
                      med.doseStatus === 'missed'
                        ? 'bg-red-700 text-white'
                        : 'bg-red-50 text-red-900 border border-red-200 hover:bg-red-100'
                    }`}
                  >
                    Missed
                  </button>
                </div>
              </div>
            );
          })}
        </section>}

        {/* Multilingual Voice Companion (English & Hindi) (5 Cols) */}
        <aside className={`${cardSurface} lg:col-span-5 rounded-2xl p-6 space-y-5`}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className={`${largeText ? 'text-xl' : 'text-lg'} font-bold`}>
                Multilingual Voice Companion
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ask about your care in English or Hindi.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => {stop(); setLanguage('hi'); setVoiceReply(null);}}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  language === 'hi'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                हिन्दी
              </button>
              <button
                type="button"
                onClick={() => {stop(); setLanguage('en'); setVoiceReply(null);}}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-300 p-4 space-y-3">
            <strong>Female voice · हिन्दी + English</strong>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-xl bg-emerald-800 text-white px-4 py-3 font-bold"
                onClick={() => speak('नमस्ते। मैं धीरे धीरे बोलूँगी। Hello. I will explain one thing at a time.', language)}>
                सुनें · Try both languages
              </button>
              <button type="button" onClick={stop} disabled={speech === 'idle' && !askingVoice}
                className="rounded-xl border px-4 py-3 font-bold disabled:opacity-50">रोकें · Stop</button>
            </div>
            <label>Speed · गति
              <select className="ml-2 p-2 rounded-lg border bg-white text-slate-900" value={speed}
                onChange={e => {stop(); setSpeed(Number(e.target.value));}}>
                <option value="0.75">Very slow · बहुत धीमी</option>
                <option value="0.85">Slow · धीमी</option>
                <option value="1">Normal · सामान्य</option>
              </select>
            </label>
            <p role="status">{speech === 'loading' ? 'आवाज़ तैयार हो रही है… Preparing voice…' : speech === 'playing' ? 'सुनिए · Playing…' : ''}</p>
          </div>

          {documentError && <p role="alert">{documentError}</p>}
          <label className="block">Answer using
            <select className="mt-2 p-3 w-full rounded-lg border bg-white text-slate-900" value={recordId} disabled={isListening||askingVoice}
              onChange={e=>{stop();setRecordId(e.target.value);setVoiceQuery('');setVoiceReply(null);setVoiceError(null);}}>
              <option value="">Medication schedule and appointments</option>
              {documents.map(d=><option key={d.id} value={d.id}>{d.name} · {d.date}</option>)}
            </select>
          </label>
          <p className="text-sm">{recordId?'Asking sends your question and selected document to Gemini. Check answers against the original.':'Free-form questions send your question, schedule and appointments to Gemini.'}</p>
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={voiceQuery}
                onChange={(e) => setVoiceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void askVoiceCompanion(voiceQuery);
                  }
                }}
                placeholder={
                  language === 'hi'
                    ? 'जैसे: दवाइयों की पूरी समय सारणी बताओ'
                    : 'Try Read my medicine schedule'
                }
                className={`flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 ${
                  largeText ? 'text-base' : 'text-sm'
                } focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600`}
              />
              <button
                type="button"
                onClick={toggleDictation}
                aria-label={isListening ? 'Stop listening' : 'Speak question'}
                className={`min-w-[48px] min-h-[48px] px-3 rounded-xl flex items-center justify-center transition-colors ${
                  isListening
                    ? 'bg-red-700 text-white'
                    : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={askingVoice || !voiceQuery.trim()}
                onClick={() => askVoiceCompanion(voiceQuery)}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 disabled:opacity-50 transition-colors"
              >
                {askingVoice ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    {language === 'hi' ? 'पूछें और सुनें' : 'Ask & Listen'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={readScheduleDirectly}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors"
              >
                <Volume2 className="w-4 h-4" />
              {language === 'hi' ? 'पूरी समय सारणी सुनें' : 'Read Schedule Aloud'}
              </button>
            </div>
          </div>

          {/* Quick Sample Prompts */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'त्वरित प्रश्न (Tap to ask):' : 'Quick Voice Prompts:'}
            </div>
            <div className="flex flex-col gap-2">
              {(recordId?(language==='hi'?['इस दस्तावेज़ में क्या लिखा है?']:['Summarize this document and cite the source.']):VOICE_PROMPTS[language]).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void askVoiceCompanion(prompt, language)}
                  className="text-left px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm text-slate-800 transition-colors min-h-[44px]"
                >
                  &ldquo;{prompt}&rdquo;
                </button>
              ))}
            </div>
          </div>

          {voiceError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {voiceError}
            </div>
          )}

          {voiceReply && (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
                <span>CareBridge Voice Response ({voiceReply.language === 'hi' ? 'Hindi' : 'English'})</span>
                <button
                  type="button"
                  onClick={() =>
                    speak(voiceReply.answer, voiceReply.language)
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Listen / Replay
                </button>
              </div>
              <p className={`${largeText ? 'text-lg' : 'text-sm'} text-slate-900 leading-relaxed`}>
                {voiceReply.answer}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}



