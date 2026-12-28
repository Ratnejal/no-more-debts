import { useEffect, useState } from 'react';
import { AppDialog } from './AppDialog';
import type { HouseholdConfig, MemberId } from '../types';
import { formatRawAmount, formatRub, getPartner, roundMoney } from '../utils/finance';

export type DebtModalKind = 'debt' | 'deposit';

interface NewDebtModalProps {
  open: boolean;
  kind: DebtModalKind;
  suggestedAmount?: number;
  activeProfile: MemberId;
  household: HouseholdConfig;
  onClose: () => void;
  onSubmitDebt: (payload: {
    title: string;
    paidBy: MemberId;
    amount: number;
    totalCheckAmount: number;
    splitMode: 'half' | 'manual';
    note: string;
  }) => Promise<void>;
  onSubmitDeposit: (payload: { amount: number; note: string }) => Promise<void>;
}

export function NewDebtModal({
  open,
  kind,
  suggestedAmount,
  activeProfile,
  household,
  onClose,
  onSubmitDebt,
  onSubmitDeposit,
}: NewDebtModalProps) {
  const [title, setTitle] = useState('');
  const [sumStr, setSumStr] = useState('');
  const [splitMode, setSplitMode] = useState<'half' | 'manual'>('half');
  const [paidBy, setPaidBy] = useState<MemberId>(activeProfile);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(kind === 'deposit' ? 'Взнос по залогу' : '');
    setSumStr(suggestedAmount && suggestedAmount > 0 ? formatRawAmount(suggestedAmount) : '');
    setSplitMode('half');
    setPaidBy(activeProfile);
    setNote('');
  }, [open, kind, suggestedAmount, activeProfile]);

  const memberName = (id: MemberId) => household.profiles[id]?.name || id;
  const parsedSum = roundMoney(parseFloat(sumStr.replace(',', '.')) || 0);
  const finalDebt = kind === 'deposit' ? parsedSum : splitMode === 'half' ? roundMoney(parsedSum / 2) : parsedSum;
  const partner = getPartner(paidBy);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (finalDebt <= 0) return;
    setSaving(true);
    try {
      if (kind === 'deposit') {
        await onSubmitDeposit({ amount: finalDebt, note: note.trim() });
      } else {
        await onSubmitDebt({
          title: title.trim() || 'Совместная трата',
          paidBy,
          amount: finalDebt,
          totalCheckAmount: splitMode === 'half' ? parsedSum : 0,
          splitMode,
          note: note.trim(),
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={kind === 'deposit' ? 'Отметить взнос по залогу' : 'Добавить новый долг'}
    >
      <form className="form-stack" onSubmit={handleSubmit}>
        {kind === 'debt' && (
          <>
            <div className="segmented" role="radiogroup" aria-label="Способ расчёта">
              <label className="segmented-option">
                <input
                  type="radio"
                  name="debt-split"
                  className="visually-hidden"
                  checked={splitMode === 'half'}
                  onChange={() => setSplitMode('half')}
                />
                Пополам 50/50
              </label>
              <label className="segmented-option">
                <input
                  type="radio"
                  name="debt-split"
                  className="visually-hidden"
                  checked={splitMode === 'manual'}
                  onChange={() => setSplitMode('manual')}
                />
                Точная сумма долга
              </label>
            </div>

            <div className="field">
              <label htmlFor="debt-title">За что трата</label>
              <input
                id="debt-title"
                type="text"
                required
                placeholder="Например, бытовая химия, IKEA, такси"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="field-grid-2">
              <div className="field">
                <label htmlFor="debt-sum">
                  {splitMode === 'half' ? 'Общая сумма (₽)' : 'Сумма долга (₽)'}
                </label>
                <input
                  id="debt-sum"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="0"
                  value={sumStr}
                  onChange={(e) => setSumStr(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="debt-payer">Кто оплатил</label>
                <select
                  id="debt-payer"
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value as MemberId)}
                >
                  <option value="zhenya">{memberName('zhenya')}</option>
                  <option value="alisa">{memberName('alisa')}</option>
                </select>
              </div>
            </div>
          </>
        )}

        {kind === 'deposit' && (
          <div className="field">
            <label htmlFor="dep-sum">Сумма взноса по залогу (₽)</label>
            <input
              id="dep-sum"
              type="text"
              inputMode="decimal"
              required
              placeholder="5000"
              value={sumStr}
              onChange={(e) => setSumStr(e.target.value)}
              autoFocus
            />
            <span className="field-hint">
              Вычитается из разового долга по залогу (30 000 ₽) и обновляет прогноз закрытия.
            </span>
          </div>
        )}

        <div className="field">
          <label htmlFor="debt-note">Комментарий (необязательно)</label>
          <input
            id="debt-note"
            type="text"
            placeholder="Любая пометка для истории"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {finalDebt > 0 && (
          <p className="body-text tabular">
            {kind === 'deposit' ? (
              <>
                В счёт залога зачтётся <strong>{formatRub(finalDebt)}</strong>.
              </>
            ) : (
              <>
                Долг <strong>{memberName(partner)}</strong> перед{' '}
                <strong>{memberName(paidBy)}</strong>: <strong>{formatRub(finalDebt)}</strong>.
              </>
            )}
          </p>
        )}

        <button type="submit" className="btn btn-primary" disabled={saving || finalDebt <= 0}>
          {saving
            ? 'Сохраняем…'
            : kind === 'deposit'
            ? 'Засчитать взнос по залогу'
            : 'Сохранить и уведомить'}
        </button>
      </form>
    </AppDialog>
  );
}
