export interface BankOption {
  id: string;
  name: string;
  webUrl: string;
  buildTransferUrl?: (digits11: string, amountRub: number) => string;
}

export const RUSSIAN_BANKS: BankOption[] = [
  {
    id: 'tbank',
    name: 'Т-Банк',
    webUrl: 'https://www.tbank.ru/mybank/payments/',
    buildTransferUrl: (digits11, amountRub) => {
      const params = new URLSearchParams();
      if (digits11) params.set('phone', digits11);
      if (amountRub > 0) params.set('amount', String(Math.round(amountRub * 100) / 100));
      const qs = params.toString();
      return `https://www.tbank.ru/mybank/payments/transfer-by-phone/${qs ? `?${qs}` : ''}`;
    },
  },
  {
    id: 'yandex',
    name: 'Яндекс Пэй',
    webUrl: 'https://bank.yandex.ru/',
  },
  { id: 'sber', name: 'Сбер', webUrl: 'https://online.sberbank.ru/' },
  { id: 'alfa', name: 'Альфа-Банк', webUrl: 'https://alfabank.ru/' },
  { id: 'vtb', name: 'ВТБ', webUrl: 'https://online.vtb.ru/' },
  { id: 'ozon', name: 'Ozon Банк', webUrl: 'https://finance.ozon.ru/' },
  { id: 'raif', name: 'Райффайзен', webUrl: 'https://raiffeisen.ru/' },
  { id: 'sbp', name: 'СБП', webUrl: 'https://www.tbank.ru/mybank/payments/' },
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

export function normalizePhoneDigits11(phone: string): string {
  return normalizePhoneForCopy(phone).replace(/\D/g, '');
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
 * Validates and builds a smart HTTPS transfer URL.
 * Priority:
 *  1. Recipient's saved personal SBP / bank payment link (e.g. https://qr.nspk.ru/... or https://www.tbank.ru/rm/...)
 *     - For qr.nspk.ru links without a fixed `sum`, appends `sum` in kopecks automatically.
 *  2. Sender bank's direct transfer-by-phone Universal Link (e.g. T-Bank with phone & amount params)
 *  3. Sender bank's web/app transfer launcher
 */
export function buildSmartTransferUrl(opts: {
  recipientPaymentLink?: string;
  recipientPhone: string;
  senderBankNameOrId: string;
  amountRub: number;
}): { url: string; mode: 'sbp_link' | 'tbank_link' | 'bank_direct' | 'bank_home' } {
  const custom = String(opts.recipientPaymentLink || '').trim();
  if (custom.startsWith('https://')) {
    try {
      const u = new URL(custom);
      if (u.hostname.endsWith('nspk.ru')) {
        if (opts.amountRub > 0 && !u.searchParams.has('sum')) {
          u.searchParams.set('sum', String(Math.round(opts.amountRub * 100)));
        }
        return { url: u.toString(), mode: 'sbp_link' };
      }
      if (u.hostname.includes('tbank') || u.hostname.includes('tinkoff')) {
        return { url: u.toString(), mode: 'tbank_link' };
      }
      return { url: u.toString(), mode: 'sbp_link' };
    } catch {
      // fall through to bank URL
    }
  }

  const bank = findBankOption(opts.senderBankNameOrId);
  const digits11 = normalizePhoneDigits11(opts.recipientPhone);
  if (bank.buildTransferUrl) {
    return {
      url: bank.buildTransferUrl(digits11, opts.amountRub),
      mode: 'bank_direct',
    };
  }
  return { url: bank.webUrl, mode: 'bank_home' };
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
