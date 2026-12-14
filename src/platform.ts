interface CrazyGamesGameApi {
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  happytime?: () => void;
  settings?: { muteAudio?: boolean };
  addSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean }) => void) => void;
}

interface CrazyGamesSdk {
  init?: () => Promise<void>;
  game?: CrazyGamesGameApi;
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CrazyGamesSdk };
  }
}

const MUTE_KEY = "philokanoid:muted";
let userMuted = loadMuted();
let platformMuted = false;
let gameplayActive = false;
const muteListeners = new Set<(muted: boolean) => void>();

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    return false;
  }
}

function saveMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, String(muted));
  } catch {}
}

function notifyMute() {
  const muted = isMuted();
  for (const listener of muteListeners) listener(muted);
}

export async function initPlatform(): Promise<void> {
  const sdk = window.CrazyGames?.SDK;
  if (!sdk) return;
  try {
    await sdk.init?.();
    if (typeof sdk.game?.settings?.muteAudio === "boolean") {
      platformMuted = sdk.game.settings.muteAudio;
      notifyMute();
    }
    sdk.game?.addSettingsChangeListener?.((settings) => {
      if (typeof settings?.muteAudio === "boolean") {
        platformMuted = settings.muteAudio;
        notifyMute();
      }
    });
  } catch {
    // Graceful no-op outside CrazyGames QA/production environment.
  }
}

export function isMuted(): boolean {
  return platformMuted || userMuted;
}

export function toggleMute(): boolean {
  userMuted = !userMuted;
  saveMuted(userMuted);
  notifyMute();
  return isMuted();
}

export function onMuteChange(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

export function gameplayStart(): void {
  if (gameplayActive) return;
  gameplayActive = true;
  try {
    window.CrazyGames?.SDK?.game?.gameplayStart?.();
  } catch {}
}

export function gameplayStop(): void {
  if (!gameplayActive) return;
  gameplayActive = false;
  try {
    window.CrazyGames?.SDK?.game?.gameplayStop?.();
  } catch {}
}

export function happytime(): void {
  try {
    window.CrazyGames?.SDK?.game?.happytime?.();
  } catch {}
}
