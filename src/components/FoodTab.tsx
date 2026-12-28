import { useState } from 'react';
import { QrCode, Check, CheckCircle2, Clock } from 'lucide-react';
import type { HouseholdConfig, LedgerEntry, MemberId } from '../types';
import { formatRub, formatShortDate, getPartner, roundMoney } from '../utils/finance';

interface FoodTabProps {
  activeProfile: MemberId;
  household: HouseholdConfig;
  foodEntries: LedgerEntry[];
  onOpenScanner: () => void;
  onAddFoodExpense: (payload: {
    title: string;
    paidBy: MemberId;
    amount: number;
    totalCheckAmount: number;
    splitMode: 'half' | 'manual';
    note: string;
  }) => Promise<void>;
  onToggleSettled: (entry: LedgerEntry) => void;
}

export function FoodTab({
  activeProfile,
  household,
  foodEntries,
  onOpenScanner,
  onAddFoodExpense,
  onToggleSettled,
}: FoodTabProps) {
  const [title, setTitle] = useState('');
  const [sumStr, setSumStr] = useState('');
  const [splitMode, setSplitMode] = useState<'half' | 'manual'>('half');
  const [paidBy, setPaidBy] = useState<MemberId>(activeProfile);
  const [submitting, setSubmitting] = useState(false);

  const memberName = (id: MemberId) => household.profiles[id]?.name || id;
  const parsedSum = roundMoney(parseFloat(sumStr.replace(',', '.')) || 0);
  const debtAmount = splitMode === 'half' ? roundMoney(parsedSum / 2) : parsedSum;
  const partner = getPartner(paidBy);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (debtAmount <= 0) return;
    setSubmitting(true);
    try {
      await onAddFoodExpense({
        title: title.trim() || 'Продукты',
        paidBy,
        amount: debtAmount,
        totalCheckAmount: splitMode === 'half' ? parsedSum : 0,
        splitMode,
        note: '',
      });
      setTitle('');
      setSumStr('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="card" aria-labelledby="food-scan-heading">
        <div className="card-header">
          <h2 id="food-scan-heading" className="section-title">
            Сканер чека ФНС
          </h2>
          <span className="section-meta">Тест</span>
        </div>
        <p className="muted-text" style={{ marginBottom: 12 }}>
          Наведи на QR чека — снимешь галочки с личного, остальное поделится 50/50.
        </p>
        <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onOpenScanner}>
          <QrCode size={19} aria-hidden="true" />
          Сканировать QR чека
        </button>
      </section>

      <section className="card" aria-labelledby="food-manual-heading">
        <div className="card-header">
          <h2 id="food-manual-heading" className="section-title">
            Записать вручную
          </h2>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="segmented" role="radiogroup" aria-label="Режим расчёта">
            <label className="segmented-option">
              <input
                type="radio"
                name="food-split"
                className="visually-hidden"
                checked={splitMode === 'half'}
                onChange={() => setSplitMode('half')}
              />
              Пополам 50/50
            </label>
            <label className="segmented-option">
              <input
                type="radio"
                name="food-split"
                className="visually-hidden"
                checked={splitMode === 'manual'}
                onChange={() => setSplitMode('manual')}
              />
              Точный долг
            </label>
          </div>

          <div className="field">
            <label htmlFor="food-title">Магазин</label>
            <input
              id="food-title"
              type="text"
              placeholder="ВкусВилл, Пятёрочка…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="food-sum">
                {splitMode === 'half' ? 'Чек (₽)' : 'Долг (₽)'}
              </label>
              <input
                id="food-sum"
                type="text"
                inputMode="decimal"
                required
                placeholder="0"
                value={sumStr}
                onChange={(e) => setSumStr(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="food-payer">Кто оплатил</label>
              <select
                id="food-payer"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value as MemberId)}
              >
                <option value="zhenya">{memberName('zhenya')}</option>
                <option value="alisa">{memberName('alisa')}</option>
              </select>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting || debtAmount <= 0}>
            {submitting
              ? 'Сохраняем…'
              : debtAmount > 0
              ? `Записать ${formatRub(debtAmount)} на ${memberName(partner)}`
              : 'Записать'}
          </button>
        </form>
      </section>

      {foodEntries.length > 0 && (
        <section className="card" aria-labelledby="food-list-heading">
          <div className="card-header">
            <h2 id="food-list-heading" className="section-title">
              Чеки
            </h2>
            <span className="section-meta tabular">{foodEntries.length}</span>
          </div>

          <ul className="row-list">
            {foodEntries.map((entry) => (
              <li key={entry.id} className="row-item">
                <div className="row-main">
                  <span className="row-title">{entry.title}</span>
                  <span className="row-sub">
                    {formatShortDate(entry.createdAt)} · {memberName(entry.fromUser)} →{' '}
                    {memberName(entry.toUser)}
                  </span>
                </div>
                <div className="row-right">
                  <div className="row-amount-col">
                    <span className="amount-val tabular">{formatRub(entry.amount)}</span>
                    <span className={`status-inline ${entry.settled ? 'ok' : 'pending'}`}>
                      {entry.settled ? (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      ) : (
                        <Clock size={13} aria-hidden="true" />
                      )}
                      {entry.settled ? 'Закрыто' : 'Долг'}
                    </span>
                  </div>
                  {!entry.settled && (
                    <button
                      type="button"
                      className="icon-btn icon-btn-check"
                      aria-label={`Закрыть: ${entry.title}`}
                      onClick={() => onToggleSettled(entry)}
                    >
                      <Check size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
