import type {
  HouseholdConfig,
  LedgerEntry,
  MemberId,
  MonthRecord,
  MtsBreakdown,
  OpenObligation,
  TariffConfig,
} from '../types';

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function getPartner(member: MemberId): MemberId {
  return member === 'zhenya' ? 'alisa' : 'zhenya';
}

export function memberDative(member: MemberId): string {
  return member === 'zhenya' ? 'Жене' : 'Алисе';
}

export function formatRub(amount: number, showSign = false): string {
  const rounded = roundMoney(amount);
  const abs = Math.abs(rounded);
  const hasKopecks = Math.round(abs * 100) % 100 !== 0;
  const formatted = abs.toLocaleString('ru-RU', {
    minimumFractionDigits: hasKopecks ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const sign = showSign ? (rounded > 0 ? '+' : rounded < 0 ? '−' : '') : rounded < 0 ? '−' : '';
  return `${sign}${formatted} ₽`;
}

export function formatRawAmount(amount: number): string {
  const rounded = roundMoney(Math.abs(amount));
  const hasKopecks = Math.round(rounded * 100) % 100 !== 0;
  return hasKopecks ? rounded.toFixed(2) : String(Math.round(rounded));
}

const MONTH_NAMES_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const MONTH_NAMES_SHORT_RU = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

export function formatMonthLabel(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  return `${MONTH_NAMES_RU[monthIdx] || m[2]} ${year}`;
}

export function formatShortMonthLabel(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const shortYear = m[1].slice(2);
  const monthIdx = Number(m[2]) - 1;
  return `${MONTH_NAMES_SHORT_RU[monthIdx] || m[2]} ${shortYear}`;
}

export function getNextMonthKey(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return '2027-01';
  let year = Number(m[1]);
  let month = Number(m[2]) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function diffMonths(startKey: string, targetKey: string): number {
  const s = startKey.match(/^(\d{4})-(\d{2})$/);
  const t = targetKey.match(/^(\d{4})-(\d{2})$/);
  if (!s || !t) return 0;
  return (Number(t[1]) - Number(s[1])) * 12 + (Number(t[2]) - Number(s[2]));
}

/**
 * Returns the active billing month key (YYYY-MM) and the rolling window of `count` months
 * starting from the current billing period (inclusive), never earlier than contractDate.
 */
export function getRollingMonthsWindow(
  contractDate: string,
  billingDay: number,
  count = 6,
  now = new Date()
): Array<{ monthKey: string; monthIndex: number }> {
  const contractKey =
    contractDate && /^\d{4}-\d{2}/.test(contractDate) ? contractDate.slice(0, 7) : '2026-12';

  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  // Before billingDay, the active rental period is still the previous month's cycle
  if (now.getDate() < Math.max(1, Math.min(28, billingDay || 20))) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  let startKey = `${year}-${String(month).padStart(2, '0')}`;
  if (diffMonths(contractKey, startKey) < 0) {
    startKey = contractKey;
  }

  const out: Array<{ monthKey: string; monthIndex: number }> = [];
  let cur = startKey;
  for (let i = 0; i < count; i++) {
    const idx = Math.max(1, diffMonths(contractKey, cur) + 1);
    out.push({ monthKey: cur, monthIndex: idx });
    cur = getNextMonthKey(cur);
  }
  return out;
}

export interface RentBreakdown {
  rentTotal: number;
  deductionsTotal: number;
  payableToLandlord: number;
  eachShare: number;
  fromUser: MemberId;
  toUser: MemberId;
  shareDue: number;
}

/**
 * Computes rent split taking landlord-approved deductions into account.
 * Example: 60,000 rent, Alisa pays landlord, Zhenya paid 1,000 for keys ->
 * Albina gets 59,000; Zhenya already covered 1,000 of his 30,000 half -> Zhenya owes Alisa 29,000.
 */
export function calcRentBreakdown(m: MonthRecord): RentBreakdown {
  const rentTotal = roundMoney(m.rentTotal);
  const deductions = Array.isArray(m.rentDeductions) ? m.rentDeductions : [];
  const deductionsTotal = roundMoney(
    deductions.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0)
  );
  const payableToLandlord = roundMoney(Math.max(0, rentTotal - deductionsTotal));
  const eachShare = roundMoney(rentTotal / 2);

  const payer = m.rentPaidBy;
  const debtor = getPartner(payer);
  const debtorPaidDeductions = roundMoney(
    deductions
      .filter((d) => d.paidBy === debtor)
      .reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0)
  );

  // Net amount debtor owes payer for this month's rent
  const signedDebtorOwes = roundMoney(eachShare - debtorPaidDeductions);
  if (signedDebtorOwes >= 0) {
    return {
      rentTotal,
      deductionsTotal,
      payableToLandlord,
      eachShare,
      fromUser: debtor,
      toUser: payer,
      shareDue: signedDebtorOwes,
    };
  }
  return {
    rentTotal,
    deductionsTotal,
    payableToLandlord,
    eachShare,
    fromUser: payer,
    toUser: debtor,
    shareDue: Math.abs(signedDebtorOwes),
  };
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatFullDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Computes MTS 1 Gbps internet + router + setup split.
 * Alisa pays exactly 50% of the clean internet tariff (no Zhenya mobile diff) + router + setup.
 */
export function calcMtsMonthBreakdown(
  tariff: TariffConfig,
  monthIndex: number,
  customTotal = 0,
  customBase = 0
): MtsBreakdown {
  if (customTotal > 0 && customBase > 0) {
    const alisaShare = roundMoney(customBase / 2);
    const zhenyaShare = roundMoney(customTotal - alisaShare);
    const mobileDiff = roundMoney(Math.max(0, customTotal - customBase));
    return {
      monthType: 'custom',
      monthTypeLabel: 'Своя сумма за месяц',
      zhenyaTotalBill: roundMoney(customTotal),
      sharedBase: roundMoney(customBase),
      mobileDiff,
      alisaShare,
      zhenyaShare,
      includesSetup: false,
      isPromo: false,
    };
  }

  const isPromo = monthIndex <= tariff.promoMonths;
  const includesSetup = monthIndex === 1;
  const zhenyaTariff = isPromo ? tariff.mtsZhenyaPromo : tariff.mtsZhenyaFull;
  const baseTariff = isPromo ? tariff.mtsBasePromo : tariff.mtsBaseFull;
  const setup = includesSetup ? tariff.setupFee : 0;

  const zhenyaTotalBill = roundMoney(zhenyaTariff + tariff.routerRent + setup);
  const sharedBase = roundMoney(baseTariff + tariff.routerRent + setup);
  const mobileDiff = roundMoney(Math.max(0, zhenyaTariff - baseTariff));
  const alisaShare = roundMoney(sharedBase / 2);
  const zhenyaShare = roundMoney(zhenyaTotalBill - alisaShare);

  if (includesSetup) {
    return {
      monthType: 'first_promo_setup',
      monthTypeLabel: '1-й месяц: акция −50% + роутер + монтаж',
      zhenyaTotalBill,
      sharedBase,
      mobileDiff,
      alisaShare,
      zhenyaShare,
      includesSetup: true,
      isPromo,
    };
  }
  if (isPromo) {
    return {
      monthType: 'promo',
      monthTypeLabel: `${monthIndex}-й месяц: акция −50% + роутер`,
      zhenyaTotalBill,
      sharedBase,
      mobileDiff,
      alisaShare,
      zhenyaShare,
      includesSetup: false,
      isPromo: true,
    };
  }
  return {
    monthType: 'standard',
    monthTypeLabel: 'Стандартный месяц: полный тариф + роутер',
    zhenyaTotalBill,
    sharedBase,
    mobileDiff,
    alisaShare,
    zhenyaShare,
    includesSetup: false,
    isPromo: false,
  };
}

export interface MonthBalance {
  zhenyaOwes: number;
  alisaOwes: number;
  netZhenyaOwes: number;
  hasActive: boolean;
  allSettled: boolean;
}

export function calcMonthBalance(tariff: TariffConfig, m: MonthRecord): MonthBalance {
  let zhenyaOwes = 0;
  let alisaOwes = 0;

  const add = (fromUser: MemberId, amount: number) => {
    const v = roundMoney(amount);
    if (v <= 0) return;
    if (fromUser === 'zhenya') zhenyaOwes = roundMoney(zhenyaOwes + v);
    else alisaOwes = roundMoney(alisaOwes + v);
  };

  if (m.rentActive && !m.rentSettled && m.rentTotal > 0) {
    const rb = calcRentBreakdown(m);
    if (rb.shareDue > 0) add(rb.fromUser, rb.shareDue);
  }
  if (!m.utilitiesSettled && m.utilitiesTotal > 0) {
    add(getPartner(m.utilitiesPaidBy), m.utilitiesTotal / 2);
  }
  if (m.internetActive && !m.internetSettled) {
    const mts = calcMtsMonthBreakdown(
      tariff,
      m.monthIndex,
      m.internetCustomTotal,
      m.internetCustomBase
    );
    add(getPartner(m.internetPaidBy), mts.alisaShare);
  }

  const hasActive = m.rentActive || m.internetActive || m.utilitiesTotal > 0;
  const allSettled =
    hasActive &&
    (!m.rentActive || m.rentSettled) &&
    (m.utilitiesTotal === 0 || m.utilitiesSettled) &&
    (!m.internetActive || m.internetSettled);

  return {
    zhenyaOwes,
    alisaOwes,
    netZhenyaOwes: roundMoney(zhenyaOwes - alisaOwes),
    hasActive,
    allSettled,
  };
}

export interface DepositForecast {
  totalTarget: number;
  paidTotal: number;
  remaining: number;
  progressPct: number;
  paymentsCount: number;
  avgMonthlyPayment: number;
  recommendedMonthly: number;
  monthsAtCurrentPace: number | null;
  estimatedMonthsAtTarget: number;
  suggestedPlans: Array<{ months: number; perMonth: number }>;
}

export interface BalanceSummary {
  /** Positive means Zhenya owes Alisa; negative means Alisa owes Zhenya (excluding deposit) */
  currentNetZhenyaOwes: number;
  /** Positive means Zhenya owes Alisa; negative means Alisa owes Zhenya (including remaining deposit) */
  totalWithDepositZhenyaOwes: number;
  zhenyaOwesCurrentGross: number;
  alisaOwesCurrentGross: number;
  openObligations: OpenObligation[];
  deposit: DepositForecast;
}

export function computeBalances(
  household: HouseholdConfig,
  months: MonthRecord[],
  entries: LedgerEntry[]
): BalanceSummary {
  const openObligations: OpenObligation[] = [];
  let zhenyaOwesCurrentGross = 0;
  let alisaOwesCurrentGross = 0;

  const addObligation = (ob: OpenObligation) => {
    const amt = roundMoney(ob.amount);
    if (amt <= 0) return;
    openObligations.push({ ...ob, amount: amt });
    if (ob.fromUser === 'zhenya' && ob.toUser === 'alisa') {
      zhenyaOwesCurrentGross = roundMoney(zhenyaOwesCurrentGross + amt);
    } else if (ob.fromUser === 'alisa' && ob.toUser === 'zhenya') {
      alisaOwesCurrentGross = roundMoney(alisaOwesCurrentGross + amt);
    }
  };

  // 1. Monthly obligations (rent, utilities, MTS internet)
  const sortedMonths = [...months].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  for (const m of sortedMonths) {
    const label = formatShortMonthLabel(m.monthKey);

    if (m.rentActive && !m.rentSettled && m.rentTotal > 0) {
      const rb = calcRentBreakdown(m);
      if (rb.shareDue > 0) {
        addObligation({
          id: `rent_${m.monthKey}`,
          kind: 'rent',
          title: `Аренда · ${label}`,
          subtitle:
            rb.deductionsTotal > 0
              ? `С вычетами −${formatRub(rb.deductionsTotal)}`
              : `50% от ${formatRub(m.rentTotal)}`,
          fromUser: rb.fromUser,
          toUser: rb.toUser,
          amount: rb.shareDue,
          monthKey: m.monthKey,
        });
      }
    }

    if (!m.utilitiesSettled && m.utilitiesTotal > 0) {
      const share = roundMoney(m.utilitiesTotal / 2);
      const debtor = getPartner(m.utilitiesPaidBy);
      addObligation({
        id: `util_${m.monthKey}`,
        kind: 'utilities',
        title: `Счётчики и ЖКУ · ${label}`,
        subtitle: m.utilitiesNote || `50% от ${formatRub(m.utilitiesTotal)}`,
        fromUser: debtor,
        toUser: m.utilitiesPaidBy,
        amount: share,
        monthKey: m.monthKey,
      });
    }

    if (m.internetActive && !m.internetSettled) {
      const mts = calcMtsMonthBreakdown(
        household.tariff,
        m.monthIndex,
        m.internetCustomTotal,
        m.internetCustomBase
      );
      const debtor = getPartner(m.internetPaidBy);
      addObligation({
        id: `net_${m.monthKey}`,
        kind: 'internet',
        title: `Интернет МТС · ${label}`,
        subtitle: `50% чистой базы (${formatRub(mts.sharedBase)})`,
        fromUser: debtor,
        toUser: m.internetPaidBy,
        amount: mts.alisaShare,
        monthKey: m.monthKey,
      });
    }
  }

  // 2. Unsettled extra debts & food entries
  for (const e of entries) {
    if ((e.type === 'debt' || e.type === 'food') && !e.settled && e.amount > 0) {
      addObligation({
        id: `entry_${e.id}`,
        kind: e.type === 'food' ? 'food' : 'debt',
        title: e.title,
        subtitle:
          e.receiptSummary ||
          (e.splitMode === 'half' && e.totalCheckAmount > 0
            ? `50% от ${formatRub(e.totalCheckAmount)}`
            : e.note || formatShortDate(e.createdAt)),
        fromUser: e.fromUser,
        toUser: e.toUser,
        amount: e.amount,
        entryId: e.id,
      });
    }
  }

  // 3. Direct settlement transfers that are not tied to closing a specific item
  let transfersNetZhenyaPaid = 0;
  for (const e of entries) {
    if (e.type === 'payment' && !e.settled) {
      if (e.fromUser === 'zhenya' && e.toUser === 'alisa') {
        transfersNetZhenyaPaid = roundMoney(transfersNetZhenyaPaid + e.amount);
      } else if (e.fromUser === 'alisa' && e.toUser === 'zhenya') {
        transfersNetZhenyaPaid = roundMoney(transfersNetZhenyaPaid - e.amount);
      }
    }
  }

  const currentNetZhenyaOwes = roundMoney(
    zhenyaOwesCurrentGross - alisaOwesCurrentGross - transfersNetZhenyaPaid
  );

  // 4. Smart deposit installment progress & forecast
  const depositEntries = entries.filter((e) => e.type === 'deposit_payment');
  const paidFromEntries = roundMoney(
    depositEntries.reduce((acc, item) => acc + (Number(item.amount) || 0), 0)
  );
  const totalTarget = roundMoney(household.deposit.totalTarget || 30000);
  const paidTotal = Math.min(totalTarget, Math.max(paidFromEntries, roundMoney(household.deposit.paidTotal || 0)));
  const remaining = roundMoney(Math.max(0, totalTarget - paidTotal));
  const progressPct = totalTarget > 0 ? Math.min(100, Math.round((paidTotal / totalTarget) * 1000) / 10) : 100;

  // Compute average monthly pace from unique months with deposit payments
  const uniqueDepositMonths = new Set(
    depositEntries.map((e) => (e.monthKey || e.createdAt.slice(0, 7)))
  );
  const avgMonthlyPayment =
    uniqueDepositMonths.size > 0
      ? roundMoney(paidFromEntries / uniqueDepositMonths.size)
      : 0;

  const targetMonths = Math.max(1, Math.min(24, household.deposit.targetMonths || 6));
  const recommendedMonthly = remaining > 0 ? Math.ceil(remaining / targetMonths / 100) * 100 : 0;
  const monthsAtCurrentPace =
    remaining <= 0
      ? 0
      : avgMonthlyPayment > 0
      ? Math.ceil(remaining / avgMonthlyPayment)
      : null;

  const suggestedPlans = [3, 6, 10].map((monthsCount) => ({
    months: monthsCount,
    perMonth: remaining > 0 ? Math.ceil(remaining / monthsCount / 100) * 100 : 0,
  }));

  const depositSign = household.deposit.owedBy === 'zhenya' ? 1 : -1;
  const totalWithDepositZhenyaOwes = roundMoney(currentNetZhenyaOwes + depositSign * remaining);

  return {
    currentNetZhenyaOwes,
    totalWithDepositZhenyaOwes,
    zhenyaOwesCurrentGross,
    alisaOwesCurrentGross,
    openObligations,
    deposit: {
      totalTarget,
      paidTotal,
      remaining,
      progressPct,
      paymentsCount: depositEntries.length,
      avgMonthlyPayment,
      recommendedMonthly,
      monthsAtCurrentPace,
      estimatedMonthsAtTarget: remaining <= 0 ? 0 : targetMonths,
      suggestedPlans,
    },
  };
}
