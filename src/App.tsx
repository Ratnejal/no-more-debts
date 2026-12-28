import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowUpRight,
  CalendarRange,
  ExternalLink,
  LayoutGrid,
  Plus,
  Settings,
  ShoppingBasket,
} from 'lucide-react';
import type {
  HouseholdConfig,
  LedgerEntry,
  MemberId,
  MonthRecord,
  OpenObligation,
  ReceiptItem,
} from './types';
import {
  addLedgerEntry,
  auth,
  deleteLedgerEntry,
  saveHousehold,
  saveMonthRecord,
  signInWithBackendToken,
  signOutFirebase,
  subscribeEntries,
  subscribeHousehold,
  subscribeMonths,
  updateLedgerEntry,
} from './services/firebase';
import {
  authenticateWithCode,
  authenticateWithTelegram,
  BOT_USERNAME,
  notifyPartner,
} from './services/backend';
import {
  detectMemberFromTelegramUnsafe,
  getTelegramWebApp,
  hapticImpact,
  hapticSelection,
  hapticSuccess,
  isInsideTelegramMiniApp,
  syncTelegramChrome,
} from './services/telegram';
import {
  computeBalances,
  formatMonthLabel,
  formatRub,
  getNextMonthKey,
  getPartner,
  roundMoney,
} from './utils/finance';
import { openExternalUrl } from './utils/banks';
import { TEMPLATE_ENTRIES, TEMPLATE_HOUSEHOLD, TEMPLATE_MONTHS } from './data/demoData';
import { HeaderPattern } from './components/HeaderPatterns';
import { OverviewTab } from './components/OverviewTab';
import { MonthsTab } from './components/MonthsTab';
import { FoodTab } from './components/FoodTab';
import { SettingsTab, type ColorSchemePref } from './components/SettingsTab';
import { TransferModal, type TransferPreset } from './components/TransferModal';
import { NewDebtModal, type DebtModalKind } from './components/NewDebtModal';
import { QrReceiptModal } from './components/QrReceiptModal';

type TabId = 'overview' | 'months' | 'food' | 'settings';

function readStoredColorScheme(): ColorSchemePref {
  try {
    const v = localStorage.getItem('nmd-color-scheme');
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // ignore
  }
  return 'system';
}

function resolveIsDark(pref: ColorSchemePref): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function App() {
  const [authState, setAuthState] = useState<'loading' | 'signed_out' | 'signed_in' | 'demo'>('loading');
  const [authMember, setAuthMember] = useState<MemberId | null>(null);
  const [authError, setAuthError] = useState('');
  const [webCodeInput, setWebCodeInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeProfile, setActiveProfile] = useState<MemberId>(() => {
    const tgDetected = detectMemberFromTelegramUnsafe();
    if (tgDetected) return tgDetected;
    try {
      const saved = localStorage.getItem('nmd-profile');
      if (saved === 'zhenya' || saved === 'alisa') return saved;
    } catch {
      // ignore
    }
    return 'zhenya';
  });

  const [colorScheme, setColorScheme] = useState<ColorSchemePref>(readStoredColorScheme);
  const [tab, setTab] = useState<TabId>('overview');

  const [household, setHousehold] = useState<HouseholdConfig>(TEMPLATE_HOUSEHOLD);
  const [months, setMonths] = useState<MonthRecord[]>(TEMPLATE_MONTHS);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferPreset, setTransferPreset] = useState<TransferPreset | null>(null);
  const [debtModal, setDebtModal] = useState<{ open: boolean; kind: DebtModalKind; suggested?: number }>({
    open: false,
    kind: 'debt',
  });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply profile theme + color-scheme meta + Telegram Mini App chrome colors
  useEffect(() => {
    document.documentElement.dataset.profile = activeProfile;
    try {
      localStorage.setItem('nmd-profile', activeProfile);
    } catch {
      // ignore
    }

    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', colorScheme === 'system' ? 'light dark' : colorScheme);
    }
    try {
      if (colorScheme === 'system') localStorage.removeItem('nmd-color-scheme');
      else localStorage.setItem('nmd-color-scheme', colorScheme);
    } catch {
      // ignore
    }

    const isDark = resolveIsDark(colorScheme);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        activeProfile === 'alisa'
          ? isDark
            ? '#4E3173'
            : '#8F5BD0'
          : isDark
          ? '#34414B'
          : '#5E707F'
      );
    }
    syncTelegramChrome(activeProfile, isDark);
  }, [activeProfile, colorScheme]);

  // Listen to OS color-scheme changes & cross-tab storage updates
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMqChange = () => syncTelegramChrome(activeProfile, resolveIsDark(colorScheme));
    mq?.addEventListener?.('change', onMqChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'nmd-color-scheme') {
        setColorScheme(readStoredColorScheme());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq?.removeEventListener?.('change', onMqChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [activeProfile, colorScheme]);

  // Telegram WebApp bootstrap + Firebase Auth + ?code= magic login
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (tg) {
      tg.ready();
      tg.expand();
    }

    const urlParams = new URLSearchParams(window.location.search);
    const urlCode = urlParams.get('code')?.trim() || '';
    const isDemoQuery = urlParams.get('demo') === '1';

    if (isDemoQuery) {
      setHousehold(TEMPLATE_HOUSEHOLD);
      setMonths(TEMPLATE_MONTHS);
      setEntries(TEMPLATE_ENTRIES);
      setAuthState('demo');
      return;
    }

    let cancelled = false;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      if (user && (user.uid === 'member_zhenya' || user.uid === 'member_alisa')) {
        const m: MemberId = user.uid === 'member_alisa' ? 'alisa' : 'zhenya';
        setAuthMember(m);
        setActiveProfile((prev) => detectMemberFromTelegramUnsafe() || prev || m);
        setAuthState('signed_in');
        return;
      }

      // 1. Inside Telegram Mini App -> automatic zero-click sign-in via HMAC initData
      if (isInsideTelegramMiniApp()) {
        try {
          const res = await authenticateWithTelegram(getTelegramWebApp()!.initData);
          if (!cancelled && res.ok && res.customToken && res.member) {
            await signInWithBackendToken(res.customToken);
            setAuthMember(res.member);
            setActiveProfile(res.member);
            setAuthState('signed_in');
            return;
          }
          if (!cancelled) setAuthError(res.error || 'Не удалось войти через Telegram');
        } catch {
          if (!cancelled) setAuthError('Ошибка связи с сервером авторизации');
        }
      }

      // 2. One-time magic ?code=XXXXXX from /web command in Telegram bot
      if (/^\d{6}$/.test(urlCode)) {
        try {
          const res = await authenticateWithCode(urlCode);
          window.history.replaceState({}, '', window.location.pathname);
          if (!cancelled && res.ok && res.customToken && res.member) {
            await signInWithBackendToken(res.customToken);
            setAuthMember(res.member);
            setActiveProfile(res.member);
            setAuthState('signed_in');
            return;
          }
          if (!cancelled) setAuthError(res.error || 'Код истёк, запросите новый командой /web');
        } catch {
          if (!cancelled) setAuthError('Не удалось проверить код входа');
        }
      }

      if (!cancelled) {
        setAuthState('signed_out');
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  // Real-time Firestore subscriptions when signed in
  useEffect(() => {
    if (authState !== 'signed_in') return;

    const handleErr = (err: Error) => {
      showToast(`Синхронизация: ${err.message}`);
    };

    const u1 = subscribeHousehold((docData) => {
      if (docData) setHousehold(docData);
    }, handleErr);
    const u2 = subscribeMonths((ms) => {
      if (ms.length > 0) setMonths(ms);
    }, handleErr);
    const u3 = subscribeEntries((list) => {
      setEntries(list);
    }, handleErr);

    return () => {
      u1();
      u2();
      u3();
    };
  }, [authState, showToast]);

  // If food tab was disabled in settings, move back to overview
  useEffect(() => {
    if (!household.settings.foodModeEnabled && tab === 'food') {
      setTab('overview');
    }
  }, [household.settings.foodModeEnabled, tab]);

  const summary = useMemo(
    () => computeBalances(household, months, entries),
    [household, months, entries]
  );

  const isDemo = authState === 'demo';
  const actorMember: MemberId = authMember || activeProfile;

  const handleCodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await authenticateWithCode(webCodeInput);
      if (res.ok && res.customToken && res.member) {
        await signInWithBackendToken(res.customToken);
        setAuthMember(res.member);
        setActiveProfile(res.member);
        setAuthState('signed_in');
        setWebCodeInput('');
      } else {
        setAuthError(res.error || 'Неверный код');
      }
    } catch {
      setAuthError('Не удалось связаться с сервером входа');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const enterDemoMode = () => {
    setHousehold(TEMPLATE_HOUSEHOLD);
    setMonths(TEMPLATE_MONTHS);
    setEntries(TEMPLATE_ENTRIES);
    setAuthState('demo');
  };

  const handleSignOut = async () => {
    if (isDemo) {
      setAuthState('signed_out');
      return;
    }
    await signOutFirebase();
    setAuthMember(null);
    setAuthState('signed_out');
  };

  const persistHousehold = async (next: HouseholdConfig) => {
    const payload: HouseholdConfig = {
      ...next,
      updatedAt: new Date().toISOString(),
      updatedBy: actorMember,
    };
    setHousehold(payload);
    if (!isDemo) {
      await saveHousehold(payload);
    }
  };

  const persistMonth = async (next: MonthRecord, notifyText?: string) => {
    const payload: MonthRecord = {
      ...next,
      updatedAt: new Date().toISOString(),
      updatedBy: actorMember,
    };
    setMonths((prev) => {
      const exists = prev.some((m) => m.monthKey === payload.monthKey);
      return exists
        ? prev.map((m) => (m.monthKey === payload.monthKey ? payload : m))
        : [...prev, payload];
    });
    if (!isDemo) {
      await saveMonthRecord(payload);
      if (notifyText) {
        void notifyPartner(getPartner(actorMember), notifyText);
      }
    }
    hapticSuccess();
    showToast('Месяц обновлён');
  };

  const handleAddNextMonth = async () => {
    const sorted = [...months].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const last = sorted[sorted.length - 1];
    const nextKey = last ? getNextMonthKey(last.monthKey) : '2026-12';
    const nextIdx = last ? last.monthIndex + 1 : 1;
    const newMonth: MonthRecord = {
      monthKey: nextKey,
      monthIndex: nextIdx,
      rentTotal: household.tariff.rentTotal,
      rentPaidBy: 'alisa',
      rentActive: false,
      rentSettled: false,
      utilitiesTotal: 0,
      utilitiesPaidBy: 'alisa',
      utilitiesSettled: false,
      utilitiesNote: '',
      internetPaidBy: 'zhenya',
      internetActive: false,
      internetSettled: false,
      internetCustomTotal: 0,
      internetCustomBase: 0,
      updatedAt: new Date().toISOString(),
      updatedBy: actorMember,
    };
    await persistMonth(newMonth);
    showToast(`Добавлен ${formatMonthLabel(nextKey)}`);
  };

  const addNewEntry = async (entry: Omit<LedgerEntry, 'id'>, notifyHtml?: string) => {
    if (isDemo) {
      const localItem: LedgerEntry = { id: `demo_${Date.now()}`, ...entry };
      setEntries((prev) => [localItem, ...prev]);
    } else {
      await addLedgerEntry(entry);
      if (notifyHtml) {
        void notifyPartner(getPartner(actorMember), notifyHtml);
      }
    }
    hapticSuccess();
  };

  const handleAddDebtOrFood = async (
    type: 'debt' | 'food',
    payload: {
      title: string;
      paidBy: MemberId;
      amount: number;
      totalCheckAmount: number;
      splitMode: 'half' | 'manual' | 'receipt';
      receiptSummary?: string;
      receiptItems?: ReceiptItem[];
      note: string;
    }
  ) => {
    const debtor = getPartner(payload.paidBy);
    const nowIso = new Date().toISOString();
    const payerName = household.profiles[payload.paidBy]?.name || payload.paidBy;
    const debtorName = household.profiles[debtor]?.name || debtor;

    await addNewEntry(
      {
        type,
        title: payload.title.slice(0, 140),
        fromUser: debtor,
        toUser: payload.paidBy,
        amount: roundMoney(payload.amount),
        totalCheckAmount: roundMoney(payload.totalCheckAmount),
        splitMode: payload.splitMode,
        settled: false,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: (payload.receiptSummary || '').slice(0, 200),
        receiptItems: payload.receiptItems || [],
        createdBy: actorMember,
        createdAt: nowIso,
        note: payload.note.slice(0, 300),
      },
      `${payerName} добавил(а) ${type === 'food' ? 'чек на еду' : 'новый долг'}:\n<b>${payload.title}</b> — <b>${formatRub(payload.amount)}</b> (долг ${debtorName})${
        payload.receiptSummary ? `\n${payload.receiptSummary}` : ''
      }`
    );
    showToast(`Записано: ${formatRub(payload.amount)}`);
  };

  const handleDepositPayment = async (payload: { amount: number; note: string }) => {
    const nowIso = new Date().toISOString();
    const amount = roundMoney(payload.amount);
    const newPaid = Math.min(
      household.deposit.totalTarget,
      roundMoney(summary.deposit.paidTotal + amount)
    );
    const rem = Math.max(0, roundMoney(household.deposit.totalTarget - newPaid));

    await addNewEntry(
      {
        type: 'deposit_payment',
        title: 'Взнос по залогу',
        fromUser: household.deposit.owedBy,
        toUser: household.deposit.owedTo,
        amount,
        totalCheckAmount: 0,
        splitMode: 'deposit',
        settled: true,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: `Остаток залога: ${formatRub(rem)}`,
        receiptItems: [],
        createdBy: actorMember,
        createdAt: nowIso,
        note: payload.note.slice(0, 300),
      },
      `Взнос по залогу: <b>${formatRub(amount)}</b>.\nОстаток залога: <b>${formatRub(rem)}</b> из ${formatRub(household.deposit.totalTarget)}`
    );

    await persistHousehold({
      ...household,
      deposit: { ...household.deposit, paidTotal: newPaid },
    });
    showToast(`Взнос ${formatRub(amount)} засчитан в залог`);
  };

  const handleConfirmTransfer = async (payload: {
    fromUser: MemberId;
    toUser: MemberId;
    amount: number;
    purpose: 'settlement' | 'deposit';
    label: string;
  }) => {
    if (payload.purpose === 'deposit') {
      await handleDepositPayment({ amount: payload.amount, note: 'Быстрый перевод по СБП' });
      return;
    }

    const nowIso = new Date().toISOString();
    const fromName = household.profiles[payload.fromUser]?.name || payload.fromUser;
    const toName = household.profiles[payload.toUser]?.name || payload.toUser;

    // If transfer equals exact current net balance, mark open obligations settled cleanly
    const matchesExactCurrentNet =
      Math.abs(Math.abs(summary.currentNetZhenyaOwes) - payload.amount) < 0.02 &&
      ((summary.currentNetZhenyaOwes > 0 && payload.fromUser === 'zhenya') ||
        (summary.currentNetZhenyaOwes < 0 && payload.fromUser === 'alisa'));

    await addNewEntry(
      {
        type: 'payment',
        title: payload.label,
        fromUser: payload.fromUser,
        toUser: payload.toUser,
        amount: roundMoney(payload.amount),
        totalCheckAmount: 0,
        splitMode: 'transfer',
        settled: matchesExactCurrentNet,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: matchesExactCurrentNet ? 'Закрывает текущий взаимозачёт' : 'Частичный перевод',
        receiptItems: [],
        createdBy: actorMember,
        createdAt: nowIso,
        note: 'Подтверждено в No More Debts',
      },
      `${fromName} перевёл(а) ${toName}: <b>${formatRub(payload.amount)}</b> (${payload.label})`
    );

    if (matchesExactCurrentNet) {
      // Mark all currently open obligations settled
      for (const ob of summary.openObligations) {
        await markObligationSettled(ob, true);
      }
    }
    showToast(`Перевод ${formatRub(payload.amount)} записан`);
  };

  const markObligationSettled = async (ob: OpenObligation, silent = false) => {
    if (ob.monthKey) {
      const m = months.find((x) => x.monthKey === ob.monthKey);
      if (!m) return;
      const patched: MonthRecord = {
        ...m,
        rentSettled: ob.kind === 'rent' ? true : m.rentSettled,
        utilitiesSettled: ob.kind === 'utilities' ? true : m.utilitiesSettled,
        internetSettled: ob.kind === 'internet' ? true : m.internetSettled,
      };
      await persistMonth(patched, silent ? undefined : `Оплачено: <b>${ob.title}</b> (${formatRub(ob.amount)})`);
      return;
    }

    if (ob.entryId) {
      const target = entries.find((e) => e.id === ob.entryId);
      if (!target) return;
      const { id, ...rest } = target;
      const updated = { ...rest, settled: true };
      if (isDemo) {
        setEntries((prev) => prev.map((e) => (e.id === id ? { id, ...updated } : e)));
      } else {
        await updateLedgerEntry(id, updated);
        if (!silent) {
          void notifyPartner(
            getPartner(actorMember),
            `Оплачено: <b>${target.title}</b> (${formatRub(target.amount)})`
          );
        }
      }
      if (!silent) {
        hapticSuccess();
        showToast('Отмечено оплаченным');
      }
    }
  };

  const handleDeleteEntry = async (entry: LedgerEntry) => {
    if (isDemo) {
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    } else {
      await deleteLedgerEntry(entry.id);
    }
    if (entry.type === 'deposit_payment') {
      const remainingPaid = entries
        .filter((e) => e.type === 'deposit_payment' && e.id !== entry.id)
        .reduce((acc, e) => acc + e.amount, 0);
      await persistHousehold({
        ...household,
        deposit: { ...household.deposit, paidTotal: roundMoney(remainingPaid) },
      });
    }
    hapticImpact('light');
    showToast('Запись удалена');
  };

  // --- Auth Gate (protects private data on public GitHub Pages) ---
  if (authState === 'loading') {
    return (
      <div className="auth-screen">
        <div className="card auth-card" style={{ textAlign: 'center' }}>
          <h1 className="section-title">No More Debts</h1>
          <p className="muted-text" style={{ marginTop: 8 }}>
            Подключаем синхронизацию…
          </p>
        </div>
      </div>
    );
  }

  if (authState === 'signed_out') {
    return (
      <div className="auth-screen">
        <main className="card auth-card">
          <div className="form-stack">
            <div>
              <h1 className="section-title" style={{ fontSize: '1.375rem' }}>
                No More Debts
              </h1>
              <p className="muted-text" style={{ marginTop: 6 }}>
                Личный трекер совместных долгов Жени и Алисы. Все данные и реквизиты защищены и синхронизируются только для участников пары.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openExternalUrl(`https://t.me/${BOT_USERNAME}`)}
            >
              <ExternalLink size={18} aria-hidden="true" />
              Открыть в Telegram (@{BOT_USERNAME})
            </button>

            <form className="form-stack" onSubmit={handleCodeLogin}>
              <div className="field">
                <label htmlFor="web-code">Вход в браузере по коду из команды /web в боте</label>
                <input
                  id="web-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  placeholder="6-значный код"
                  value={webCodeInput}
                  onChange={(e) => setWebCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </div>

              {authError && (
                <p className="field-hint" role="alert" style={{ color: 'var(--status-danger)' }}>
                  {authError}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-secondary"
                disabled={authSubmitting || webCodeInput.length < 6}
              >
                {authSubmitting ? 'Проверяем код…' : 'Войти по коду'}
              </button>
            </form>

            <button type="button" className="btn btn-ghost" onClick={enterDemoMode}>
              Посмотреть демо-интерфейс (без личных данных)
            </button>
          </div>
        </main>
      </div>
    );
  }

  // --- Compute Header Copy from Active Profile's Perspective ---
  const netCurrent = summary.currentNetZhenyaOwes; // >0 means Zhenya owes Alisa
  const netTotal = summary.totalWithDepositZhenyaOwes;
  const zhenyaName = household.profiles.zhenya?.name || 'Женя';
  const alisaName = household.profiles.alisa?.name || 'Алиса';

  let balanceHeadline = 'Вы в расчёте';
  let balancePrimaryValue = 0;
  let defaultTransferTo: MemberId = getPartner(activeProfile);

  if (Math.abs(netTotal) < 0.01) {
    balanceHeadline = 'Все долги закрыты';
    balancePrimaryValue = 0;
  } else if (netTotal > 0) {
    balancePrimaryValue = netTotal;
    defaultTransferTo = 'alisa';
    balanceHeadline =
      activeProfile === 'zhenya'
        ? `Ты должен Алисе`
        : `${zhenyaName} должен тебе`;
  } else {
    balancePrimaryValue = Math.abs(netTotal);
    defaultTransferTo = 'zhenya';
    balanceHeadline =
      activeProfile === 'alisa'
        ? `Ты должна Жене`
        : `${alisaName} должна тебе`;
  }

  const navItems: Array<{ id: TabId; label: string; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Сводка', icon: LayoutGrid },
    { id: 'months', label: 'Месяцы', icon: CalendarRange },
    ...(household.settings.foodModeEnabled
      ? [{ id: 'food' as TabId, label: 'Еда · Тест', icon: ShoppingBasket }]
      : []),
    { id: 'settings', label: 'Настройки', icon: Settings },
  ];

  const foodEntries = entries.filter((e) => e.type === 'food');

  return (
    <div className="app-shell">
      {/* Telegram-profile inspired color-blocked header */}
      <header className="profile-header">
        <HeaderPattern profile={activeProfile} />
        <div className="profile-header-inner">
          <div className="header-top-row">
            <div className="brand-mark">
              <div className="brand-avatar" aria-hidden="true">
                {activeProfile === 'alisa' ? 'А' : 'Ж'}
              </div>
              <div className="brand-titles">
                <span className="brand-wordmark">No More Debts</span>
                <span className="brand-sub">
                  @{household.profiles[activeProfile]?.username}
                  {isDemo ? ' · демо' : ''}
                </span>
              </div>
            </div>

            <div className="profile-segment" role="group" aria-label="Переключить профиль">
              <button
                type="button"
                className="profile-segment-btn"
                aria-pressed={activeProfile === 'zhenya'}
                onClick={() => {
                  hapticSelection();
                  setActiveProfile('zhenya');
                }}
              >
                {zhenyaName}
              </button>
              <button
                type="button"
                className="profile-segment-btn"
                aria-pressed={activeProfile === 'alisa'}
                onClick={() => {
                  hapticSelection();
                  setActiveProfile('alisa');
                }}
              >
                {alisaName}
              </button>
            </div>
          </div>

          <div className="balance-stage">
            <p className="balance-caption">{balanceHeadline}</p>
            <h1 className="balance-amount tabular">{formatRub(balancePrimaryValue)}</h1>
            <p className="balance-breakdown-line tabular">
              Текущие платежи: {formatRub(Math.abs(netCurrent))}
              {netCurrent > 0
                ? ` (${zhenyaName} → ${alisaName})`
                : netCurrent < 0
                ? ` (${alisaName} → ${zhenyaName})`
                : ''}
              {' · '}Остаток залога: {formatRub(summary.deposit.remaining)}
            </p>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="btn btn-header-primary"
              onClick={() => {
                hapticImpact('light');
                setTransferPreset({
                  amount: Math.abs(netCurrent) > 0 ? Math.abs(netCurrent) : summary.deposit.recommendedMonthly,
                  toUser: defaultTransferTo,
                  purpose: Math.abs(netCurrent) > 0 ? 'settlement' : 'deposit',
                  label: Math.abs(netCurrent) > 0 ? 'Перевод по взаимозачёту' : 'Взнос по залогу',
                });
                setTransferOpen(true);
              }}
            >
              <ArrowUpRight size={19} aria-hidden="true" />
              Быстрый перевод
            </button>
            <button
              type="button"
              className="btn btn-header-secondary"
              onClick={() => {
                hapticImpact('light');
                setDebtModal({ open: true, kind: 'debt' });
              }}
            >
              <Plus size={19} aria-hidden="true" />
              Долг
            </button>
          </div>
        </div>
      </header>

      {/* Single-line Desktop Navigation */}
      <nav className="desktop-nav" aria-label="Разделы приложения" role="tablist">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className="desktop-nav-tab"
              onClick={() => {
                hapticSelection();
                setTab(item.id);
              }}
            >
              <Icon size={18} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Active Workspace Tab */}
      <main className="main-content">
        {tab === 'overview' && (
          <OverviewTab
            activeProfile={activeProfile}
            household={household}
            summary={summary}
            entries={entries}
            onOpenTransfer={(preset) => {
              setTransferPreset(preset || null);
              setTransferOpen(true);
            }}
            onOpenNewDebt={() => setDebtModal({ open: true, kind: 'debt' })}
            onOpenDepositPay={(suggested) =>
              setDebtModal({ open: true, kind: 'deposit', suggested })
            }
            onSetDepositTargetMonths={(targetMonths) =>
              void persistHousehold({
                ...household,
                deposit: { ...household.deposit, targetMonths },
              })
            }
            onMarkObligationSettled={(ob) => void markObligationSettled(ob)}
            onDeleteEntry={(entry) => void handleDeleteEntry(entry)}
          />
        )}

        {tab === 'months' && (
          <MonthsTab
            household={household}
            months={months}
            onUpdateMonth={(m, notifyText) => void persistMonth(m, notifyText)}
            onAddNextMonth={() => void handleAddNextMonth()}
          />
        )}

        {tab === 'food' && household.settings.foodModeEnabled && (
          <FoodTab
            activeProfile={activeProfile}
            household={household}
            foodEntries={foodEntries}
            onOpenScanner={() => setScannerOpen(true)}
            onAddFoodExpense={(payload) => handleAddDebtOrFood('food', payload)}
            onToggleSettled={(entry) =>
              void markObligationSettled({
                id: `entry_${entry.id}`,
                kind: 'food',
                title: entry.title,
                subtitle: '',
                fromUser: entry.fromUser,
                toUser: entry.toUser,
                amount: entry.amount,
                entryId: entry.id,
              })
            }
          />
        )}

        {tab === 'settings' && (
          <SettingsTab
            household={household}
            colorScheme={colorScheme}
            isDemo={isDemo}
            authenticatedMember={authMember}
            onChangeColorScheme={setColorScheme}
            onSaveHousehold={persistHousehold}
            onSignOut={() => void handleSignOut()}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="bottom-nav" aria-label="Навигация" role="tablist">
        <div className="bottom-nav-inner">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className="nav-tab"
                onClick={() => {
                  hapticSelection();
                  setTab(item.id);
                }}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Native Top-Layer Modal Sheets */}
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        activeProfile={activeProfile}
        household={household}
        preset={transferPreset}
        onConfirmTransfer={handleConfirmTransfer}
        onToast={showToast}
      />

      <NewDebtModal
        open={debtModal.open}
        kind={debtModal.kind}
        suggestedAmount={debtModal.suggested}
        activeProfile={activeProfile}
        household={household}
        onClose={() => setDebtModal((prev) => ({ ...prev, open: false }))}
        onSubmitDebt={(payload) => handleAddDebtOrFood('debt', payload)}
        onSubmitDeposit={handleDepositPayment}
      />

      <QrReceiptModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        activeProfile={activeProfile}
        household={household}
        isDemo={isDemo}
        onSaveReceipt={(payload) =>
          handleAddDebtOrFood('food', {
            title: payload.title,
            paidBy: payload.paidBy,
            amount: payload.amount,
            totalCheckAmount: payload.totalCheckAmount,
            splitMode: 'receipt',
            receiptSummary: payload.receiptSummary,
            receiptItems: payload.receiptItems,
            note: payload.note,
          })
        }
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
