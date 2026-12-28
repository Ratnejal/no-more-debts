export interface BankOption {
  id: string;
  name: string;
  webUrl: string;
}

export const RUSSIAN_BANKS: BankOption[] = [
  { id: 'tbank', name: 'Т-Банк', webUrl: 'https://www.tbank.ru/payments/' },
  { id: 'sber', name: 'Сбер', webUrl: 'https://online.sberbank.ru/' },
  { id: 'alfa', name: 'Альфа-Банк', webUrl: 'https://alfabank.ru/' },
  { id: 'vtb', name: 'ВТБ', webUrl: 'https://online.vtb.ru/' },
  { id: 'ozon', name: 'Ozon Банк', webUrl: 'https://finance.ozon.ru/' },
  { id: 'yandex', name: 'Яндекс Пэй', webUrl: 'https://bank.yandex.ru/' },
  { id: 'raif', name: 'Райффайзен', webUrl: 'https://raiffeisen.ru/' },
  { id: 'sbp', name: 'СБП', webUrl: 'https://www.tbank.ru/payments/' },
];

export function normalizePhoneForCopy(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('8')) {
    return '+7' + digits.slice(1);
  }
  if (digits.length === 10) {
    return '+7' + digits;
  }
  return '+' + digits;
}

export function formatPhoneDisplay(phone: string): string {
  const norm = normalizePhoneForCopy(phone);
  const digits = norm.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('7')) {
    return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
  }
  return phone || 'Не указан';
}

export function findBankOption(bankNameOrId: string): BankOption {
  const q = String(bankNameOrId || '').toLowerCase().trim();
  return (
    RUSSIAN_BANKS.find(
      (b) => b.id === q || b.name.toLowerCase() === q
    ) || RUSSIAN_BANKS[0]
  );
}

/**
 * Synchronous clipboard copy with hidden textarea fallback for iOS Telegram WebView.
 * MUST be invoked directly inside a user click handler (never after an await).
 */
export function copyTextSync(text: string): boolean {
  if (!text) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).catch(() => {
      legacyCopy(text);
    });
    return true;
  }
  return legacyCopy(text);
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function openExternalUrl(url: string): void {
  const tg = window.Telegram?.WebApp;
  if (tg && typeof tg.openLink === 'function') {
    tg.openLink(url, { try_instant_view: false });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
