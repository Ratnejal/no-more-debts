import { Check, CheckCircle2, Clock, Plus, Trash2, ArrowUpRight } from 'lucide-react';
import type { HouseholdConfig, LedgerEntry, MemberId, OpenObligation } from '../types';
import {
  formatRub,
  formatShortDate,
  type BalanceSummary,
} from '../utils/finance';

interface OverviewTabProps {
  activeProfile: MemberId;
  household: HouseholdConfig;
  summary: BalanceSummary;
  entries: LedgerEntry[];
  onOpenTransfer: (preset?: { amount: number; toUser: MemberId; purpose: 'settlement' | 'deposit'; label: string }) => void;
  onOpenNewDebt: () => void;
  onOpenDepositPay: (suggestedAmount?: number) => void;
  onSetDepositTargetMonths: (months: number) => void;
  onMarkObligationSettled: (ob: OpenObligation) => void;
  onDeleteEntry: (entry: LedgerEntry) => void;
}

export function OverviewTab({
  activeProfile,
  household,
  summary,
  entries,
  onOpenTransfer,
  onOpenNewDebt,
  onOpenDepositPay,
  onSetDepositTargetMonths,
  onMarkObligationSettled,
  onDeleteEntry,
}: OverviewTabProps) {
  const { deposit, openObligations } = summary;
  const profiles = household.profiles;

  const memberName = (id: MemberId) => profiles[id]?.name || (id === 'zhenya' ? 'Женя' : 'Алиса');

  return (
    <>
      {/* 1. Smart Deposit Installment Card */}
      <section className="card" aria-labelledby="deposit-heading">
        <div className="card-header">
          <h2 id="deposit-heading" className="section-title">
            Умная рассрочка на залог
          </h2>
          <p className="section-meta tabular">{deposit.progressPct}% погашено</p>
        </div>

        <div className="progress-track" role="progressbar" aria-valuenow={deposit.progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс погашения залога">
          <div className="progress-fill" style={{ width: `${deposit.progressPct}%` }} />
        </div>

        <div className="deposit-stats">
          <div className="stat-cell">
            <span className="stat-label">Осталось</span>
            <span className="stat-value tabular">{formatRub(deposit.remaining)}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Внесено</span>
            <span className="stat-value tabular">{formatRub(deposit.paidTotal)}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Всего залог</span>
            <span className="stat-value tabular">{formatRub(deposit.totalTarget)}</span>
          </div>
        </div>

        {deposit.remaining > 0 ? (
          <>
            <div className="forecast-box">
              <p className="body-text">
                {deposit.monthsAtCurrentPace !== null ? (
                  <>
                    Средний темп: <strong className="tabular">{formatRub(deposit.avgMonthlyPayment)}/мес</strong>. При таком темпе залог закроется примерно за{' '}
                    <strong className="tabular">{deposit.monthsAtCurrentPace} мес.</strong>
                  </>
                ) : (
                  <>
                    Взносов ещё не было. Комфортный ориентир на{' '}
                    <strong className="tabular">{deposit.estimatedMonthsAtTarget} мес.</strong>:{' '}
                    <strong className="tabular">{formatRub(deposit.recommendedMonthly)}/мес</strong>.
                  </>
                )}
              </p>

              <div className="plan-radios" role="radiogroup" aria-label="Срок закрытия залога">
                {deposit.suggestedPlans.map((plan) => (
                  <label key={plan.months} className="plan-radio-label">
                    <input
                      type="radio"
                      name="deposit-plan"
                      className="visually-hidden"
                      checked={household.deposit.targetMonths === plan.months}
                      onChange={() => onSetDepositTargetMonths(plan.months)}
                    />
                    <strong className="tabular">{formatRub(plan.perMonth)}</strong>
                    <span className="muted-text tabular">{plan.months} мес.</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="field-grid-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onOpenDepositPay(deposit.recommendedMonthly)}
              >
                Внести взнос
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  onOpenTransfer({
                    amount: deposit.recommendedMonthly || deposit.remaining,
                    toUser: household.deposit.owedTo,
                    purpose: 'deposit',
                    label: 'Взнос по залогу',
                  })
                }
              >
                <ArrowUpRight size={18} aria-hidden="true" />
                Перевести
              </button>
            </div>
          </>
        ) : (
          <p className="status-inline ok">
            <CheckCircle2 size={18} aria-hidden="true" />
            Залог полностью закрыт
          </p>
        )}
      </section>

      {/* 2. Open Obligations List */}
      <section className="card" aria-labelledby="open-heading">
        <div className="card-header">
          <h2 id="open-heading" className="section-title">
            Незакрытые долги
          </h2>
          <button type="button" className="btn btn-ghost btn-compact" onClick={onOpenNewDebt}>
            <Plus size={16} aria-hidden="true" />
            Добавить
          </button>
        </div>

        {openObligations.length === 0 ? (
          <p className="muted-text">
            Текущих незакрытых долгов нет. Всё расчёты по месяцам и покупкам сведены к нулю.
          </p>
        ) : (
          <ul className="row-list">
            {openObligations.map((ob) => {
              const isViewerDebtor = ob.fromUser === activeProfile;
              return (
                <li key={ob.id} className="row-item">
                  <div className="row-main">
                    <span className="row-title">{ob.title}</span>
                    <span className="row-sub">
                      {memberName(ob.fromUser)} → {memberName(ob.toUser)} · {ob.subtitle}
                    </span>
                  </div>
                  <div className="row-right">
                    <span className={`amount-val tabular ${isViewerDebtor ? '' : 'ok'}`}>
                      {formatRub(ob.amount)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      aria-label={`Закрыть: ${ob.title}`}
                      onClick={() => onMarkObligationSettled(ob)}
                    >
                      <Check size={16} aria-hidden="true" />
                      Закрыть
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Recent History */}
      <section className="card" aria-labelledby="history-heading">
        <div className="card-header">
          <h2 id="history-heading" className="section-title">
            История операций
          </h2>
          <p className="section-meta tabular">{entries.length} записей</p>
        </div>

        {entries.length === 0 ? (
          <p className="muted-text">
            Здесь появятся внесённые взносы по залогу, переводы, чеки и разовые траты.
          </p>
        ) : (
          <ul className="row-list">
            {entries.slice(0, 15).map((entry) => {
              const isDeposit = entry.type === 'deposit_payment';
              const isTransfer = entry.type === 'payment';
              return (
                <li key={entry.id} className="row-item">
                  <div className="row-main">
                    <span className="row-title">{entry.title}</span>
                    <span className="row-sub">
                      {formatShortDate(entry.createdAt)} · {memberName(entry.fromUser)} →{' '}
                      {memberName(entry.toUser)}
                      {entry.receiptSummary ? ` · ${entry.receiptSummary}` : ''}
                    </span>
                    <span className={`status-inline ${entry.settled || isDeposit || isTransfer ? 'ok' : 'pending'}`}>
                      {entry.settled || isDeposit || isTransfer ? (
                        <>
                          <CheckCircle2 size={14} aria-hidden="true" />
                          {isDeposit ? 'Засчитано в залог' : isTransfer ? 'Перевод' : 'Оплачено'}
                        </>
                      ) : (
                        <>
                          <Clock size={14} aria-hidden="true" />
                          Ожидает оплаты
                        </>
                      )}
                    </span>
                  </div>
                  <div className="row-right">
                    <span className="amount-val tabular">{formatRub(entry.amount)}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Удалить запись: ${entry.title}`}
                      onClick={() => onDeleteEntry(entry)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
