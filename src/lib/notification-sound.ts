// Web Audio API notification chimes + mobile/desktop notification bar helpers.

const SOUND_STORAGE_KEY = "fas_inbox_sound";
const VISITOR_SOUND_STORAGE_KEY = "fas_visitor_sound";
const NOTIFICATION_SW_PATH = "/notification-sw.js";

let sharedAudioContext: AudioContext | null = null;
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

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
  return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "off";
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "on" : "off");
}

export function isVisitorSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(VISITOR_SOUND_STORAGE_KEY) !== "off";
}

export function setVisitorSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(VISITOR_SOUND_STORAGE_KEY, enabled ? "on" : "off");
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

/** Plays a crisp two-note chime (E5 -> A5) for the team inbox dashboard. */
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

function scheduleLoudChimeNotes(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Dynamics compressor keeps the alert loud and punchy on phone speakers without clipping.
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, now);
  compressor.knee.setValueAtTime(10, now);
  compressor.ratio.setValueAtTime(6, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.15, now);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.95, now);

  compressor.connect(master);
  master.connect(ctx.destination);

  // Attention-grabbing double-phrase alert chime (C6 -> E6 -> G6, repeat).
  const notes = [
    { freq: 1046.5, start: 0.0, duration: 0.2, gain: 0.65 }, // C6
    { freq: 1318.51, start: 0.14, duration: 0.2, gain: 0.7 }, // E6
    { freq: 1567.98, start: 0.28, duration: 0.34, gain: 0.78 }, // G6
    { freq: 1046.5, start: 0.68, duration: 0.2, gain: 0.7 }, // C6
    { freq: 1567.98, start: 0.84, duration: 0.42, gain: 0.85 }, // G6
  ];

  for (const note of notes) {
    const startAt = now + note.start;
    const endAt = startAt + note.duration;

    // Fundamental bright triangle tone + crisp sine harmonic for phone speaker clarity.
    const oscMain = ctx.createOscillator();
    oscMain.type = "triangle";
    oscMain.frequency.setValueAtTime(note.freq, startAt);

    const oscHarm = ctx.createOscillator();
    oscHarm.type = "sine";
    oscHarm.frequency.setValueAtTime(note.freq * 1.5, startAt);

    const envMain = ctx.createGain();
    envMain.gain.setValueAtTime(0.0001, startAt);
    envMain.gain.exponentialRampToValueAtTime(note.gain, startAt + 0.015);
    envMain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    const envHarm = ctx.createGain();
    envHarm.gain.setValueAtTime(0.0001, startAt);
    envHarm.gain.exponentialRampToValueAtTime(note.gain * 0.28, startAt + 0.015);
    envHarm.gain.exponentialRampToValueAtTime(0.0001, endAt);

    oscMain.connect(envMain);
    envMain.connect(compressor);

    oscHarm.connect(envHarm);
    envHarm.connect(compressor);

    oscMain.start(startAt);
    oscHarm.start(startAt);
    oscMain.stop(endAt + 0.03);
    oscHarm.stop(endAt + 0.03);
  }
}

/** Plays a loud, unmistakable chime + phone vibration when the support team replies to a visitor. */
export function playLoudNotificationTone(): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([220, 100, 220, 100, 320]);
    } catch {
      // Ignore if vibration API is restricted.
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx
      .resume()
      .then(() => {
        scheduleLoudChimeNotes(ctx);
      })
      .catch(() => {
        // Browser blocked autoplay until next user gesture.
      });
    return;
  }
  scheduleLoudChimeNotes(ctx);
}

/** Registers the lightweight service worker needed for Android/mobile notification bar alerts. */
export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register(NOTIFICATION_SW_PATH, { scope: "/" })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export async function requestDeviceNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  void registerNotificationServiceWorker();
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
  options?: { tag?: string; url?: string; requireInteraction?: boolean },
): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const notificationOptions = {
    body,
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    tag: options?.tag ?? "fas-new-message",
    renotify: true,
    silent: false,
    requireInteraction: options?.requireInteraction ?? true,
    vibrate: [220, 100, 220, 100, 320],
    data: { url: options?.url ?? window.location.pathname },
  } as NotificationOptions;

  const fallbackWindowNotification = () => {
    try {
      const notification = new Notification(title, notificationOptions);
      notification.onclick = () => {
        window.focus();
        onClick?.();
        notification.close();
      };
    } catch {
      // Ignore environments where Notification constructor is restricted (e.g., Android Chrome without SW).
    }
  };

  if ("serviceWorker" in navigator) {
    void registerNotificationServiceWorker()
      .then((reg) => {
        if (reg && typeof reg.showNotification === "function") {
          return reg.showNotification(title, notificationOptions);
        }
        fallbackWindowNotification();
        return undefined;
      })
      .catch(() => {
        fallbackWindowNotification();
      });
    return;
  }

  fallbackWindowNotification();
}
