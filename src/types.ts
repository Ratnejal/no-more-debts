export type MemberId = 'zhenya' | 'alisa';

export interface ProfileInfo {
  id: MemberId;
  name: string;
  username: string;
  phone: string;
  bank: string;
  sendingBank: string;
  paymentLink?: string;
}

export type AvatarsMap = Record<MemberId, string>;

export interface ApartmentInfo {
  address: string;
  entrance: string;
  floor: string;
  flat: string;
  landlordName: string;
  contractDate: string; // YYYY-MM-DD
  billingDay: number;
}

export interface DepositConfig {
  totalTarget: number;
  paidTotal: number;
  owedBy: MemberId;
  owedTo: MemberId;
  targetMonths: number;
}

export interface TariffConfig {
  rentTotal: number;
  mtsZhenyaFull: number;
  mtsZhenyaPromo: number;
  mtsBaseFull: number;
  mtsBasePromo: number;
  routerRent: number;
  setupFee: number;
  setupFeeDate: string;
  promoMonths: number;
}

export interface AppSettings {
  foodModeEnabled: boolean;
  hasReceiptToken: boolean;
}

export interface HouseholdConfig {
  apartment: ApartmentInfo;
  profiles: Record<MemberId, ProfileInfo>;
  deposit: DepositConfig;
  tariff: TariffConfig;
  settings: AppSettings;
  updatedAt: string;
  updatedBy: MemberId;
}

export interface RentDeduction {
  id: string;
  reason: string;
  amount: number;
  paidBy: MemberId;
}

export interface MonthRecord {
  monthKey: string; // YYYY-MM
  monthIndex: number; // 1 = first month (promo + setup), 2 = promo, >=3 = standard
  rentTotal: number;
  rentPaidBy: MemberId;
  rentActive: boolean;
  rentSettled: boolean;
  rentDeductions?: RentDeduction[];
  utilitiesTotal: number;
  utilitiesPaidBy: MemberId;
  utilitiesSettled: boolean;
  utilitiesNote: string;
  internetPaidBy: MemberId;
  internetActive: boolean;
  internetSettled: boolean;
  internetCustomTotal: number; // 0 = use tariff formula
  internetCustomBase: number; // 0 = use tariff formula
  updatedAt: string;
  updatedBy: MemberId;
}

export interface ReceiptItem {
  name: string;
  qty: number;
  price: number;
  sum: number;
  shared: boolean;
}

export type EntryType = 'debt' | 'payment' | 'deposit_payment' | 'food';
export type SplitMode = 'half' | 'manual' | 'receipt' | 'transfer' | 'deposit';

export interface LedgerEntry {
  id: string;
  type: EntryType;
  title: string;
  fromUser: MemberId;
  toUser: MemberId;
  amount: number;
  totalCheckAmount: number;
  splitMode: SplitMode;
  settled: boolean;
  monthKey: string;
  receiptSummary: string;
  receiptItems: ReceiptItem[];
  createdBy: MemberId;
  createdAt: string;
  note: string;
}

export interface ParsedFnsQr {
  raw: string;
  dateTimeIso: string;
  dateLabel: string;
  totalRub: number;
  fn: string;
  fd: string;
  fp: string;
  operationType: number;
  isRefund: boolean;
}

export interface MtsBreakdown {
  monthType: 'first_promo_setup' | 'promo' | 'standard' | 'custom';
  monthTypeLabel: string;
  zhenyaTotalBill: number;
  sharedBase: number;
  mobileDiff: number;
  alisaShare: number;
  zhenyaShare: number;
  includesSetup: boolean;
  isPromo: boolean;
}

export interface OpenObligation {
  id: string;
  kind: 'rent' | 'utilities' | 'internet' | 'debt' | 'food';
  title: string;
  subtitle: string;
  fromUser: MemberId;
  toUser: MemberId;
  amount: number;
  monthKey?: string;
  entryId?: string;
}
