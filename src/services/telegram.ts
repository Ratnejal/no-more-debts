import type { MemberId } from '../types';

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      username?: string;
      first_name?: string;
      last_name?: string;
      photo_url?: string;
    };
  };
  colorScheme?: 'light' | 'dark';
  platform?: string;
  version?: string;
  ready: () => void;
  expand: () => void;
  isVersionAtLeast?: (version: string) => boolean;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  showScanQrPopup?: (
    params: { text?: string },
    callback: (text: string) => boolean | void
  ) => void;
  closeScanQrPopup?: () => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp || null;
}

export function isInsideTelegramMiniApp(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg && tg.initData && tg.initData.length > 0);
}

export function detectMemberFromTelegramUnsafe(): MemberId | null {
  const username = getTelegramWebApp()?.initDataUnsafe?.user?.username?.toLowerCase() || '';
  if (username === 'ratnejal') return 'zhenya';
  if (username === 'no_more_really') return 'alisa';
  return null;
}

export function getTelegramUserPhotoUrl(): string {
  return getTelegramWebApp()?.initDataUnsafe?.user?.photo_url || '';
}

export function canUseNativeTgQrScanner(): boolean {
  const tg = getTelegramWebApp();
  if (!tg || typeof tg.showScanQrPopup !== 'function') return false;
  const platform = (tg.platform || '').toLowerCase();
  const isMobile = platform === 'ios' || platform === 'android';
  const versionOk = typeof tg.isVersionAtLeast === 'function' ? tg.isVersionAtLeast('6.4') : false;
  return isMobile && versionOk;
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // ignore outside Telegram
  }
}

export function hapticSuccess(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred('success');
  } catch {
    // ignore outside Telegram
  }
}

export function hapticSelection(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.selectionChanged();
  } catch {
    // ignore outside Telegram
  }
}

export function syncTelegramChrome(profile: MemberId, isDark: boolean): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  const headerHex =
    profile === 'alisa'
      ? isDark
        ? '#4E3173'
        : '#8F5BD0'
      : isDark
      ? '#34414B'
      : '#5E707F';
  const bgHex = isDark ? '#14171A' : '#F2F4F7';
  try {
    tg.setHeaderColor?.(headerHex);
    tg.setBackgroundColor?.(bgHex);
  } catch {
    // ignore on older clients
  }
}
