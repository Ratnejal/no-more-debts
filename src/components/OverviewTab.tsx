import { Check, CheckCircle2, Clock, Plus, Trash2, ArrowUpRight } from 'lucide-react';
import type { AvatarsMap, HouseholdConfig, LedgerEntry, MemberId, OpenObligation } from '../types';
import { formatRub, formatShortDate, memberDative, type BalanceSummary } from '../utils/finance';
import { Avatar } from './Avatar';

interface OverviewTabProps {
  activeProfile: MemberId;
  household: HouseholdConfig;
  avatars: AvatarsMap;
  summary: BalanceSummary;
  entries: LedgerEntry[];
  useNetting: boolean;
  onOpenTransfer: (preset?: {
    amount: number;
    toUser: MemberId;
    purpose: 'settlement' | 'deposit';
    label: string;
  }) => void;
  onOpenNewDebt: () => void;
  onOpenDepositPay: (suggestedAmount?: number) => void;
  onSetDepositTargetMonths: (months: number) => void;
  onMarkObligationSettled: (ob: OpenObligation) => void;
  onDeleteEntry: (entry: LedgerEntry) => void;
}

export function OverviewTab({
  activeProfile,
  household,
  avatars,
  summary,
  entries,
  useNetting,
  onOpenTransfer,
  onOpenNewDebt,
  onOpenDepositPay,
  onSetDepositTargetMonths,
  onMarkObligationSettled,
  onDeleteEntry,
}: OverviewTabProps) {
  const { deposit, openObligations, zhenyaOwesCurrentGross, alisaOwesCurrentGross, currentNetZhenyaOwes } = summary;
  const profiles = household.profiles;
  const memberName = (id: MemberId) => profiles[id]?.name || (id === 'zhenya' ? 'Женя' : 'Алиса');
  const hasMutualOffset = zhenyaOwesCurrentGross > 0 && alisaOwesCurrentGross > 0;
  const netAbs = Math.abs(currentNetZhenyaOwes);
  const netToUser: MemberId = currentNetZhenyaOwes >= 0 ? 'alisa' : 'zhenya';

  return (
    <>
      {/* 1. Open Current Obligations (immediately explains the header numbers) */}
      <section className="card" aria-labelledby="open-heading">
        <div className="card-header">
          <h2 id="open-heading" className="section-title">
            Текущие долги
          </h2>
          <button type="button" className="btn btn-ghost btn-compact" onClick={onOpenNewDebt}>
            <Plus size={16} aria-hidden="true" />
            Долг
          </button>
        </div>

        {openObligations.length === 0 ? (
          <p className="status-inline ok">
            <CheckCircle2 size={17} aria-hidden="true" />
            Текущих долгов нет
          </p>
        ) : (
          <>
            <ul className="row-list">
              {openObligations.map((ob) => {
                const isViewerDebtor = ob.fromUser === activeProfile;
                return (
                  <li key={ob.id} className="row-item">
                    <Avatar
                      member={ob.fromUser}
                      name={memberName(ob.fromUser)}
                      src={avatars[ob.fromUser]}
                      size="sm"
                    />
                    <div className="row-main">
                      <span className="row-title">{ob.title}</span>
                      <span className="row-sub">
                        {memberName(ob.fromUser)} → {memberDative(ob.toUser)}
                      </span>
                    </div>
                    <div className="row-right">
                      <span className={`amount-val tabular ${isViewerDebtor ? '' : 'ok'}`}>
                        {formatRub(ob.amount)}
                      </span>
                      <button
                        type="button"
                        className="icon-btn icon-btn-check"
                        aria-label={`Закрыть: ${ob.title}`}
                        title="Отметить оплаченным"
                        onClick={() => onMarkObligationSettled(ob)}
                      >
                        <Check size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {useNetting && hasMutualOffset && netAbs > 0 && (
              <div className="offset-bar">
                <div className="offset-bar-text">
                  <span className="muted-text">Взаиморасчёт</span>
                  <strong className="body-text tabular">
                    {formatRub(Math.max(zhenyaOwesCurrentGross, alisaOwesCurrentGross))} −{' '}
                    {formatRub(Math.min(zhenyaOwesCurrentGross, alisaOwesCurrentGross))} ={' '}
                    {formatRub(netAbs)}
                  </strong>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() =>
                    onOpenTransfer({
                      amount: netAbs,
                      toUser: netToUser,
                      purpose: 'settlement',
                      label: 'Взаиморасчёт',
                    })
                  }
                >
                  Свести
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. Deposit Installment (kept separate from current monthly settlement) */}
      <section className="card" aria-labelledby="deposit-heading">
        <div className="card-header">
          <h2 id="deposit-heading" className="section-title">
            Залог
          </h2>
          <p className="section-meta tabular">
            {formatRub(deposit.paidTotal)} / {formatRub(deposit.totalTarget)}
          </p>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={deposit.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Прогресс погашения залога"
        >
          <div className="progress-fill" style={{ width: `${deposit.progressPct}%` }} />
        </div>

        {deposit.remaining > 0 ? (
          <>
            <div className="deposit-summary-line">
              <span className="muted-text">
                Осталось {memberName(household.deposit.owedBy)} → {memberDative(household.deposit.owedTo)}
              </span>
              <strong className="amount-val tabular">{formatRub(deposit.remaining)}</strong>
            </div>

            <p className="muted-text" style={{ marginBottom: 10 }}>
              {deposit.monthsAtCurrentPace !== null ? (
                <>
                  Темп <strong className="tabular">{formatRub(deposit.avgMonthlyPayment)}/мес</strong> · закроется за{' '}
                  <strong className="tabular">{deposit.monthsAtCurrentPace} мес.</strong>
                </>
              ) : (
                <>
                  Комфортно за <strong className="tabular">{deposit.estimatedMonthsAtTarget} мес.</strong> —{' '}
                  <strong className="tabular">{formatRub(deposit.recommendedMonthly)}/мес</strong>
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

            <div className="field-grid-2" style={{ marginTop: 12 }}>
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
                <ArrowUpRight size={17} aria-hidden="true" />
                Перевести
              </button>
            </div>
          </>
        ) : (
          <p className="status-inline ok">
            <CheckCircle2 size={17} aria-hidden="true" />
            Залог полностью закрыт
          </p>
        )}
      </section>

      {/* 3. History (collapsed on demand so Overview stays short and scannable) */}
      <section className="card card-compact-details" aria-labelledby="history-heading">
        <details className="disclosure">
          <summary className="disclosure-summary">
            <span id="history-heading" className="section-title">
              История операций
            </span>
            <span className="section-meta tabular">{entries.length}</span>
          </summary>

          <div className="disclosure-body">
            {entries.length === 0 ? (
              <p className="muted-text">Пока пусто. Здесь появятся переводы, взносы и чеки.</p>
            ) : (
              <ul className="row-list">
                {entries.slice(0, 20).map((entry) => {
                  const isDone =
                    entry.settled || entry.type === 'deposit_payment' || entry.type === 'payment';
                  return (
                    <li key={entry.id} className="row-item">
                      <div className="row-main">
                        <span className="row-title">{entry.title}</span>
                        <span className="row-sub">
                          <span className="date-muted">{formatShortDate(entry.createdAt)}</span> ·{' '}
                          {memberName(entry.fromUser)} → {memberDative(entry.toUser)}
                        </span>
                      </div>
                      <div className="row-right">
                        <div className="row-amount-col">
                          <span className="amount-val tabular">{formatRub(entry.amount)}</span>
                          <span className={`status-inline ${isDone ? 'ok' : 'pending'}`}>
                            {isDone ? (
                              <CheckCircle2 size={13} aria-hidden="true" />
                            ) : (
                              <Clock size={13} aria-hidden="true" />
                            )}
                            {entry.type === 'deposit_payment'
                              ? 'Залог'
                              : entry.type === 'payment'
                              ? 'Перевод'
                              : isDone
                              ? 'Оплачено'
                              : 'Долг'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Удалить запись: ${entry.title}`}
                          onClick={() => onDeleteEntry(entry)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </details>
      </section>
    </>
  );
}
