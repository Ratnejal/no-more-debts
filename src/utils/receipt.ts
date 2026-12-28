import type { ParsedFnsQr, ReceiptItem } from '../types';
import { roundMoney } from './finance';

/**
 * Parses Russian FNS 54-FZ receipt QR payload:
 * t=20261228T1945&s=1550.00&fn=9999078901234567&i=12345&fp=3876543210&n=1
 * Rejects non-FNS QR codes (SBP qr.nspk.ru, loyalty URLs, Chestny ZNAK).
 */
export function parseFnsQr(raw: string): ParsedFnsQr | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned || /^https?:\/\//i.test(cleaned)) return null;

  const query = cleaned.startsWith('?') ? cleaned.slice(1) : cleaned;
  const params = new URLSearchParams(query);

  const t = params.get('t')?.trim() || '';
  const s = params.get('s')?.trim() || '';
  const fn = params.get('fn')?.trim() || '';
  const fd = (params.get('i') || params.get('fd') || '').trim();
  const fp = params.get('fp')?.trim() || '';
  const n = Number(params.get('n') || '1');

  if (!t || !s || !fn || !fd || !fp) return null;

  const dtMatch = t.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?$/);
  if (!dtMatch) return null;

  const totalRub = roundMoney(parseFloat(s.replace(',', '.')));
  if (!Number.isFinite(totalRub) || totalRub <= 0) return null;

  const [, yyyy, mm, dd, hh, min, sec] = dtMatch;
  const dateTimeIso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${sec || '00'}`;
  const dateLabel = `${dd}.${mm}.${yyyy} в ${hh}:${min}`;

  return {
    raw: cleaned,
    dateTimeIso,
    dateLabel,
    totalRub,
    fn,
    fd,
    fp,
    operationType: Number.isFinite(n) ? n : 1,
    isRefund: n === 2,
  };
}

/**
 * Parses JSON exported from the official FNS "Проверка чеков" app.
 */
export function parseFnsJsonText(jsonText: string): {
  store: string;
  totalRub: number;
  items: ReceiptItem[];
} | null {
  try {
    const parsed = JSON.parse(jsonText);
    const root = Array.isArray(parsed) ? parsed[0] : parsed;
    const doc = root?.ticket?.document?.receipt || root?.document?.receipt || root?.data?.json || root;
    if (!doc || !Array.isArray(doc.items) || doc.items.length === 0) return null;

    const items: ReceiptItem[] = doc.items
      .map((it: Record<string, unknown>) => {
        const rawSum = Number(it.sum || 0);
        const rawPrice = Number(it.price || rawSum);
        // Official FNS JSON stores sums in kopecks (integers >= 100 typically, or when totalSum is integer kopecks)
        const isKopecks =
          Number.isInteger(Number(doc.totalSum)) &&
          Number(doc.totalSum) >= 100 &&
          rawSum >= 100 &&
          !String(it.sum).includes('.');
        const sum = roundMoney(isKopecks ? rawSum / 100 : rawSum);
        const price = roundMoney(isKopecks ? rawPrice / 100 : rawPrice);
        return {
          name: String(it.name || 'Позиция').trim().slice(0, 120),
          qty: Number(it.quantity || 1) || 1,
          price,
          sum,
          shared: true,
        };
      })
      .filter((it: ReceiptItem) => it.sum > 0);

    if (items.length === 0) return null;
    const totalRub = roundMoney(items.reduce((acc, it) => acc + it.sum, 0));
    const store = String(doc.user || doc.retailPlace || 'Чек ФНС').trim().slice(0, 80);
    return { store, totalRub, items };
  } catch {
    return null;
  }
}

/**
 * Parses plain receipt text pasted from T-Bank, Sber, VkusVill, Pyaterochka, or OFD pages.
 * Handles formats like:
 *   "Молоко 3.2%   1 x 94.90   94.90"
 *   "Сыр российский — 349,50 ₽"
 *   "Бананы 145"
 */
export function parseReceiptPlainText(rawText: string): ReceiptItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const items: ReceiptItem[] = [];
  const skipPattern = /^(итог|итого|всего|к оплате|безналич|налич|ндс|скидка|сдача|касса|чек|инн|фн|фд|фп|дата)/i;

  for (const line of lines) {
    if (skipPattern.test(line)) continue;

    // Match trailing price/sum (with optional ₽ / руб)
    const m = line.match(/^(.+?)\s+(?:(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+(?:[.,]\d{1,2})?)\s*[=:]?\s*)?(\d+(?:[\s\u00A0]\d{3})*(?:[.,]\d{1,2})?)\s*(?:₽|руб\.?|р\.?)?$/i);
    if (!m) continue;

    const name = m[1].replace(/[-–—•·:\s]+$/, '').trim();
    if (!name || name.length < 2) continue;

    const sum = roundMoney(parseFloat(m[4].replace(/[\s\u00A0]/g, '').replace(',', '.')));
    if (!Number.isFinite(sum) || sum <= 0 || sum > 500000) continue;

    const qty = m[2] ? parseFloat(m[2].replace(',', '.')) : 1;
    const price = m[3] ? roundMoney(parseFloat(m[3].replace(',', '.'))) : roundMoney(sum / (qty || 1));

    items.push({
      name: name.slice(0, 120),
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      price,
      sum,
      shared: true,
    });
  }

  return items;
}
