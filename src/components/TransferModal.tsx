import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { AppDialog } from './AppDialog';
import { Avatar } from './Avatar';
import type { AvatarsMap, HouseholdConfig, MemberId } from '../types';
import {
  buildSmartTransferUrl,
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
  avatars: AvatarsMap;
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
  avatars,
  preset,
  onConfirmTransfer,
  onToast,
}: TransferModalProps) {
  const [toUser, setToUser] = useState<MemberId>(preset?.toUser || getPartner(activeProfile));
  const [purpose, setPurpose] = useState<'settlement' | 'deposit'>(preset?.purpose || 'settlement');
  const [amountStr, setAmountStr] = useState('');
  const [senderBankId, setSenderBankId] = useState('tbank');
  const [copiedKey, setCopiedKey] = useState<'phone' | 'sum' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const target = preset?.toUser || getPartner(activeProfile);
    setToUser(target);
    setPurpose(preset?.purpose || 'settlement');
    setAmountStr(preset && preset.amount > 0 ? formatRawAmount(preset.amount) : '');
    const senderProfile = household.profiles[getPartner(target)];
    setSenderBankId(findBankOption(senderProfile?.sendingBank || 'Т-Банк').id);
    setCopiedKey(null);
  }, [open, preset, activeProfile, household]);

  const fromUser = getPartner(toUser);
  const recipient = household.profiles[toUser];
  const sender = household.profiles[fromUser];
  const normalizedPhone = normalizePhoneForCopy(recipient?.phone || '');
  const displayPhone = formatPhoneDisplay(recipient?.phone || '');
  const recipientBank = recipient?.bank || (toUser === 'alisa' ? 'Яндекс Пэй' : 'Т-Банк');
  const senderBank = findBankOption(senderBankId);
  const parsedAmount = roundMoney(parseFloat(amountStr.replace(',', '.')) || 0);

  const smartTarget = buildSmartTransferUrl({
    recipientPaymentLink: recipient?.paymentLink,
    recipientPhone: recipient?.phone || '',
    senderBankNameOrId: senderBank.id,
    amountRub: parsedAmount,
  });

  const handleCopyPhone = () => {
    if (!normalizedPhone) {
      onToast('Укажите номер в Настройках');
      return;
    }
    copyTextSync(normalizedPhone);
    hapticSuccess();
    setCopiedKey('phone');
    onToast(`Номер скопирован · ${recipientBank}`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopySum = () => {
    if (parsedAmount <= 0) return;
    copyTextSync(formatRawAmount(parsedAmount));
    hapticImpact('light');
    setCopiedKey('sum');
    onToast(`Сумма ${formatRawAmount(parsedAmount)} ₽ скопирована`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleLaunchTransfer = () => {
    // Synchronous copy inside click handler (required on iOS Telegram WebView)
    if (smartTarget.mode === 'sbp_link' || smartTarget.mode === 'tbank_link') {
      if (parsedAmount > 0) copyTextSync(formatRawAmount(parsedAmount));
      onToast(
        smartTarget.mode === 'tbank_link'
          ? `Открываем перевод ${recipient?.name} · сумма скопирована`
          : `Открываем ссылку СБП → ${recipient?.name}`
      );
    } else if (normalizedPhone) {
      copyTextSync(normalizedPhone);
      onToast(`Номер скопирован · СБП → ${recipientBank}`);
    }
    hapticImpact('medium');
    openExternalUrl(smartTarget.url);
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
          (purpose === 'deposit' ? 'Взнос по залогу' : 'Перевод по взаиморасчёту'),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog open={open} onClose={onClose} title="Перевод по СБП">
      <div className="form-stack">
        {/* Recipient toggle with live avatars */}
        <div className="segmented" role="radiogroup" aria-label="Получатель перевода">
          <label className="segmented-option segmented-with-avatar">
            <input
              type="radio"
              name="transfer-to"
              className="visually-hidden"
              checked={toUser === 'alisa'}
              onChange={() => {
                setToUser('alisa');
                setSenderBankId(findBankOption(household.profiles.zhenya?.sendingBank || 'Т-Банк').id);
              }}
            />
            <Avatar member="alisa" name={household.profiles.alisa.name} src={avatars.alisa} size="xs" />
            <span>Алисе</span>
          </label>
          <label className="segmented-option segmented-with-avatar">
            <input
              type="radio"
              name="transfer-to"
              className="visually-hidden"
              checked={toUser === 'zhenya'}
              onChange={() => {
                setToUser('zhenya');
                setSenderBankId(findBankOption(household.profiles.alisa?.sendingBank || 'Яндекс Пэй').id);
              }}
            />
            <Avatar member="zhenya" name={household.profiles.zhenya.name} src={avatars.zhenya} size="xs" />
            <span>Жене</span>
          </label>
        </div>

        {/* Purpose toggle (never truncates like a cramped select) */}
        <div className="segmented" role="radiogroup" aria-label="Назначение перевода">
          <label className="segmented-option">
            <input
              type="radio"
              name="transfer-purpose"
              className="visually-hidden"
              checked={purpose === 'settlement'}
              onChange={() => setPurpose('settlement')}
            />
            Взаиморасчёт
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="transfer-purpose"
              className="visually-hidden"
              checked={purpose === 'deposit'}
              onChange={() => setPurpose('deposit')}
            />
            В счёт залога
          </label>
        </div>

        {/* Amount + compact requisites */}
        <div className="transfer-summary">
          <div className="transfer-amount-row">
            <label htmlFor="transfer-amount" className="visually-hidden">
              Сумма перевода в рублях
            </label>
            <input
              id="transfer-amount"
              className="transfer-amount-input tabular"
              type="text"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0"
            />
            <span className="transfer-currency" aria-hidden="true">₽</span>
            {parsedAmount > 0 && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Скопировать сумму"
                title="Скопировать сумму"
                onClick={handleCopySum}
              >
                {copiedKey === 'sum' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              </button>
            )}
          </div>

          <div className="transfer-recipient-line">
            <div className="row-main">
              <span className="row-title tabular">{displayPhone}</span>
              <span className="row-sub">
                СБП → <strong>{recipientBank}</strong>
              </span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={handleCopyPhone}
            >
              {copiedKey === 'phone' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copiedKey === 'phone' ? 'Скопировано' : 'Номер'}
            </button>
          </div>
        </div>

        {/* 1-tap smart launch button */}
        <button type="button" className="btn btn-primary" onClick={handleLaunchTransfer}>
          <ArrowUpRight size={19} aria-hidden="true" />
          {smartTarget.mode === 'tbank_link'
            ? `Перевести на счёт ${recipient?.name} (Т-Банк)`
            : smartTarget.mode === 'sbp_link'
            ? `Перевести по ссылке СБП`
            : `Открыть ${senderBank.name}`}
        </button>

        <p className="field-hint" style={{ textAlign: 'center', margin: '-6px 0 0' }}>
          {smartTarget.mode === 'tbank_link' || smartTarget.mode === 'sbp_link'
            ? `Откроет прямой перевод ${recipient?.name} · сумма скопируется сразу`
            : `Номер скопируется сразу — в ${senderBank.name} выбери СБП → ${recipientBank}`}
        </p>

        {/* Confirm transfer in ledger */}
        <button
          type="button"
          className="btn btn-secondary"
          disabled={saving || parsedAmount <= 0}
          onClick={handleConfirm}
        >
          <Check size={18} aria-hidden="true" />
          {saving
            ? 'Сохраняем…'
            : `Я перевёл(а) ${parsedAmount > 0 ? formatRub(parsedAmount) : ''}`}
        </button>

        {/* Secondary bank selector tucked cleanly away */}
        <details className="calc-details">
          <summary className="calc-summary">
            Банк отправителя ({sender?.name}): {senderBank.name}
          </summary>
          <div className="field" style={{ paddingTop: 10 }}>
            <label htmlFor="sender-bank">Выбрать другой банк для открытия</label>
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
        </details>
      </div>
    </AppDialog>
  );
}
