type SpeechStateListener = (speakingId: string | null) => void;

let currentSpeakingId: string | null = null;
const listeners = new Set<SpeechStateListener>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentSpeakingId);
  }
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getSpeakingId(): string | null {
  return currentSpeakingId;
}

export function subscribeSpeechState(listener: SpeechStateListener): () => void {
  listeners.add(listener);
  listener(currentSpeakingId);
  return () => {
    listeners.delete(listener);
  };
}

export function stopSpeechAlert(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis cancellation errors
  }
  currentSpeakingId = null;
  notifyListeners();
}

function selectChileanSpanishVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'es-cl') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('es-419')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('es')) ||
    null
  );
}

export function speakAlertText(id: string, text: string, rate = 1.02): boolean {
  if (!isSpeechSupported()) return false;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;

  if (currentSpeakingId === id && window.speechSynthesis.speaking) {
    stopSpeechAlert();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'es-CL';
    utterance.rate = Math.min(1.3, Math.max(0.8, rate));
    utterance.pitch = 1;
    const preferredVoice = selectChileanSpanishVoice();
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    currentSpeakingId = id;
    notifyListeners();

    utterance.onend = () => {
      if (currentSpeakingId === id) {
        currentSpeakingId = null;
        notifyListeners();
      }
    };
    utterance.onerror = () => {
      if (currentSpeakingId === id) {
        currentSpeakingId = null;
        notifyListeners();
      }
    };

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    currentSpeakingId = null;
    notifyListeners();
    return false;
  }
}
