import { auth } from './firebase';
import { getTelegramWebApp } from './telegram';
import type { MemberId, ReceiptItem } from '../types';

export const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  'https://script.google.com/macros/s/AKfycbxJLuMfUqzqWCszJAfmN4Ge3a8CR8TvlJYPprMiHqH0KbgyLHN4nVOILUhr-sEc59gvzg/exec';

export const BOT_USERNAME = 'no_more_debts_bot';

async function postBackend<T>(payload: Record<string, unknown>): Promise<T> {
  // Use text/plain;charset=utf-8 to trigger a CORS simple request (no OPTIONS preflight on Google Apps Script)
  const res = await fetch(`${BACKEND_URL}?route=api`, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

async function getAuthCredentials(): Promise<{ initData?: string; idToken?: string }> {
  const initData = getTelegramWebApp()?.initData || '';
  const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  return {
    ...(initData ? { initData } : {}),
    ...(idToken ? { idToken } : {}),
  };
}

export interface AuthResponse {
  ok: boolean;
  member?: MemberId;
  customToken?: string;
  hasReceiptToken?: boolean;
  avatars?: Partial<Record<MemberId, string>>;
  error?: string;
}

export async function fetchCoupleAvatars(
  forceRefresh = false
): Promise<{ ok: boolean; avatars?: Partial<Record<MemberId, string>>; error?: string }> {
  try {
    const creds = await getAuthCredentials();
    if (!creds.idToken && !creds.initData) {
      return { ok: false, error: 'Not authenticated' };
    }
    return await postBackend<{ ok: boolean; avatars?: Partial<Record<MemberId, string>>; error?: string }>({
      action: 'get_avatars',
      ...creds,
      forceRefresh,
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function authenticateWithTelegram(initData: string): Promise<AuthResponse> {
  return postBackend<AuthResponse>({
    action: 'auth_telegram',
    initData,
  });
}

export async function authenticateWithCode(code: string): Promise<AuthResponse> {
  return postBackend<AuthResponse>({
    action: 'auth_code',
    code,
  });
}

export async function notifyPartner(
  targetMember: MemberId,
  messageHtml: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const creds = await getAuthCredentials();
    if (!creds.idToken && !creds.initData) {
      return { ok: false, error: 'Not authenticated' };
    }
    return await postBackend<{ ok: boolean; error?: string }>({
      action: 'notify',
      ...creds,
      targetMember,
      message: messageHtml,
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface ReceiptLookupResult {
  ok: boolean;
  store?: string;
  dateTime?: string;
  totalRub?: number;
  items?: ReceiptItem[];
  error?: string;
  message?: string;
}

export async function lookupReceiptByQr(qrraw: string): Promise<ReceiptLookupResult> {
  try {
    const creds = await getAuthCredentials();
    return await postBackend<ReceiptLookupResult>({
      action: 'receipt_lookup',
      ...creds,
      qrraw,
    });
  } catch (err) {
    return {
      ok: false,
      error: 'NETWORK',
      message: err instanceof Error ? err.message : 'Ошибка сети',
    };
  }
}

export async function saveReceiptApiToken(
  token: string
): Promise<{ ok: boolean; hasReceiptToken?: boolean; error?: string }> {
  const creds = await getAuthCredentials();
  return postBackend<{ ok: boolean; hasReceiptToken?: boolean; error?: string }>({
    action: 'save_receipt_token',
    ...creds,
    token,
  });
}
