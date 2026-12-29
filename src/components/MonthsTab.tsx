import { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Droplets, Home, Plus, Wifi, X } from 'lucide-react';
import type { AvatarsMap, HouseholdConfig, MemberId, MonthRecord, RentDeduction } from '../types';
import {
  calcMonthBalance,
  calcMtsMonthBreakdown,
  calcRentBreakdown,
  formatMonthLabel,
  formatRub,
  formatShortMonthLabel,
  getPartner,
  memberDative,
  roundMoney,
} from '../utils/finance';
import { Avatar } from './Avatar';

interface MonthsTabProps {
  household: HouseholdConfig;
  avatars: AvatarsMap;
  months: MonthRecord[];
  useNetting: boolean;
  onUpdateMonth: (month: MonthRecord, notifyText?: string) => void;
  onOpenTransfer: (preset: {
    amount: number;
    toUser: MemberId;
    purpose: 'settlement' | 'deposit';
    label: string;
  }) => void;
}

export function MonthsTab({
  household,
  avatars,
  months,
  useNetting,
  onUpdateMonth,
  onOpenTransfer,
}: MonthsTabProps) {
  const sorted = [...months].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const [selectedKey, setSelectedKey] = useState<string>(sorted[0]?.monthKey || '2026-12');
  const activeMonth = sorted.find((m) => m.monthKey === selectedKey) || sorted[0];

  const [utilDraft, setUtilDraft] = useState<string>('');
  const [utilNoteDraft, setUtilNoteDraft] = useState<string>('');
  const [editingUtilKey, setEditingUtilKey] = useState<string | null>(null);

  const [addingDedKey, setAddingDedKey] = useState<string | null>(null);
  const [dedReason, setDedReason] = useState('');
  const [dedAmount, setDedAmount] = useState('');
  const [dedPaidBy, setDedPaidBy] = useState<MemberId>('zhenya');

  if (!activeMonth) {
    return (
      <section className="card">
        <h2 className="section-title">Месяцы</h2>
        <p className="muted-text" style={{ marginTop: 8 }}>
          Расписание месяцев загружается автоматически…
        </p>
      </section>
    );
  }

  const mts = calcMtsMonthBreakdown(
    household.tariff,
    activeMonth.monthIndex,
    activeMonth.internetCustomTotal,
    activeMonth.internetCustomBase
  );
  const rent = calcRentBreakdown(activeMonth);
  const monthBal = calcMonthBalance(household.tariff, activeMonth);
  const deductions = Array.isArray(activeMonth.rentDeductions) ? activeMonth.rentDeductions : [];

  const memberName = (id: MemberId) => household.profiles[id]?.name || id;
  const utilDebtor = getPartner(activeMonth.utilitiesPaidBy);
  const utilShare = roundMoney(activeMonth.utilitiesTotal / 2);
  const label = formatMonthLabel(activeMonth.monthKey);

  const openUtilEdit = () => {
    setUtilDraft(activeMonth.utilitiesTotal > 0 ? String(activeMonth.utilitiesTotal) : '');
    setUtilNoteDraft(activeMonth.utilitiesNote || '');
    setEditingUtilKey(activeMonth.monthKey);
  };

  const saveUtilities = (e: React.FormEvent) => {
    e.preventDefault();
    const val = roundMoney(parseFloat(utilDraft.replace(',', '.')) || 0);
    onUpdateMonth(
      {
        ...activeMonth,
        utilitiesTotal: Math.max(0, val),
        utilitiesNote: utilNoteDraft.trim().slice(0, 180),
        utilitiesSettled: val === 0 ? false : activeMonth.utilitiesSettled,
      },
      val > 0
        ? `Счётчики за ${label}: <b>${formatRub(val)}</b> (по ${formatRub(val / 2)})`
        : undefined
    );
    setEditingUtilKey(null);
  };

  const saveDeduction = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = roundMoney(parseFloat(dedAmount.replace(',', '.')) || 0);
    const reason = dedReason.trim().slice(0, 80);
    if (amt <= 0 || !reason) return;
    if (deductions.length >= 20) return;

    const nextList: RentDeduction[] = [
      ...deductions,
      {
        id: `ded_${Date.now()}`,
        reason,
        amount: amt,
        paidBy: dedPaidBy,
      },
    ];
    onUpdateMonth(
      { ...activeMonth, rentDeductions: nextList },
      `Вычет из аренды (${label}): <b>${reason}</b> −${formatRub(amt)} (оплатил(а) ${memberName(dedPaidBy)})`
    );
    setDedReason('');
    setDedAmount('');
    setAddingDedKey(null);
  };

  const removeDeduction = (dedId: string) => {
    const nextList = deductions.filter((d) => d.id !== dedId);
    onUpdateMonth({ ...activeMonth, rentDeductions: nextList });
  };

  const netAbs = Math.abs(monthBal.netZhenyaOwes);
  const netToUser: MemberId = monthBal.netZhenyaOwes >= 0 ? 'alisa' : 'zhenya';

  return (
    <>
      {/* Auto-populated 6-month scrollable strip */}
      <div className="month-strip" role="tablist" aria-label="Расчётные месяцы">
        {sorted.map((m) => {
          const bal = calcMonthBalance(household.tariff, m);
          const selected = m.monthKey === activeMonth.monthKey;
          return (
            <button
              key={m.monthKey}
              type="button"
              role="tab"
              aria-selected={selected}
              className="month-pill"
              onClick={() => {
                setSelectedKey(m.monthKey);
                setEditingUtilKey(null);
                setAddingDedKey(null);
              }}
            >
              <span
                className={`month-dot ${!bal.hasActive ? 'muted' : bal.allSettled ? 'ok' : 'pending'}`}
                aria-hidden="true"
              />
              <span>{formatShortMonthLabel(m.monthKey)}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Bilateral Summary for Selected Month */}
      <section className="card" aria-labelledby="month-summary-heading">
        <div className="card-header">
          <h2 id="month-summary-heading" className="section-title">
            {label}
          </h2>
          <span className={`status-inline ${!monthBal.hasActive ? 'muted' : monthBal.allSettled ? 'ok' : 'pending'}`}>
            {!monthBal.hasActive ? (
              'План'
            ) : monthBal.allSettled ? (
              <>
                <CheckCircle2 size={15} aria-hidden="true" />
                Закрыт
              </>
            ) : (
              <>
                <Clock size={15} aria-hidden="true" />
                В расчёте
              </>
            )}
          </span>
        </div>

        <div className="bilateral-card-rows">
          <div className="bilateral-row">
            <span className="bilateral-who">
              <Avatar member="zhenya" name={memberName('zhenya')} src={avatars.zhenya} size="xs" />
              <span>{memberName('zhenya')} → {memberDative('alisa')}</span>
            </span>
            <strong className="amount-val tabular">{formatRub(monthBal.zhenyaOwes)}</strong>
          </div>
          <div className="bilateral-row">
            <span className="bilateral-who">
              <Avatar member="alisa" name={memberName('alisa')} src={avatars.alisa} size="xs" />
              <span>{memberName('alisa')} → {memberDative('zhenya')}</span>
            </span>
            <strong className="amount-val tabular">{formatRub(monthBal.alisaOwes)}</strong>
          </div>
        </div>

        {useNetting && netAbs > 0 && (
          <div className="month-net-footer">
            <div className="row-main">
              <span className="muted-text">
                Взаиморасчёт: {memberName(getPartner(netToUser))} → {memberDative(netToUser)}
              </span>
              <strong className="amount-val tabular">{formatRub(netAbs)}</strong>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-compact"
              onClick={() =>
                onOpenTransfer({
                  amount: netAbs,
                  toUser: netToUser,
                  purpose: 'settlement',
                  label: `Взаиморасчёт за ${label}`,
                })
              }
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              Перевести
            </button>
          </div>
        )}
      </section>

      {/* Rent Card with Landlord Deductions */}
      <section className="card" aria-labelledby="rent-heading">
        <div className="card-header">
          <h2 id="rent-heading" className="section-title title-with-icon">
            <Home size={18} aria-hidden="true" />
            Аренда
          </h2>
          <span className={`status-inline ${!activeMonth.rentActive ? 'muted' : activeMonth.rentSettled ? 'ok' : 'pending'}`}>
            {!activeMonth.rentActive ? 'Не активна' : activeMonth.rentSettled ? 'Оплачено' : 'К оплате'}
          </span>
        </div>

        <div className="bill-main-row">
          <div className="row-main">
            <span className="row-title tabular">
              {rent.deductionsTotal > 0
                ? `${household.apartment.landlordName}: ${formatRub(rent.payableToLandlord)}`
                : formatRub(rent.rentTotal)}
            </span>
            <span className="row-sub">
              {rent.deductionsTotal > 0 ? (
                <>
                  {formatRub(rent.rentTotal)} − {formatRub(rent.deductionsTotal)} вычет ·{' '}
                </>
              ) : null}
              платит {memberName(activeMonth.rentPaidBy)} ·{' '}
              <span className="date-muted">{household.apartment.billingDay}-е число</span>
            </span>
          </div>
          <div className="row-amount-col">
            <span className="amount-val tabular">{formatRub(rent.shareDue)}</span>
            <span className="row-sub">
              {memberName(rent.fromUser)} → {memberDative(rent.toUser)}
            </span>
          </div>
        </div>

        {/* Saved landlord deductions (duplicate keys, minor repairs, etc.) */}
        {deductions.length > 0 && (
          <ul className="deduction-list" aria-label="Вычеты из аренды">
            {deductions.map((d) => (
              <li key={d.id} className="deduction-item">
                <div className="row-main">
                  <span className="body-text">{d.reason}</span>
                  <span className="date-muted">Оплатил(а): {memberName(d.paidBy)}</span>
                </div>
                <div className="row-right">
                  <span className="amount-val ok tabular">−{formatRub(d.amount)}</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={`Удалить вычет: ${d.reason}`}
                    onClick={() => removeDeduction(d.id)}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Inline Add Deduction Form */}
        {addingDedKey === activeMonth.monthKey && (
          <form className="deduction-form form-stack" onSubmit={saveDeduction}>
            <div className="field">
              <label htmlFor="ded-reason">Причина вычета ({household.apartment.landlordName})</label>
              <input
                id="ded-reason"
                type="text"
                placeholder="Например, дубликат ключей"
                value={dedReason}
                onChange={(e) => setDedReason(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="field-grid-2">
              <div className="field">
                <label htmlFor="ded-sum">Сумма (₽)</label>
                <input
                  id="ded-sum"
                  type="text"
                  inputMode="decimal"
                  placeholder="1000"
                  value={dedAmount}
                  onChange={(e) => setDedAmount(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="ded-payer">Кто оплатил</label>
                <select
                  id="ded-payer"
                  value={dedPaidBy}
                  onChange={(e) => setDedPaidBy(e.target.value as MemberId)}
                >
                  <option value="zhenya">{memberName('zhenya')}</option>
                  <option value="alisa">{memberName('alisa')}</option>
                </select>
              </div>
            </div>
            <div className="field-grid-2">
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => setAddingDedKey(null)}
              >
                Отмена
              </button>
              <button type="submit" className="btn btn-primary btn-compact">
                Добавить вычет
              </button>
            </div>
          </form>
        )}

        <div className="bill-actions">
          {activeMonth.rentActive ? (
            <>
              <button
                type="button"
                className={activeMonth.rentSettled ? 'btn btn-secondary btn-compact' : 'btn btn-primary btn-compact'}
                onClick={() =>
                  onUpdateMonth(
                    { ...activeMonth, rentSettled: !activeMonth.rentSettled },
                    !activeMonth.rentSettled
                      ? `Аренда за ${label} (${formatRub(rent.shareDue)}) отмечена оплаченной`
                      : undefined
                  )
                }
              >
                {activeMonth.rentSettled ? 'Оплачено ✓' : 'Оплачено'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() =>
                  setAddingDedKey((prev) =>
                    prev === activeMonth.monthKey ? null : activeMonth.monthKey
                  )
                }
              >
                <Plus size={15} aria-hidden="true" />
                Вычет
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-compact"
                onClick={() =>
                  onUpdateMonth({ ...activeMonth, rentActive: false, rentSettled: false })
                }
              >
                Убрать
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => onUpdateMonth({ ...activeMonth, rentActive: true })}
              >
                Учесть в месяце
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-compact"
                onClick={() =>
                  setAddingDedKey((prev) =>
                    prev === activeMonth.monthKey ? null : activeMonth.monthKey
                  )
                }
              >
                <Plus size={15} aria-hidden="true" />
                Вычет
              </button>
            </>
          )}
        </div>
      </section>

      {/* Utilities Card */}
      <section className="card" aria-labelledby="util-heading">
        <div className="card-header">
          <h2 id="util-heading" className="section-title title-with-icon">
            <Droplets size={18} aria-hidden="true" />
            Счётчики и ЖКУ
          </h2>
          <span className={`status-inline ${activeMonth.utilitiesTotal === 0 ? 'muted' : activeMonth.utilitiesSettled ? 'ok' : 'pending'}`}>
            {activeMonth.utilitiesTotal === 0
              ? 'Не внесено'
              : activeMonth.utilitiesSettled
              ? 'Оплачено'
              : 'К оплате'}
          </span>
        </div>

        {editingUtilKey === activeMonth.monthKey ? (
          <form className="form-stack" onSubmit={saveUtilities}>
            <div className="field-grid-2">
              <div className="field">
                <label htmlFor="util-sum">Сумма (₽)</label>
                <input
                  id="util-sum"
                  type="text"
                  inputMode="decimal"
                  placeholder="4250"
                  value={utilDraft}
                  onChange={(e) => setUtilDraft(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="util-payer">Кто оплатил</label>
                <select
                  id="util-payer"
                  value={activeMonth.utilitiesPaidBy}
                  onChange={(e) =>
                    onUpdateMonth({
                      ...activeMonth,
                      utilitiesPaidBy: e.target.value as MemberId,
                    })
                  }
                >
                  <option value="alisa">{memberName('alisa')}</option>
                  <option value="zhenya">{memberName('zhenya')}</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="util-note">Комментарий</label>
              <input
                id="util-note"
                type="text"
                placeholder="Вода, свет…"
                value={utilNoteDraft}
                onChange={(e) => setUtilNoteDraft(e.target.value)}
              />
            </div>
            <div className="field-grid-2">
              <button type="button" className="btn btn-secondary" onClick={() => setEditingUtilKey(null)}>
                Отмена
              </button>
              <button type="submit" className="btn btn-primary">
                Сохранить
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="bill-main-row">
              <div className="row-main">
                <span className="row-title tabular">{formatRub(activeMonth.utilitiesTotal)}</span>
                <span className="row-sub">
                  {activeMonth.utilitiesNote || `50/50 · платит ${memberName(activeMonth.utilitiesPaidBy)}`}
                </span>
              </div>
              {activeMonth.utilitiesTotal > 0 && (
                <div className="row-amount-col">
                  <span className="amount-val tabular">{formatRub(utilShare)}</span>
                  <span className="row-sub">
                    {memberName(utilDebtor)} → {memberDative(activeMonth.utilitiesPaidBy)}
                  </span>
                </div>
              )}
            </div>

            <div className="bill-actions">
              {activeMonth.utilitiesTotal > 0 && (
                <button
                  type="button"
                  className={activeMonth.utilitiesSettled ? 'btn btn-secondary btn-compact' : 'btn btn-primary btn-compact'}
                  onClick={() =>
                    onUpdateMonth(
                      { ...activeMonth, utilitiesSettled: !activeMonth.utilitiesSettled },
                      !activeMonth.utilitiesSettled
                        ? `Счётчики за ${label} (${formatRub(utilShare)}) отмечены оплаченными`
                        : undefined
                    )
                  }
                >
                  {activeMonth.utilitiesSettled ? 'Оплачено ✓' : 'Оплачено'}
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-compact" onClick={openUtilEdit}>
                {activeMonth.utilitiesTotal > 0 ? 'Изменить' : 'Ввести сумму'}
              </button>
            </div>
          </>
        )}
      </section>

      {/* MTS Internet Card — crystal clear bill split */}
      <section className="card" aria-labelledby="mts-heading">
        <div className="card-header">
          <h2 id="mts-heading" className="section-title title-with-icon">
            <Wifi size={18} aria-hidden="true" />
            Интернет МТС
          </h2>
          <span className={`status-inline ${!activeMonth.internetActive ? 'muted' : activeMonth.internetSettled ? 'ok' : 'pending'}`}>
            {!activeMonth.internetActive
              ? activeMonth.monthIndex === 1
                ? 'С 29 дек'
                : 'Не активен'
              : activeMonth.internetSettled
              ? 'Оплачено'
              : 'В расчёте'}
          </span>
        </div>

        <div className="bill-main-row">
          <div className="row-main">
            <span className="row-title tabular">Счёт: {formatRub(mts.zhenyaTotalBill)}</span>
            <span className="row-sub tabular">
              Алиса: {formatRub(mts.alisaShare)} · Женя: {formatRub(mts.zhenyaShare)}
            </span>
          </div>
          <div className="row-amount-col">
            <span className="amount-val ok tabular">{formatRub(mts.alisaShare)}</span>
            <span className="row-sub">
              {memberName('alisa')} → {memberDative('zhenya')}
            </span>
          </div>
        </div>

        <details className="calc-details">
          <summary className="calc-summary">Как посчитано</summary>
          <dl className="calc-list">
            <div className="calc-row">
              <dt>Тариф Жени {mts.isPromo ? '(акция −50%)' : ''}</dt>
              <dd className="tabular">
                {formatRub(mts.isPromo ? household.tariff.mtsZhenyaPromo : household.tariff.mtsZhenyaFull)}
              </dd>
            </div>
            <div className="calc-row">
              <dt>Базовый интернет без связи</dt>
              <dd className="tabular">
                {formatRub(mts.isPromo ? household.tariff.mtsBasePromo : household.tariff.mtsBaseFull)}
              </dd>
            </div>
            <div className="calc-row">
              <dt>Вычет моб. связи Жени</dt>
              <dd className="tabular">−{formatRub(mts.mobileDiff)}</dd>
            </div>
            <div className="calc-row">
              <dt>Роутер</dt>
              <dd className="tabular">{formatRub(household.tariff.routerRent)}</dd>
            </div>
            {mts.includesSetup && (
              <div className="calc-row">
                <dt>Подключение и монтаж</dt>
                <dd className="tabular">{formatRub(household.tariff.setupFee)}</dd>
              </div>
            )}
            <div className="calc-row calc-row-total">
              <dt>Алиса платит (50% базы)</dt>
              <dd className="tabular">{formatRub(mts.alisaShare)}</dd>
            </div>
            <div className="calc-row">
              <dt>Женя платит (с моб. связью)</dt>
              <dd className="tabular">{formatRub(mts.zhenyaShare)}</dd>
            </div>
          </dl>
        </details>

        <div className="bill-actions">
          {activeMonth.internetActive ? (
            <>
              <button
                type="button"
                className={activeMonth.internetSettled ? 'btn btn-secondary btn-compact' : 'btn btn-primary btn-compact'}
                onClick={() =>
                  onUpdateMonth(
                    { ...activeMonth, internetSettled: !activeMonth.internetSettled },
                    !activeMonth.internetSettled
                      ? `Интернет МТС за ${label} (${formatRub(mts.alisaShare)}) отмечен оплаченным`
                      : undefined
                  )
                }
              >
                {activeMonth.internetSettled ? 'Оплачено ✓' : 'Оплачено'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-compact"
                onClick={() =>
                  onUpdateMonth({ ...activeMonth, internetActive: false, internetSettled: false })
                }
              >
                Убрать
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() =>
                onUpdateMonth(
                  { ...activeMonth, internetActive: true },
                  `Интернет МТС за ${label} учтён: доля Алисы <b>${formatRub(mts.alisaShare)}</b>`
                )
              }
            >
              Учесть в месяце
            </button>
          )}
        </div>
      </section>
    </>
  );
}
