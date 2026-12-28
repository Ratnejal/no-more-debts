import { useEffect, useState } from 'react';
import { LogOut, ExternalLink } from 'lucide-react';
import type { HouseholdConfig, MemberId } from '../types';
import { RUSSIAN_BANKS } from '../utils/banks';
import { BOT_USERNAME, saveReceiptApiToken } from '../services/backend';
import { openExternalUrl } from '../utils/banks';
import { roundMoney } from '../utils/finance';

export type ColorSchemePref = 'system' | 'light' | 'dark';

interface SettingsTabProps {
  household: HouseholdConfig;
  colorScheme: ColorSchemePref;
  isDemo: boolean;
  authenticatedMember: MemberId | null;
  onChangeColorScheme: (pref: ColorSchemePref) => void;
  onSaveHousehold: (updated: HouseholdConfig) => Promise<void>;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export function SettingsTab({
  household,
  colorScheme,
  isDemo,
  authenticatedMember,
  onChangeColorScheme,
  onSaveHousehold,
  onSignOut,
  onToast,
}: SettingsTabProps) {
  const [draft, setDraft] = useState<HouseholdConfig>(household);
  const [receiptTokenInput, setReceiptTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingToken, setSavingToken] = useState(false);

  useEffect(() => {
    setDraft(household);
  }, [household]);

  const updateProfile = (member: MemberId, patch: Partial<HouseholdConfig['profiles'][MemberId]>) => {
    setDraft((prev) => ({
      ...prev,
      profiles: {
        ...prev.profiles,
        [member]: { ...prev.profiles[member], ...patch },
      },
    }));
  };

  const updateApartment = (patch: Partial<HouseholdConfig['apartment']>) => {
    setDraft((prev) => ({
      ...prev,
      apartment: { ...prev.apartment, ...patch },
    }));
  };

  const updateTariff = (key: keyof HouseholdConfig['tariff'], raw: string) => {
    if (key === 'setupFeeDate') {
      setDraft((prev) => ({ ...prev, tariff: { ...prev.tariff, setupFeeDate: raw } }));
      return;
    }
    const num = key === 'promoMonths' ? Math.max(0, Math.min(24, parseInt(raw, 10) || 0)) : Math.max(0, roundMoney(parseFloat(raw.replace(',', '.')) || 0));
    setDraft((prev) => ({ ...prev, tariff: { ...prev.tariff, [key]: num } }));
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveHousehold(draft);
      onToast('Настройки сохранены');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReceiptToken = async () => {
    if (isDemo) {
      onToast('Войдите через Telegram-бота, чтобы сохранить токен на сервере');
      return;
    }
    setSavingToken(true);
    try {
      const res = await saveReceiptApiToken(receiptTokenInput.trim());
      if (res.ok) {
        const next: HouseholdConfig = {
          ...draft,
          settings: { ...draft.settings, hasReceiptToken: Boolean(res.hasReceiptToken) },
        };
        setDraft(next);
        await onSaveHousehold(next);
        setReceiptTokenInput('');
        onToast(res.hasReceiptToken ? 'Токен чеков ФНС сохранён на сервере' : 'Токен чеков удалён');
      } else {
        onToast(res.error || 'Не удалось сохранить токен');
      }
    } finally {
      setSavingToken(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={handleSaveAll}>
      {/* Appearance & Modes */}
      <section className="card" aria-labelledby="pref-heading">
        <div className="card-header">
          <h2 id="pref-heading" className="section-title">
            Оформление и режимы
          </h2>
        </div>

        <div className="form-stack">
          <div className="field">
            <span className="stat-label">Цветовая тема интерфейса</span>
            <div className="segmented" role="radiogroup" aria-label="Тема оформления">
              {(
                [
                  ['system', 'Система'],
                  ['light', 'Светлая'],
                  ['dark', 'Тёмная'],
                ] as const
              ).map(([val, label]) => (
                <label key={val} className="segmented-option">
                  <input
                    type="radio"
                    name="color-scheme-pref"
                    className="visually-hidden"
                    checked={colorScheme === val}
                    onChange={() => onChangeColorScheme(val)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <label className="switch-row">
            <span className="row-main">
              <span className="row-title">Тестовый режим «Еда» и QR-чеки</span>
              <span className="row-sub">Показывать вкладку продуктов и сканер чеков ФНС</span>
            </span>
            <input
              type="checkbox"
              className="switch-input"
              checked={draft.settings.foodModeEnabled}
              onChange={(e) => {
                const next = {
                  ...draft,
                  settings: { ...draft.settings, foodModeEnabled: e.target.checked },
                };
                setDraft(next);
                void onSaveHousehold(next);
              }}
            />
          </label>
        </div>
      </section>

      {/* Profiles & Payment Requisites */}
      <section className="card" aria-labelledby="req-heading">
        <div className="card-header">
          <h2 id="req-heading" className="section-title">
            Реквизиты для быстрых переводов
          </h2>
        </div>
        <p className="muted-text" style={{ marginBottom: 12 }}>
          Хранятся только в вашей приватной базе Firebase, в публичном коде их нет.
        </p>

        <div className="form-stack">
          {(['zhenya', 'alisa'] as const).map((member) => {
            const p = draft.profiles[member];
            return (
              <fieldset
                key={member}
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-control)',
                  padding: '12px 14px',
                  margin: 0,
                }}
              >
                <legend style={{ fontWeight: 700, padding: '0 6px', fontSize: 'var(--text-body)' }}>
                  {p.name} (@{p.username})
                </legend>
                <div className="form-stack">
                  <div className="field">
                    <label htmlFor={`phone-${member}`}>Телефон для СБП</label>
                    <input
                      id={`phone-${member}`}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="+7 (999) 000-00-00"
                      value={p.phone}
                      onChange={(e) => updateProfile(member, { phone: e.target.value })}
                    />
                  </div>
                  <div className="field-grid-2">
                    <div className="field">
                      <label htmlFor={`bank-${member}`}>Банк для получения</label>
                      <select
                        id={`bank-${member}`}
                        value={p.bank}
                        onChange={(e) => updateProfile(member, { bank: e.target.value })}
                      >
                        {RUSSIAN_BANKS.map((b) => (
                          <option key={b.id} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`sendbank-${member}`}>Основной банк оплаты</label>
                      <select
                        id={`sendbank-${member}`}
                        value={p.sendingBank}
                        onChange={(e) => updateProfile(member, { sendingBank: e.target.value })}
                      >
                        {RUSSIAN_BANKS.map((b) => (
                          <option key={b.id} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </fieldset>
            );
          })}
        </div>
      </section>

      {/* Apartment Details */}
      <section className="card" aria-labelledby="apt-heading">
        <div className="card-header">
          <h2 id="apt-heading" className="section-title">
            Квартира и договор
          </h2>
        </div>

        <div className="form-stack">
          <div className="field">
            <label htmlFor="apt-addr">Адрес</label>
            <input
              id="apt-addr"
              type="text"
              value={draft.apartment.address}
              onChange={(e) => updateApartment({ address: e.target.value })}
            />
          </div>
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="apt-ent">Подъезд</label>
              <input
                id="apt-ent"
                type="text"
                value={draft.apartment.entrance}
                onChange={(e) => updateApartment({ entrance: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="apt-floor">Этаж</label>
              <input
                id="apt-floor"
                type="text"
                value={draft.apartment.floor}
                onChange={(e) => updateApartment({ floor: e.target.value })}
              />
            </div>
          </div>
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="apt-flat">Квартира</label>
              <input
                id="apt-flat"
                type="text"
                value={draft.apartment.flat}
                onChange={(e) => updateApartment({ flat: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="apt-landlord">Хозяйка</label>
              <input
                id="apt-landlord"
                type="text"
                value={draft.apartment.landlordName}
                onChange={(e) => updateApartment({ landlordName: e.target.value })}
              />
            </div>
          </div>
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="apt-date">Дата договора</label>
              <input
                id="apt-date"
                type="date"
                value={draft.apartment.contractDate}
                onChange={(e) => updateApartment({ contractDate: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="apt-day">Расчётный день</label>
              <input
                id="apt-day"
                type="text"
                inputMode="numeric"
                value={draft.apartment.billingDay}
                onChange={(e) =>
                  updateApartment({
                    billingDay: Math.max(1, Math.min(31, parseInt(e.target.value, 10) || 20)),
                  })
                }
              />
            </div>
          </div>
        </div>
      </section>

      {/* Editable Rent & MTS Internet Tariff */}
      <section className="card" aria-labelledby="tariff-heading">
        <div className="card-header">
          <h2 id="tariff-heading" className="section-title">
            Тарифы аренды и интернета МТС
          </h2>
        </div>

        <div className="form-stack">
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="t-rent">Аренда в месяц (₽)</label>
              <input
                id="t-rent"
                type="text"
                inputMode="decimal"
                value={draft.tariff.rentTotal}
                onChange={(e) => updateTariff('rentTotal', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="t-router">Аренда роутера (₽)</label>
              <input
                id="t-router"
                type="text"
                inputMode="decimal"
                value={draft.tariff.routerRent}
                onChange={(e) => updateTariff('routerRent', e.target.value)}
              />
            </div>
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="t-zf">РИИЛ Плюс полный (₽)</label>
              <input
                id="t-zf"
                type="text"
                inputMode="decimal"
                value={draft.tariff.mtsZhenyaFull}
                onChange={(e) => updateTariff('mtsZhenyaFull', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="t-zp">РИИЛ Плюс акция −50% (₽)</label>
              <input
                id="t-zp"
                type="text"
                inputMode="decimal"
                value={draft.tariff.mtsZhenyaPromo}
                onChange={(e) => updateTariff('mtsZhenyaPromo', e.target.value)}
              />
            </div>
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="t-bf">Дома Хорошо полный (₽)</label>
              <input
                id="t-bf"
                type="text"
                inputMode="decimal"
                value={draft.tariff.mtsBaseFull}
                onChange={(e) => updateTariff('mtsBaseFull', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="t-bp">Дома Хорошо акция (₽)</label>
              <input
                id="t-bp"
                type="text"
                inputMode="decimal"
                value={draft.tariff.mtsBasePromo}
                onChange={(e) => updateTariff('mtsBasePromo', e.target.value)}
              />
            </div>
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="t-setup">Монтаж и подключение (₽)</label>
              <input
                id="t-setup"
                type="text"
                inputMode="decimal"
                value={draft.tariff.setupFee}
                onChange={(e) => updateTariff('setupFee', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="t-promo-m">Месяцев по акции</label>
              <input
                id="t-promo-m"
                type="text"
                inputMode="numeric"
                value={draft.tariff.promoMonths}
                onChange={(e) => updateTariff('promoMonths', e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Сохраняем…' : 'Сохранить настройки'}
          </button>
        </div>
      </section>

      {/* Optional proverkacheka.com API token for itemized QR receipts */}
      <section className="card" aria-labelledby="receipt-api-heading">
        <div className="card-header">
          <h2 id="receipt-api-heading" className="section-title">
            Автозагрузка товаров из QR-чеков
          </h2>
          <p className="section-meta">
            {draft.settings.hasReceiptToken ? 'Подключён' : 'Не задан'}
          </p>
        </div>
        <p className="muted-text" style={{ marginBottom: 12 }}>
          Без токена сканер QR сразу берёт дату и сумму чека, а товары можно импортировать из JSON «Проверки чеков» или текстом из банка. Если добавить токен proverkacheka.com — список товаров загрузится сразу после сканирования QR.
        </p>
        <div className="form-stack">
          <div className="field">
            <label htmlFor="receipt-token">Токен proverkacheka.com (хранится приватно на сервере)</label>
            <input
              id="receipt-token"
              type="password"
              autoComplete="off"
              placeholder={draft.settings.hasReceiptToken ? '•••••••• (введите новый для замены)' : 'Вставьте токен…'}
              value={receiptTokenInput}
              onChange={(e) => setReceiptTokenInput(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={savingToken}
            onClick={handleSaveReceiptToken}
          >
            {savingToken ? 'Сохраняем…' : receiptTokenInput.trim() ? 'Сохранить токен' : 'Очистить токен'}
          </button>
        </div>
      </section>

      {/* Telegram Bot & Session */}
      <section className="card" aria-labelledby="bot-heading">
        <div className="card-header">
          <h2 id="bot-heading" className="section-title">
            Telegram-бот и синхронизация
          </h2>
          <p className="section-meta">
            {isDemo
              ? 'Демо-режим'
              : `Синхронизация: ${authenticatedMember === 'alisa' ? 'Алиса' : 'Женя'}`}
          </p>
        </div>
        <p className="muted-text" style={{ marginBottom: 12 }}>
          Бот @{BOT_USERNAME} присылает уведомления о новых долгах, переводах и чеках, выдаёт код /web для браузера и принимает быстрые траты в чат («+1200 продукты», «залог 5000»).
        </p>
        <div className="field-grid-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openExternalUrl(`https://t.me/${BOT_USERNAME}`)}
          >
            <ExternalLink size={17} aria-hidden="true" />
            Открыть бота
          </button>
          <button type="button" className="btn btn-danger-ghost" onClick={onSignOut}>
            <LogOut size={17} aria-hidden="true" />
            {isDemo ? 'Выйти из демо' : 'Выйти'}
          </button>
        </div>
      </section>
    </form>
  );
}
