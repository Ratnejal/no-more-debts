import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, FileJson, QrCode, Upload } from 'lucide-react';
import { AppDialog } from './AppDialog';
import type { HouseholdConfig, MemberId, ParsedFnsQr, ReceiptItem } from '../types';
import { lookupReceiptByQr } from '../services/backend';
import { canUseNativeTgQrScanner, getTelegramWebApp, hapticSuccess } from '../services/telegram';
import { parseFnsJsonText, parseFnsQr, parseReceiptPlainText } from '../utils/receipt';
import { formatRub, getPartner, roundMoney } from '../utils/finance';

interface QrReceiptModalProps {
  open: boolean;
  onClose: () => void;
  activeProfile: MemberId;
  household: HouseholdConfig;
  isDemo: boolean;
  onSaveReceipt: (payload: {
    title: string;
    paidBy: MemberId;
    amount: number;
    totalCheckAmount: number;
    receiptSummary: string;
    receiptItems: ReceiptItem[];
    note: string;
  }) => Promise<void>;
}

type InputTab = 'scan' | 'paste';

export function QrReceiptModal({
  open,
  onClose,
  activeProfile,
  household,
  isDemo,
  onSaveReceipt,
}: QrReceiptModalProps) {
  const [inputTab, setInputTab] = useState<InputTab>('scan');
  const [paidBy, setPaidBy] = useState<MemberId>(activeProfile);
  const [storeTitle, setStoreTitle] = useState('');
  const [qrParsed, setQrParsed] = useState<ParsedFnsQr | null>(null);
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [personalDeductionStr, setPersonalDeductionStr] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [loadingApi, setLoadingApi] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
    } else {
      setPaidBy(activeProfile);
    }
  }, [open, activeProfile, stopCamera]);

  const handleFnsQrString = useCallback(
    async (raw: string): Promise<boolean> => {
      const parsed = parseFnsQr(raw);
      if (!parsed) {
        setStatusMsg('Это не QR-код чека ФНС. Наведите камеру на фискальный QR внизу чека.');
        return false;
      }
      stopCamera();
      hapticSuccess();
      setQrParsed(parsed);
      setStoreTitle(`Чек от ${parsed.dateLabel}`);
      setStatusMsg(
        parsed.isRefund
          ? `Внимание: это чек возврата на ${formatRub(parsed.totalRub)}.`
          : `QR распознан: ${formatRub(parsed.totalRub)} (${parsed.dateLabel}).`
      );

      // Tier 2: Try fetching itemized products via GAS proxy if connected
      if (!isDemo) {
        setLoadingApi(true);
        const res = await lookupReceiptByQr(parsed.raw);
        setLoadingApi(false);
        if (res.ok && res.items && res.items.length > 0) {
          setItems(res.items);
          if (res.store) setStoreTitle(res.store);
          setStatusMsg(`Загружено ${res.items.length} позиций из чека (${res.store || 'ФНС'}). Снимите галочки с личных покупок.`);
        } else if (res.error === 'NO_TOKEN') {
          setStatusMsg(
            'Сумма и дата уже взяты из QR. Для автозагрузки списка товаров добавьте токен proverkacheka.com в Настройках — или вставьте текст/JSON чека ниже.'
          );
        } else if (res.message) {
          setStatusMsg(`${res.message}. Сумма и дата уже подставлены из QR.`);
        }
      }
      return true;
    },
    [isDemo, stopCamera]
  );

  const startNativeOrBrowserScan = async () => {
    setStatusMsg('');
    // Tier A: Native Telegram Mini App QR scanner on iOS/Android
    if (canUseNativeTgQrScanner()) {
      const tg = getTelegramWebApp();
      tg?.showScanQrPopup?.({ text: 'Наведите на QR-код внизу чека ФНС' }, (text) => {
        const valid = parseFnsQr(text);
        if (!valid) {
          setStatusMsg('Пропущен нефискальный QR — наведите на QR чека ФНС.');
          return false; // keep native scanner open
        }
        void handleFnsQrString(text);
        return true; // close native popup
      });
      return;
    }

    // Tier B: Browser camera via getUserMedia + BarcodeDetector / lazy jsQR
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatusMsg('Камера недоступна в этом браузере. Загрузите фото чека или вставьте текст.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      await new Promise((r) => setTimeout(r, 80));
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const hasNativeDetector = 'BarcodeDetector' in window;
      const detector = hasNativeDetector
        ? new (window as unknown as { BarcodeDetector: new (opts: { formats: string[] }) => { detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector({ formats: ['qr_code'] })
        : null;
      const jsQrMod = detector ? null : (await import('jsqr')).default;

      let lastTick = 0;
      const scanFrame = async (ts: number) => {
        if (!streamRef.current || !videoRef.current) return;
        if (ts - lastTick > 140 && video.readyState >= 2) {
          lastTick = ts;
          try {
            if (detector) {
              const codes = await detector.detect(video);
              for (const c of codes) {
                if (parseFnsQr(c.rawValue)) {
                  await handleFnsQrString(c.rawValue);
                  return;
                }
              }
            } else if (jsQrMod && ctx) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const found = jsQrMod(imgData.data, imgData.width, imgData.height);
              if (found?.data && parseFnsQr(found.data)) {
                await handleFnsQrString(found.data);
                return;
              }
            }
          } catch {
            // continue scanning
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      stopCamera();
      setStatusMsg('Нет доступа к камере. Вы можете выбрать фото чека из галереи или вставить текст.');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg('Ищем QR-код на фото…');

    // If user uploaded a .json file from official FNS app
    if (file.name.toLowerCase().endsWith('.json')) {
      const txt = await file.text();
      const parsedJson = parseFnsJsonText(txt);
      if (parsedJson) {
        setStoreTitle(parsedJson.store);
        setItems(parsedJson.items);
        setQrParsed(null);
        setStatusMsg(`Импортировано ${parsedJson.items.length} позиций из JSON ФНС.`);
        hapticSuccess();
      } else {
        setStatusMsg('Не удалось прочитать JSON чека ФНС.');
      }
      return;
    }

    // Decode QR from image via lazy jsQR
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const jsQR = (await import('jsqr')).default;
        const result = jsQR(imgData.data, imgData.width, imgData.height);
        if (result?.data) {
          await handleFnsQrString(result.data);
        } else {
          setStatusMsg('QR-код на фото не найден. Попробуйте снять ближе или вставить текст чека.');
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  };

  const handleParsePasted = () => {
    const trimmed = pasteText.trim();
    if (!trimmed) return;

    // 1. Maybe user pasted a raw FNS QR string
    if (parseFnsQr(trimmed)) {
      void handleFnsQrString(trimmed);
      return;
    }
    // 2. Maybe user pasted FNS JSON
    const asJson = parseFnsJsonText(trimmed);
    if (asJson) {
      setStoreTitle(asJson.store);
      setItems(asJson.items);
      setStatusMsg(`Распознано ${asJson.items.length} позиций из JSON чека.`);
      hapticSuccess();
      return;
    }
    // 3. Plain text receipt lines
    const parsedLines = parseReceiptPlainText(trimmed);
    if (parsedLines.length > 0) {
      setItems(parsedLines);
      if (!storeTitle) setStoreTitle('Продукты по чеку');
      setStatusMsg(`Распознано ${parsedLines.length} позиций. Снимите галочки с личных покупок.`);
      hapticSuccess();
      return;
    }

    setStatusMsg('Не удалось найти позиции с ценами. Пример строки: «Молоко 95,50» или вставьте JSON из приложения ФНС.');
  };

  const toggleItem = (idx: number) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, shared: !it.shared } : it)));
  };

  // Calculations
  const sharedSumFromItems = roundMoney(
    items.filter((i) => i.shared).reduce((acc, i) => acc + i.sum, 0)
  );
  const totalFromItems = roundMoney(items.reduce((acc, i) => acc + i.sum, 0));
  const personalDeduct = roundMoney(parseFloat(personalDeductionStr.replace(',', '.')) || 0);

  const effectiveTotal = items.length > 0 ? totalFromItems : qrParsed?.totalRub || 0;
  const effectiveSharedTotal =
    items.length > 0
      ? sharedSumFromItems
      : Math.max(0, roundMoney((qrParsed?.totalRub || 0) - personalDeduct));
  const partnerDebt = roundMoney(effectiveSharedTotal / 2);

  const memberName = (id: MemberId) => household.profiles[id]?.name || id;
  const partner = getPartner(paidBy);

  const handleSave = async () => {
    if (partnerDebt <= 0) return;
    setSaving(true);
    try {
      const sharedCount = items.filter((i) => i.shared).length;
      const receiptSummary =
        items.length > 0
          ? `${sharedCount} из ${items.length} позиций общие (${formatRub(effectiveSharedTotal)})`
          : personalDeduct > 0
          ? `Из чека ${formatRub(effectiveTotal)} вычтено личного ${formatRub(personalDeduct)}`
          : `Чек ФНС 50/50 от ${formatRub(effectiveTotal)}`;

      await onSaveReceipt({
        title: storeTitle.trim() || 'Продукты по чеку',
        paidBy,
        amount: partnerDebt,
        totalCheckAmount: effectiveTotal,
        receiptSummary,
        receiptItems: items.slice(0, 150),
        note: qrParsed ? `ФН ${qrParsed.fn} · ФД ${qrParsed.fd}` : '',
      });
      setItems([]);
      setQrParsed(null);
      setPasteText('');
      setPersonalDeductionStr('');
      setStatusMsg('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog open={open} onClose={onClose} title="Сканер чека ФНС">
      <div className="form-stack">
        <div className="segmented" role="radiogroup" aria-label="Способ загрузки чека">
          <label className="segmented-option">
            <input
              type="radio"
              name="qr-mode"
              className="visually-hidden"
              checked={inputTab === 'scan'}
              onChange={() => setInputTab('scan')}
            />
            Камера / фото QR
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="qr-mode"
              className="visually-hidden"
              checked={inputTab === 'paste'}
              onChange={() => {
                stopCamera();
                setInputTab('paste');
              }}
            />
            Текст или JSON чека
          </label>
        </div>

        {inputTab === 'scan' ? (
          <>
            {cameraActive && (
              <div className="scanner-box">
                <video ref={videoRef} className="scanner-video" playsInline muted />
                <div className="scanner-reticle" aria-hidden="true" />
              </div>
            )}
            <div className="field-grid-2">
              <button type="button" className="btn btn-primary" onClick={startNativeOrBrowserScan}>
                {canUseNativeTgQrScanner() ? (
                  <>
                    <QrCode size={18} aria-hidden="true" />
                    Сканер Telegram
                  </>
                ) : (
                  <>
                    <Camera size={18} aria-hidden="true" />
                    {cameraActive ? 'Перезапустить' : 'Открыть камеру'}
                  </>
                )}
              </button>
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <Upload size={18} aria-hidden="true" />
                Фото / JSON
                <input
                  type="file"
                  accept="image/*,.json,application/json"
                  capture="environment"
                  className="visually-hidden"
                  onChange={handlePhotoUpload}
                />
              </label>
            </div>
          </>
        ) : (
          <div className="form-stack">
            <div className="field">
              <label htmlFor="receipt-paste">Вставьте текст чека из банка/ОФД, JSON из ФНС или строку QR</label>
              <textarea
                id="receipt-paste"
                placeholder={'Молоко 3.2% 119.90\nСыр пармезан 420\nПеченье личное 189'}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={handleParsePasted}>
              <FileJson size={18} aria-hidden="true" />
              Разобрать позиции
            </button>
          </div>
        )}

        {(statusMsg || loadingApi) && (
          <p className="field-hint" role="status" aria-live="polite">
            {loadingApi ? 'Запрашиваем список товаров по QR чека…' : statusMsg}
          </p>
        )}

        {/* Itemized checkboxes when available */}
        {items.length > 0 && (
          <div>
            <p className="body-text" style={{ fontWeight: 600, marginBottom: 6 }}>
              Снимите галочки с личных покупок:
            </p>
            <div role="group" aria-label="Список товаров в чеке">
              {items.map((item, idx) => (
                <label
                  key={`${item.name}-${idx}`}
                  className={`receipt-item-row ${item.shared ? '' : 'excluded'}`}
                >
                  <input
                    type="checkbox"
                    checked={item.shared}
                    onChange={() => toggleItem(idx)}
                  />
                  <span className="row-main">
                    <span className="row-title">{item.name}</span>
                    {item.qty !== 1 && (
                      <span className="row-sub tabular">
                        {item.qty} × {formatRub(item.price)}
                      </span>
                    )}
                  </span>
                  <span className="amount-val tabular">{formatRub(item.sum)}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Fast personal deduction when QR gave exact total without itemized API */}
        {qrParsed && items.length === 0 && (
          <div className="field">
            <label htmlFor="qr-personal">
              Личные покупки в этом чеке (вычтем из {formatRub(qrParsed.totalRub)}, остальное 50/50)
            </label>
            <input
              id="qr-personal"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={personalDeductionStr}
              onChange={(e) => setPersonalDeductionStr(e.target.value)}
            />
          </div>
        )}

        {(items.length > 0 || qrParsed) && (
          <>
            <div className="field-grid-2">
              <div className="field">
                <label htmlFor="qr-store">Название</label>
                <input
                  id="qr-store"
                  type="text"
                  value={storeTitle}
                  onChange={(e) => setStoreTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="qr-payer">Кто оплатил чек</label>
                <select
                  id="qr-payer"
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value as MemberId)}
                >
                  <option value="zhenya">{memberName('zhenya')}</option>
                  <option value="alisa">{memberName('alisa')}</option>
                </select>
              </div>
            </div>

            <div className="transfer-summary">
              <span className="muted-text">
                Общие покупки: <strong className="tabular">{formatRub(effectiveSharedTotal)}</strong> (из {formatRub(effectiveTotal)})
              </span>
              <span className="body-text">
                Долг {memberName(partner)} (50%):{' '}
                <strong className="tabular">{formatRub(partnerDebt)}</strong>
              </span>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || partnerDebt <= 0}
              onClick={handleSave}
            >
              {saving ? 'Записываем…' : `Записать ${formatRub(partnerDebt)} на ${memberName(partner)}`}
            </button>
          </>
        )}
      </div>
    </AppDialog>
  );
}
