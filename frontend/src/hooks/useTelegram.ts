import { useEffect, useCallback } from 'react';

type NativeBackButton = {
  show(): unknown;
  hide(): unknown;
  onClick(callback: () => void): unknown;
  offClick(callback: () => void): unknown;
};

// Priority mirrors the layers in App: the queue sits above the z-50 modals.
const backLayers = { page: 0, player: 1, settings: 2, queue: 3 } as const;
type BackLayer = keyof typeof backLayers;
type BackOwner = { layer: BackLayer; click: () => void };
type BackRegistry = { owners: Set<BackOwner>; dispatch: () => void };
const backRegistries = new WeakMap<NativeBackButton, BackRegistry>();

function registerBack(button: NativeBackButton, owner: BackOwner) {
  let registry = backRegistries.get(button);
  if (!registry) {
    const owners = new Set<BackOwner>();
    const dispatch = () => {
      let top: BackOwner | undefined;
      for (const candidate of owners) {
        if (!top || backLayers[candidate.layer] >= backLayers[top.layer]) top = candidate;
      }
      top?.click();
    };
    registry = { owners, dispatch };
    backRegistries.set(button, registry);
    button.onClick(dispatch);
    button.show();
  }
  const current = registry;
  current.owners.add(owner);
  return () => {
    if (!current.owners.delete(owner) || current.owners.size !== 0) return;
    // Effect cleanup and re-registration can happen in the same commit.
    void Promise.resolve().then(() => {
      if (current.owners.size || backRegistries.get(button) !== current) return;
      button.offClick(current.dispatch);
      button.hide();
      backRegistries.delete(button);
    });
  };
}

export function useTelegram() {
  const tg = (window as any).Telegram?.WebApp;

  useEffect(() => {
    if (tg) {
      tg.ready();
      tg.expand();
      // Enable closing confirmation and prevent accidental close swipes
      try {
        tg.enableClosingConfirmation?.();
        tg.disableVerticalSwipes?.();
      } catch (e) {
        // ignore on older tg clients
      }
    }
  }, [tg]);

  const haptic = {
    impact: useCallback((style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light') => {
      try {
        tg?.HapticFeedback?.impactOccurred(style);
      } catch (e) {
        // Haptics not supported
      }
    }, [tg]),

    notification: useCallback((type: 'error' | 'success' | 'warning' = 'success') => {
      try {
        tg?.HapticFeedback?.notificationOccurred(type);
      } catch (e) {
        // Haptics not supported
      }
    }, [tg]),

    selection: useCallback(() => {
      try {
        tg?.HapticFeedback?.selectionChanged();
      } catch (e) {
        // Haptics not supported
      }
    }, [tg]),
  };

  const setupBackButton = useCallback((visible: boolean, onClick?: () => void, layer: BackLayer = 'page') => {
    const button: NativeBackButton | undefined = tg?.BackButton;
    if (!button) return;
    if (visible && onClick) return registerBack(button, { layer, click: onClick });
    if (!visible && !backRegistries.has(button)) button.hide();
  }, [tg]);

  return {
    tg,
    user: tg?.initDataUnsafe?.user,
    initData: tg?.initData,
    colorScheme: tg?.colorScheme || 'dark',
    haptic,
    setupBackButton,
    isExpanded: tg?.isExpanded,
    close: () => tg?.close(),
  };
}
