// Unified Ad & Portal SDK adapter (supports CrazyGames, Poki, and standalone web)

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: {
        init?: () => Promise<void>;
        game?: {
          gameplayStart?: () => void;
          gameplayStop?: () => void;
          happytime?: () => void;
        };
        ad?: {
          requestAd?: (
            type: 'midgame' | 'rewarded',
            callbacks?: {
              adStarted?: () => void;
              adFinished?: () => void;
              adError?: (err: unknown) => void;
            }
          ) => Promise<void>;
        };
      };
    };
    PokiSDK?: {
      init?: () => Promise<void>;
      gameplayStart?: () => void;
      gameplayStop?: () => void;
      commercialBreak?: () => Promise<void>;
      rewardedBreak?: () => Promise<boolean>;
    };
  }
}

export function signalGameplayStart() {
  try {
    window.CrazyGames?.SDK?.game?.gameplayStart?.();
    window.PokiSDK?.gameplayStart?.();
  } catch {
    // Ignore SDK errors outside portal
  }
}

export function signalGameplayStop() {
  try {
    window.CrazyGames?.SDK?.game?.gameplayStop?.();
    window.PokiSDK?.gameplayStop?.();
  } catch {
    // Ignore SDK errors outside portal
  }
}

export function signalHappyTime() {
  try {
    window.CrazyGames?.SDK?.game?.happytime?.();
  } catch {
    // Ignore SDK errors outside portal
  }
}

export async function showRewardedAd(): Promise<{
  rewarded: boolean;
  provider: 'crazygames' | 'poki' | 'web';
}> {
  if (window.CrazyGames?.SDK?.ad?.requestAd) {
    return new Promise((resolve) => {
      window.CrazyGames!.SDK!.ad!.requestAd!('rewarded', {
        adFinished: () => resolve({ rewarded: true, provider: 'crazygames' }),
        adError: () => resolve({ rewarded: false, provider: 'crazygames' }),
      }).catch(() => resolve({ rewarded: false, provider: 'crazygames' }));
    });
  }

  if (window.PokiSDK?.rewardedBreak) {
    try {
      const ok = await window.PokiSDK.rewardedBreak();
      return { rewarded: Boolean(ok), provider: 'poki' };
    } catch {
      return { rewarded: false, provider: 'poki' };
    }
  }

  // Standalone web / PWA fallback preview
  await new Promise((r) => setTimeout(r, 1500));
  return { rewarded: true, provider: 'web' };
}
