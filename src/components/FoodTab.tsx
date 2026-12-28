import { useState } from 'react';
import { QrCode, ShoppingBag, Check, CheckCircle2, Clock } from 'lucide-react';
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
  const [note, setNote] = useState('');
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
        note: note.trim(),
      });
      setTitle('');
      setSumStr('');
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* QR Receipt Scanner Hero Action Card */}
      <section className="card" aria-labelledby="food-scan-heading">
        <div className="card-header">
          <h2 id="food-scan-heading" className="section-title">
            Еда · Тест
          </h2>
          <p className="section-meta">Отключается в настройках</p>
        </div>
        <p className="muted-text" style={{ marginBottom: 14 }}>
          Сканируйте QR российского чека ФНС, загрузите JSON из «Проверки чеков» или вставьте текст чека из банка. Снимите галочки с личных вкусняшек — приложение запишет ровно 50% общих позиций.
        </p>
        <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onOpenScanner}>
          <QrCode size={20} aria-hidden="true" />
          Сканировать QR-код чека
        </button>
      </section>

      {/* Fast Manual Grocery Entry */}
      <section className="card" aria-labelledby="food-manual-heading">
        <div className="card-header">
          <h2 id="food-manual-heading" className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={18} aria-hidden="true" />
            Быстрая запись продуктов
          </h2>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="segmented" role="radiogroup" aria-label="Режим расчёта продуктов">
            <label className="segmented-option">
              <input
                type="radio"
                name="food-split"
                className="visually-hidden"
                checked={splitMode === 'half'}
                onChange={() => setSplitMode('half')}
              />
              Делим чек 50/50
            </label>
            <label className="segmented-option">
              <input
                type="radio"
                name="food-split"
                className="visually-hidden"
                checked={splitMode === 'manual'}
                onChange={() => setSplitMode('manual')}
              />
              Точная сумма долга
            </label>
          </div>

          <div className="field">
            <label htmlFor="food-title">Магазин или заметка</label>
            <input
              id="food-title"
              type="text"
              placeholder="ВкусВилл, Пятёрочка, доставка…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="food-sum">
                {splitMode === 'half' ? 'Общая сумма чека (₽)' : 'Долг партнёра (₽)'}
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

          <div className="field">
            <label htmlFor="food-note">Комментарий (необязательно)</label>
            <input
              id="food-note"
              type="text"
              placeholder="Например, без моих чипсов"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {debtAmount > 0 && (
            <p className="body-text tabular">
              На <strong>{memberName(partner)}</strong> запишется{' '}
              <strong>{formatRub(debtAmount)}</strong>
              {splitMode === 'half' ? ` (50% от ${formatRub(parsedSum)})` : ''}.
            </p>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting || debtAmount <= 0}>
            {submitting ? 'Сохраняем…' : 'Записать продуктовую трату'}
          </button>
        </form>
      </section>

      {/* Food & Receipts List */}
      <section className="card" aria-labelledby="food-list-heading">
        <div className="card-header">
          <h2 id="food-list-heading" className="section-title">
            Продукты и чеки
          </h2>
          <p className="section-meta tabular">{foodEntries.length}</p>
        </div>

        {foodEntries.length === 0 ? (
          <p className="muted-text">Продуктовых записей пока нет.</p>
        ) : (
          <ul className="row-list">
            {foodEntries.map((entry) => (
              <li key={entry.id} className="row-item" style={{ alignItems: 'flex-start' }}>
                <div className="row-main">
                  <span className="row-title">{entry.title}</span>
                  <span className="row-sub">
                    {formatShortDate(entry.createdAt)} · {memberName(entry.fromUser)} →{' '}
                    {memberName(entry.toUser)}
                    {entry.receiptSummary ? ` · ${entry.receiptSummary}` : ''}
                  </span>
                  {entry.receiptItems.length > 0 && (
                    <span className="row-sub">
                      Общие позиции:{' '}
                      {entry.receiptItems
                        .filter((i) => i.shared)
                        .slice(0, 4)
                        .map((i) => i.name)
                        .join(', ')}
                      {entry.receiptItems.filter((i) => i.shared).length > 4 ? '…' : ''}
                    </span>
                  )}
                  <span className={`status-inline ${entry.settled ? 'ok' : 'pending'}`}>
                    {entry.settled ? (
                      <>
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Закрыто
                      </>
                    ) : (
                      <>
                        <Clock size={14} aria-hidden="true" />
                        К оплате
                      </>
                    )}
                  </span>
                </div>
                <div className="row-right">
                  <span className="amount-val tabular">{formatRub(entry.amount)}</span>
                  {!entry.settled && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      onClick={() => onToggleSettled(entry)}
                    >
                      <Check size={15} aria-hidden="true" />
                      Закрыть
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
