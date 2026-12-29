// Web Audio API notification chime + browser alert helpers for the team dashboard.

const SOUND_STORAGE_KEY = "fas_inbox_sound";

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem(SOUND_STORAGE_KEY);
  return saved !== "off";
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "on" : "off");
}

/** Unlock the Web Audio context after a user gesture so incoming message tones play reliably. */
export function unlockNotificationAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {
      // Browser may still block audio until another direct click/tap.
    });
  }
}

/** Plays a crisp two-note chime (E5 -> A5) using the Web Audio API. */
export function playNotificationTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const notes = [
    { freq: 659.25, start: 0, duration: 0.18, gain: 0.2 }, // E5
    { freq: 880.0, start: 0.14, duration: 0.28, gain: 0.24 }, // A5
  ];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(note.freq, now + note.start);

    env.gain.setValueAtTime(0.0001, now + note.start);
    env.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

    osc.connect(env);
    env.connect(ctx.destination);

    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.02);
  }
}

export async function requestDeviceNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const result = await Notification.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

export function showDeviceNotification(
  title: string,
  body: string,
  onClick?: () => void,
): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    const notification = new Notification(title, {
      body,
      icon: "/favicon.svg",
      tag: "fas-new-message",
    });
    notification.onclick = () => {
      window.focus();
      onClick?.();
      notification.close();
    };
  } catch {
    // Ignore environments where Notification constructor is restricted.
  }
}
