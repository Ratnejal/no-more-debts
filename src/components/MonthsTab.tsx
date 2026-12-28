import { useState } from 'react';
import { CheckCircle2, Clock, Plus, Wifi, Home, Droplets } from 'lucide-react';
import type { HouseholdConfig, MemberId, MonthRecord } from '../types';
import {
  calcMtsMonthBreakdown,
  formatMonthLabel,
  formatRub,
  getPartner,
  roundMoney,
} from '../utils/finance';

interface MonthsTabProps {
  household: HouseholdConfig;
  months: MonthRecord[];
  onUpdateMonth: (month: MonthRecord, notifyText?: string) => void;
  onAddNextMonth: () => void;
}

export function MonthsTab({
  household,
  months,
  onUpdateMonth,
  onAddNextMonth,
}: MonthsTabProps) {
  const sorted = [...months].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const [selectedKey, setSelectedKey] = useState<string>(sorted[0]?.monthKey || '2026-12');
  const activeMonth = sorted.find((m) => m.monthKey === selectedKey) || sorted[0];

  const [utilDraft, setUtilDraft] = useState<string>('');
  const [utilNoteDraft, setUtilNoteDraft] = useState<string>('');
  const [editingUtilKey, setEditingUtilKey] = useState<string | null>(null);

  if (!activeMonth) {
    return (
      <section className="card">
        <h2 className="section-title">Ежемесячные платежи</h2>
        <p className="muted-text">Месяцы ещё не добавлены.</p>
        <button type="button" className="btn btn-primary" onClick={onAddNextMonth}>
          Добавить первый месяц
        </button>
      </section>
    );
  }

  const mts = calcMtsMonthBreakdown(
    household.tariff,
    activeMonth.monthIndex,
    activeMonth.internetCustomTotal,
    activeMonth.internetCustomBase
  );

  const memberName = (id: MemberId) => household.profiles[id]?.name || id;
  const memberGenitive = (id: MemberId) => (id === 'zhenya' ? 'Жени' : 'Алисы');
  const rentShare = roundMoney(activeMonth.rentTotal / 2);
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

  return (
    <>
      {/* Month selector */}
      <section className="card" aria-labelledby="months-heading">
        <div className="card-header">
          <h2 id="months-heading" className="section-title">
            Расчётный месяц
          </h2>
          <button type="button" className="btn btn-ghost btn-compact" onClick={onAddNextMonth}>
            <Plus size={16} aria-hidden="true" />
            Новый месяц
          </button>
        </div>

        <div className="field">
          <label htmlFor="month-select">Выберите месяц (расчётный день — {household.apartment.billingDay}-е число)</label>
          <select
            id="month-select"
            value={activeMonth.monthKey}
            onChange={(e) => {
              setSelectedKey(e.target.value);
              setEditingUtilKey(null);
            }}
          >
            {sorted.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {formatMonthLabel(m.monthKey)} ({m.monthIndex}-й мес.)
              </option>
            ))}
          </select>
        </div>

        <ul className="row-list" style={{ marginTop: 10 }}>
          {sorted.map((m) => {
            const hasAnyActive = m.rentActive || m.internetActive || m.utilitiesTotal > 0;
            const mDone =
              hasAnyActive &&
              (!m.rentActive || m.rentSettled) &&
              (m.utilitiesTotal === 0 || m.utilitiesSettled) &&
              (!m.internetActive || m.internetSettled);
            return (
              <li key={m.monthKey} className="row-item">
                <div className="row-main">
                  <span className="row-title">
                    {formatMonthLabel(m.monthKey)}
                  </span>
                  <span className="row-sub">
                    {m.monthIndex === 1
                      ? '1-й мес. (акция МТС + монтаж)'
                      : m.monthIndex <= household.tariff.promoMonths
                      ? `${m.monthIndex}-й мес. (акция МТС −50%)`
                      : 'Стандартный месяц'}
                  </span>
                </div>
                <div className="row-right">
                  <span className={`status-inline ${!hasAnyActive ? 'muted' : mDone ? 'ok' : 'pending'}`}>
                    {!hasAnyActive ? (
                      'Запланирован'
                    ) : mDone ? (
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
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    onClick={() => setSelectedKey(m.monthKey)}
                    aria-pressed={m.monthKey === activeMonth.monthKey}
                  >
                    Открыть
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Rent Card */}
      <section className="card" aria-labelledby="rent-heading">
        <div className="card-header">
          <h2 id="rent-heading" className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Home size={18} aria-hidden="true" />
            Аренда · {label}
          </h2>
          <span className={`status-inline ${!activeMonth.rentActive ? 'muted' : activeMonth.rentSettled ? 'ok' : 'pending'}`}>
            {!activeMonth.rentActive ? (
              'Ещё не наступила'
            ) : activeMonth.rentSettled ? (
              <>
                <CheckCircle2 size={15} aria-hidden="true" />
                Оплачено
              </>
            ) : (
              <>
                <Clock size={15} aria-hidden="true" />
                Не оплачено
              </>
            )}
          </span>
        </div>

        <ul className="row-list">
          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Полная аренда хозяйке ({household.apartment.landlordName})</span>
              <span className="row-sub">
                Переводит {memberName(activeMonth.rentPaidBy)}, доля {memberGenitive(getPartner(activeMonth.rentPaidBy))} — 50%
              </span>
            </div>
            <span className="amount-val tabular">{formatRub(activeMonth.rentTotal)}</span>
          </li>
          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Доля {memberGenitive(getPartner(activeMonth.rentPaidBy))}</span>
              <span className="row-sub">Ровно половина от аренды</span>
            </div>
            <span className="amount-val tabular">{formatRub(rentShare)}</span>
          </li>
        </ul>

        <div className="field-grid-2" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              onUpdateMonth({
                ...activeMonth,
                rentActive: !activeMonth.rentActive,
                rentSettled: activeMonth.rentActive ? false : activeMonth.rentSettled,
              })
            }
          >
            {activeMonth.rentActive ? 'Скрыть из долга' : 'Выставить к оплате'}
          </button>
          <button
            type="button"
            className={activeMonth.rentSettled ? 'btn btn-secondary' : 'btn btn-primary'}
            disabled={!activeMonth.rentActive}
            onClick={() =>
              onUpdateMonth(
                { ...activeMonth, rentSettled: !activeMonth.rentSettled },
                !activeMonth.rentSettled
                  ? `Аренда за ${label} (${formatRub(rentShare)}) отмечена оплаченной`
                  : undefined
              )
            }
          >
            {activeMonth.rentSettled ? 'Снять отметку' : 'Отметить оплаченной'}
          </button>
        </div>
      </section>

      {/* Utilities Card */}
      <section className="card" aria-labelledby="util-heading">
        <div className="card-header">
          <h2 id="util-heading" className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Droplets size={18} aria-hidden="true" />
            Счётчики и ЖКУ
          </h2>
          <span className={`status-inline ${activeMonth.utilitiesTotal === 0 ? 'muted' : activeMonth.utilitiesSettled ? 'ok' : 'pending'}`}>
            {activeMonth.utilitiesTotal === 0
              ? 'Сумма не внесена'
              : activeMonth.utilitiesSettled
              ? 'Оплачено'
              : 'К оплате'}
          </span>
        </div>

        {editingUtilKey === activeMonth.monthKey ? (
          <form className="form-stack" onSubmit={saveUtilities}>
            <div className="field">
              <label htmlFor="util-sum">Общая сумма по счётчикам / ЖКУ (₽)</label>
              <input
                id="util-sum"
                type="text"
                inputMode="decimal"
                placeholder="Например, 4250"
                value={utilDraft}
                onChange={(e) => setUtilDraft(e.target.value)}
                autoFocus
              />
            </div>
            <div className="field">
              <label htmlFor="util-note">Комментарий (вода, свет и т.д.)</label>
              <input
                id="util-note"
                type="text"
                placeholder="Вода + электричество"
                value={utilNoteDraft}
                onChange={(e) => setUtilNoteDraft(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="util-payer">Кто оплатил квитанцию</label>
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
            <ul className="row-list">
              <li className="row-item">
                <div className="row-main">
                  <span className="row-title">Общий счёт за месяц</span>
                  <span className="row-sub">
                    {activeMonth.utilitiesNote || `Делится 50/50 · платит ${memberName(activeMonth.utilitiesPaidBy)}`}
                  </span>
                </div>
                <span className="amount-val tabular">{formatRub(activeMonth.utilitiesTotal)}</span>
              </li>
              {activeMonth.utilitiesTotal > 0 && (
                <li className="row-item">
                  <div className="row-main">
                    <span className="row-title">Доля {memberGenitive(getPartner(activeMonth.utilitiesPaidBy))} (50%)</span>
                  </div>
                  <span className="amount-val tabular">{formatRub(utilShare)}</span>
                </li>
              )}
            </ul>
            <div className="field-grid-2" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-secondary" onClick={openUtilEdit}>
                {activeMonth.utilitiesTotal > 0 ? 'Изменить сумму' : 'Ввести счётчики'}
              </button>
              <button
                type="button"
                className={activeMonth.utilitiesSettled ? 'btn btn-secondary' : 'btn btn-primary'}
                disabled={activeMonth.utilitiesTotal <= 0}
                onClick={() =>
                  onUpdateMonth(
                    { ...activeMonth, utilitiesSettled: !activeMonth.utilitiesSettled },
                    !activeMonth.utilitiesSettled
                      ? `Счётчики за ${label} (${formatRub(utilShare)}) отмечены оплаченными`
                      : undefined
                  )
                }
              >
                {activeMonth.utilitiesSettled ? 'Снять отметку' : 'Отметить оплаченными'}
              </button>
            </div>
          </>
        )}
      </section>

      {/* MTS Internet 1 Gbps Scheme Card */}
      <section className="card" aria-labelledby="mts-heading">
        <div className="card-header">
          <h2 id="mts-heading" className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Wifi size={18} aria-hidden="true" />
            Интернет МТС 1 Гбит/с
          </h2>
          <span className={`status-inline ${!activeMonth.internetActive ? 'muted' : activeMonth.internetSettled ? 'ok' : 'pending'}`}>
            {!activeMonth.internetActive
              ? activeMonth.monthIndex === 1
                ? `Списание ${household.tariff.setupFeeDate}`
                : 'Не выставлен'
              : activeMonth.internetSettled
              ? 'Оплачено'
              : 'В расчёте'}
          </span>
        </div>

        <p className="muted-text" style={{ marginBottom: 10 }}>
          {mts.monthTypeLabel}. Мобильная связь Жени ({formatRub(mts.mobileDiff)}) не делится и остаётся целиком на Жене.
        </p>

        <ul className="row-list">
          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Общий счёт Жени (РИИЛ Плюс 1000 + роутер{mts.includesSetup ? ' + монтаж' : ''})</span>
              <span className="row-sub">
                Тариф {formatRub(mts.isPromo ? household.tariff.mtsZhenyaPromo : household.tariff.mtsZhenyaFull)} + роутер {formatRub(household.tariff.routerRent)}
                {mts.includesSetup ? ` + монтаж ${formatRub(household.tariff.setupFee)}` : ''}
              </span>
            </div>
            <span className="amount-val tabular">{formatRub(mts.zhenyaTotalBill)}</span>
          </li>

          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Общая база без мобильной связи</span>
              <span className="row-sub">
                МТС Дома Хорошо ({formatRub(mts.isPromo ? household.tariff.mtsBasePromo : household.tariff.mtsBaseFull)}) + роутер {formatRub(household.tariff.routerRent)}
                {mts.includesSetup ? ` + монтаж ${formatRub(household.tariff.setupFee)}` : ''}
              </span>
            </div>
            <span className="amount-val tabular">{formatRub(mts.sharedBase)}</span>
          </li>

          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Доля {memberGenitive('alisa')} (50% чистой базы)</span>
              <span className="row-sub">Учитывается во взаимозачёте в пользу Жени</span>
            </div>
            <span className="amount-val tabular">{formatRub(mts.alisaShare)}</span>
          </li>

          <li className="row-item">
            <div className="row-main">
              <span className="row-title">Доля {memberGenitive('zhenya')} (50% базы + мобильная связь)</span>
              <span className="row-sub">Включает разницу {formatRub(mts.mobileDiff)} за мобильный тариф</span>
            </div>
            <span className="amount-val tabular">{formatRub(mts.zhenyaShare)}</span>
          </li>
        </ul>

        <div className="field-grid-2" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              onUpdateMonth(
                {
                  ...activeMonth,
                  internetActive: !activeMonth.internetActive,
                  internetSettled: activeMonth.internetActive ? false : activeMonth.internetSettled,
                },
                !activeMonth.internetActive
                  ? `Интернет МТС за ${label} учтён во взаимозачёте: доля Алисы <b>${formatRub(mts.alisaShare)}</b>`
                  : undefined
              )
            }
          >
            {activeMonth.internetActive ? 'Убрать из взаимозачёта' : 'Списалось → учесть'}
          </button>
          <button
            type="button"
            className={activeMonth.internetSettled ? 'btn btn-secondary' : 'btn btn-primary'}
            disabled={!activeMonth.internetActive}
            onClick={() =>
              onUpdateMonth(
                { ...activeMonth, internetSettled: !activeMonth.internetSettled },
                !activeMonth.internetSettled
                  ? `Интернет МТС за ${label} (${formatRub(mts.alisaShare)}) отмечен оплаченным`
                  : undefined
              )
            }
          >
            {activeMonth.internetSettled ? 'Снять отметку' : 'Отметить оплаченным'}
          </button>
        </div>
      </section>
    </>
  );
}
