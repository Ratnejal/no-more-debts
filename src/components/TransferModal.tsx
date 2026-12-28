import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { AppDialog } from './AppDialog';
import type { HouseholdConfig, MemberId } from '../types';
import {
  copyTextSync,
  findBankOption,
  formatPhoneDisplay,
  normalizePhoneForCopy,
  openExternalUrl,
  RUSSIAN_BANKS,
} from '../utils/banks';
import { formatRawAmount, formatRub, getPartner, roundMoney } from '../utils/finance';
import { hapticImpact, hapticSuccess } from '../services/telegram';

export interface TransferPreset {
  amount: number;
  toUser: MemberId;
  purpose: 'settlement' | 'deposit';
  label: string;
}

interface TransferModalProps {
  open: boolean;
  onClose: () => void;
  activeProfile: MemberId;
  household: HouseholdConfig;
  preset: TransferPreset | null;
  onConfirmTransfer: (payload: {
    fromUser: MemberId;
    toUser: MemberId;
    amount: number;
    purpose: 'settlement' | 'deposit';
    label: string;
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

export function TransferModal({
  open,
  onClose,
  activeProfile,
  household,
  preset,
  onConfirmTransfer,
  onToast,
}: TransferModalProps) {
  const [toUser, setToUser] = useState<MemberId>(preset?.toUser || getPartner(activeProfile));
  const [purpose, setPurpose] = useState<'settlement' | 'deposit'>(preset?.purpose || 'settlement');
  const [amountStr, setAmountStr] = useState('');
  const [senderBankId, setSenderBankId] = useState('tbank');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedSum, setCopiedSum] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const target = preset?.toUser || getPartner(activeProfile);
    setToUser(target);
    setPurpose(preset?.purpose || 'settlement');
    setAmountStr(preset && preset.amount > 0 ? formatRawAmount(preset.amount) : '');
    const senderProfile = household.profiles[getPartner(target)];
    setSenderBankId(findBankOption(senderProfile?.sendingBank || 'Т-Банк').id);
    setCopiedPhone(false);
    setCopiedSum(false);
  }, [open, preset, activeProfile, household]);

  const fromUser = getPartner(toUser);
  const recipient = household.profiles[toUser];
  const normalizedPhone = normalizePhoneForCopy(recipient?.phone || '');
  const displayPhone = formatPhoneDisplay(recipient?.phone || '');
  const recipientBank = recipient?.bank || 'Т-Банк';
  const senderBank = findBankOption(senderBankId);
  const parsedAmount = roundMoney(parseFloat(amountStr.replace(',', '.')) || 0);

  const handleCopyPhone = () => {
    if (!normalizedPhone) {
      onToast('Укажите номер телефона в Настройках');
      return;
    }
    // Synchronous clipboard call directly inside click handler for iOS Telegram WebView
    copyTextSync(normalizedPhone);
    hapticSuccess();
    setCopiedPhone(true);
    onToast(`Номер скопирован · СБП → ${recipientBank}${parsedAmount > 0 ? ` · ${formatRub(parsedAmount)}` : ''}`);
    setTimeout(() => setCopiedPhone(false), 2400);
  };

  const handleCopySum = () => {
    if (parsedAmount <= 0) return;
    copyTextSync(formatRawAmount(parsedAmount));
    hapticImpact('light');
    setCopiedSum(true);
    onToast(`Сумма ${formatRawAmount(parsedAmount)} скопирована`);
    setTimeout(() => setCopiedSum(false), 2000);
  };

  const handleOpenBank = () => {
    if (normalizedPhone) {
      copyTextSync(normalizedPhone);
    }
    hapticImpact('medium');
    openExternalUrl(senderBank.webUrl);
  };

  const handleConfirm = async () => {
    if (parsedAmount <= 0) return;
    setSaving(true);
    try {
      await onConfirmTransfer({
        fromUser,
        toUser,
        amount: parsedAmount,
        purpose,
        label:
          preset?.label ||
          (purpose === 'deposit' ? 'Взнос по залогу' : 'Перевод по взаимозачёту'),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog open={open} onClose={onClose} title="Быстрый перевод по СБП">
      <div className="form-stack">
        <div className="segmented" role="radiogroup" aria-label="Получатель перевода">
          <label className="segmented-option">
            <input
              type="radio"
              name="transfer-to"
              className="visually-hidden"
              checked={toUser === 'alisa'}
              onChange={() => setToUser('alisa')}
            />
            Алисе
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="transfer-to"
              className="visually-hidden"
              checked={toUser === 'zhenya'}
              onChange={() => setToUser('zhenya')}
            />
            Жене
          </label>
        </div>

        <div className="transfer-summary">
          <span className="muted-text">
            СБП → <strong>{recipientBank}</strong> · {recipient?.name}
          </span>
          <span className="body-text tabular" style={{ fontWeight: 700 }}>
            {displayPhone}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
            <span className="transfer-big-sum tabular">
              {parsedAmount > 0 ? formatRub(parsedAmount) : '0 ₽'}
            </span>
            {parsedAmount > 0 && (
              <button type="button" className="btn btn-secondary btn-compact" onClick={handleCopySum}>
                {copiedSum ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copiedSum ? 'Скопировано' : 'Сумму'}
              </button>
            )}
          </div>
        </div>

        <div className="field-grid-2">
          <div className="field">
            <label htmlFor="transfer-amount">Сумма перевода (₽)</label>
            <input
              id="transfer-amount"
              type="text"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="field">
            <label htmlFor="transfer-purpose">Назначение</label>
            <select
              id="transfer-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as 'settlement' | 'deposit')}
            >
              <option value="settlement">Текущий взаимозачёт</option>
              <option value="deposit">В счёт залога</option>
            </select>
          </div>
        </div>

        {/* Step 1: Instant copy phone (primary reliable path on iOS & Android) */}
        <button type="button" className="btn btn-primary" onClick={handleCopyPhone}>
          {copiedPhone ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {copiedPhone ? 'Номер скопирован' : '1. Скопировать номер для СБП'}
        </button>

        {/* Optional bank web/app launcher */}
        <div className="field-grid-2">
          <div className="field">
            <label htmlFor="sender-bank">Мой банк</label>
            <select
              id="sender-bank"
              value={senderBankId}
              onChange={(e) => setSenderBankId(e.target.value)}
            >
              {RUSSIAN_BANKS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <span className="visually-hidden">Открыть банк</span>
            <button type="button" className="btn btn-secondary" onClick={handleOpenBank}>
              <ExternalLink size={17} aria-hidden="true" />
              {senderBank.name}
            </button>
          </div>
        </div>

        {/* Step 2: Confirm transfer */}
        <button
          type="button"
          className="btn btn-secondary"
          disabled={saving || parsedAmount <= 0}
          onClick={handleConfirm}
        >
          <Check size={18} aria-hidden="true" />
          {saving
            ? 'Записываем перевод…'
            : `2. Я перевёл(а) ${parsedAmount > 0 ? formatRub(parsedAmount) : ''}`}
        </button>
      </div>
    </AppDialog>
  );
}
