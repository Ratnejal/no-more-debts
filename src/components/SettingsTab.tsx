import { useEffect, useState } from 'react';
import { ExternalLink, LogOut, RefreshCw } from 'lucide-react';
import type { HouseholdConfig, MemberId } from '../types';
import { openExternalUrl, RUSSIAN_BANKS } from '../utils/banks';
import { BOT_USERNAME, saveReceiptApiToken } from '../services/backend';
import { roundMoney } from '../utils/finance';

export type ColorSchemePref = 'system' | 'light' | 'dark';

interface SettingsTabProps {
  household: HouseholdConfig;
  colorScheme: ColorSchemePref;
  isDemo: boolean;
  authenticatedMember: MemberId | null;
  onChangeColorScheme: (pref: ColorSchemePref) => void;
  onSaveHousehold: (updated: HouseholdConfig) => Promise<void>;
  onRefreshAvatars: () => Promise<void>;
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
  onRefreshAvatars,
  onSignOut,
  onToast,
}: SettingsTabProps) {
  const [draft, setDraft] = useState<HouseholdConfig>(household);
  const [receiptTokenInput, setReceiptTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [refreshingAvatars, setRefreshingAvatars] = useState(false);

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
    const num =
      key === 'promoMonths'
        ? Math.max(0, Math.min(24, parseInt(raw, 10) || 0))
        : Math.max(0, roundMoney(parseFloat(raw.replace(',', '.')) || 0));
    setDraft((prev) => ({ ...prev, tariff: { ...prev.tariff, [key]: num } }));
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const m of ['zhenya', 'alisa'] as const) {
      const link = String(draft.profiles[m].paymentLink || '').trim();
      if (link && !link.startsWith('https://')) {
        onToast('Ссылка для перевода должна начинаться с https://');
        return;
      }
    }
    setSaving(true);
    try {
      const cleaned: HouseholdConfig = {
        ...draft,
        profiles: {
          zhenya: { ...draft.profiles.zhenya, paymentLink: String(draft.profiles.zhenya.paymentLink || '').trim() },
          alisa: { ...draft.profiles.alisa, paymentLink: String(draft.profiles.alisa.paymentLink || '').trim() },
        },
      };
      await onSaveHousehold(cleaned);
      onToast('Настройки сохранены');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReceiptToken = async (clear = false) => {
    if (isDemo) {
      onToast('Войдите через бота, чтобы сохранить токен');
      return;
    }
    const val = clear ? '' : receiptTokenInput.trim();
    if (!clear && !val) return;

    setSavingToken(true);
    try {
      const res = await saveReceiptApiToken(val);
      if (res.ok) {
        const next: HouseholdConfig = {
          ...draft,
          settings: { ...draft.settings, hasReceiptToken: Boolean(res.hasReceiptToken) },
        };
        setDraft(next);
        await onSaveHousehold(next);
        setReceiptTokenInput('');
        onToast(res.hasReceiptToken ? 'Токен чеков сохранён' : 'Токен чеков удалён');
      } else {
        onToast(res.error || 'Не удалось сохранить токен');
      }
    } catch {
      onToast('Ошибка сохранения токена');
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
            Внешний вид
          </h2>
        </div>

        <div className="form-stack">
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

          <label className="switch-row">
            <span className="row-main">
              <span className="row-title">Раздел «Еда · Тест»</span>
              <span className="row-sub">Продукты и сканер QR-чеков</span>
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

      {/* Requisites & Personal SBP Links */}
      <section className="card" aria-labelledby="req-heading">
        <div className="card-header">
          <h2 id="req-heading" className="section-title">
            Реквизиты и СБП
          </h2>
        </div>

        <div className="form-stack">
          {(['zhenya', 'alisa'] as const).map((member) => {
            const p = draft.profiles[member];
            return (
              <fieldset key={member} className="profile-fieldset">
                <legend className="profile-legend">
                  {p.name} (@{p.username})
                </legend>
                <div className="form-stack">
                  <div className="field">
                    <label htmlFor={`phone-${member}`}>Телефон</label>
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
                      <label htmlFor={`bank-${member}`}>Банк получения</label>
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
                      <label htmlFor={`sendbank-${member}`}>Банк оплаты</label>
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
                  <div className="field">
                    <label htmlFor={`paylink-${member}`}>Личная ссылка СБП / банка (необязательно)</label>
                    <input
                      id={`paylink-${member}`}
                      type="url"
                      placeholder="https://qr.nspk.ru/... или https://www.tbank.ru/rm/..."
                      value={p.paymentLink || ''}
                      onChange={(e) => updateProfile(member, { paymentLink: e.target.value })}
                    />
                  </div>
                </div>
              </fieldset>
            );
          })}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Сохраняем…' : 'Сохранить изменения'}
          </button>
        </div>
      </section>

      {/* Collapsible Tariffs & Apartment (keeps Settings super clean!) */}
      <section className="card card-compact-details" aria-labelledby="tariff-heading">
        <details className="disclosure">
          <summary className="disclosure-summary">
            <span id="tariff-heading" className="section-title">
              Тарифы аренды и МТС
            </span>
            <span className="section-meta">Изменить</span>
          </summary>

          <div className="disclosure-body form-stack">
            <div className="field-grid-2">
              <div className="field">
                <label htmlFor="t-rent">Аренда (₽)</label>
                <input
                  id="t-rent"
                  type="text"
                  inputMode="decimal"
                  value={draft.tariff.rentTotal}
                  onChange={(e) => updateTariff('rentTotal', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="t-router">Роутер (₽)</label>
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
                <label htmlFor="t-zf">РИИЛ Плюс (₽)</label>
                <input
                  id="t-zf"
                  type="text"
                  inputMode="decimal"
                  value={draft.tariff.mtsZhenyaFull}
                  onChange={(e) => updateTariff('mtsZhenyaFull', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="t-zp">РИИЛ Плюс −50% (₽)</label>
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
                <label htmlFor="t-bf">Дома Хорошо (₽)</label>
                <input
                  id="t-bf"
                  type="text"
                  inputMode="decimal"
                  value={draft.tariff.mtsBaseFull}
                  onChange={(e) => updateTariff('mtsBaseFull', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="t-bp">Дома Хорошо −50% (₽)</label>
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
                <label htmlFor="t-setup">Монтаж (₽)</label>
                <input
                  id="t-setup"
                  type="text"
                  inputMode="decimal"
                  value={draft.tariff.setupFee}
                  onChange={(e) => updateTariff('setupFee', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="t-promo-m">Месяцев акции</label>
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
              {saving ? 'Сохраняем…' : 'Сохранить тарифы'}
            </button>
          </div>
        </details>
      </section>

      <section className="card card-compact-details" aria-labelledby="apt-heading">
        <details className="disclosure">
          <summary className="disclosure-summary">
            <span id="apt-heading" className="section-title">
              Квартира и договор
            </span>
            <span className="section-meta">{draft.apartment.billingDay}-е число</span>
          </summary>

          <div className="disclosure-body form-stack">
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
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Сохраняем…' : 'Сохранить квартиру'}
            </button>
          </div>
        </details>
      </section>

      <section className="card card-compact-details" aria-labelledby="receipt-api-heading">
        <details className="disclosure">
          <summary className="disclosure-summary">
            <span id="receipt-api-heading" className="section-title">
              Токен чеков ФНС
            </span>
            <span className="section-meta">
              {draft.settings.hasReceiptToken ? 'Подключён' : 'Не задан'}
            </span>
          </summary>

          <div className="disclosure-body form-stack">
            <p className="muted-text">
              Необязательно: токен proverkacheka.com подгружает список товаров сразу по QR.
            </p>
            <div className="field">
              <label htmlFor="receipt-token">Токен</label>
              <input
                id="receipt-token"
                type="password"
                autoComplete="off"
                placeholder={draft.settings.hasReceiptToken ? '••••••••' : 'Вставьте токен…'}
                value={receiptTokenInput}
                onChange={(e) => setReceiptTokenInput(e.target.value)}
              />
            </div>
            <div className="bill-actions" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="btn btn-primary btn-compact"
                disabled={savingToken || !receiptTokenInput.trim()}
                onClick={() => void handleSaveReceiptToken(false)}
              >
                {savingToken ? 'Сохраняем…' : 'Сохранить токен'}
              </button>
              {draft.settings.hasReceiptToken && (
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-compact"
                  disabled={savingToken}
                  onClick={() => void handleSaveReceiptToken(true)}
                >
                  Удалить
                </button>
              )}
            </div>
          </div>
        </details>
      </section>

      {/* Telegram Bot, Live Avatars Refresh & Session */}
      <section className="card" aria-labelledby="bot-heading">
        <div className="card-header">
          <h2 id="bot-heading" className="section-title">
            Telegram и аккаунт
          </h2>
          <span className="section-meta">
            {isDemo
              ? 'Демо'
              : authenticatedMember === 'alisa'
              ? 'Алиса'
              : 'Женя'}
          </span>
        </div>

        <div className="form-stack">
          {!isDemo && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={refreshingAvatars}
              onClick={async () => {
                setRefreshingAvatars(true);
                try {
                  await onRefreshAvatars();
                } finally {
                  setRefreshingAvatars(false);
                }
              }}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {refreshingAvatars ? 'Обновляем фото…' : 'Обновить аватарки из Telegram'}
            </button>
          )}
          <div className="field-grid-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openExternalUrl(`https://t.me/${BOT_USERNAME}`)}
            >
              <ExternalLink size={16} aria-hidden="true" />
              Бот
            </button>
            <button type="button" className="btn btn-danger-ghost" onClick={onSignOut}>
              <LogOut size={16} aria-hidden="true" />
              Выйти
            </button>
          </div>
        </div>
      </section>
    </form>
  );
}
