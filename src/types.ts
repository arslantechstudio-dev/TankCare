import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'ur';

export type TankType = 'overhead' | 'underground' | 'both';

export type OrderStatus =
  | 'requested'
  | 'quoted'
  | 'accepted'
  | 'declined'
  | 'on_the_way'
  | 'completed';

export type SlotId = string;

export type SlotLockKind = 'booked' | 'blocked';

export const ADMIN_EMAIL = 'arslanhyder028@gmail.com';
export const WHATSAPP_NUMBER = '923035378343';
export const LIVE_APP_URL = 'https://arslantechstudio-dev.github.io/TankCare/';
export type ReminderIntervalMonths = 3 | 6;

// Synced directly from firebase-blueprint.json
export const FIELD_LIMITS = {
  customerNameMin: 2,
  customerNameMax: 100,
  phoneMin: 7,
  phoneMax: 24,
  phonePattern: /^[0-9+\-\s()]{7,24}$/,
  sectorMax: 80,
  blockMax: 60,
  houseAddressMin: 3,
  houseAddressMax: 240,
  tankSizeMax: 60,
  tankCountMin: 1,
  tankCountMax: 10,
  notesMax: 500,
  adminNoteMax: 400,
  photoUrlMax: 500,
  mapUrlMax: 500,
  ratingCommentMax: 300,
  reasonMax: 120,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  slotIdPattern: /^[0-9]{4}_[0-9]{4}$/,
  quoteMax: 500000,
  maxSlotsPerGroup: 12,
  maxBlockedDates: 120,
  maxSectors: 50,
} as const;

export interface TimeSlotDef {
  id: SlotId;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  labelEn: string;
  labelUr: string;
  shortEn?: string;
  shortUr?: string;
}

export interface SectorItem {
  name: string;
  comingSoon?: boolean;
}

export interface ScheduleSettings {
  notAvailableTodayDate: string; // '' or YYYY-MM-DD in Asia/Karachi
  blockedDates: string[]; // array of YYYY-MM-DD
  satThuSlots: TimeSlotDef[];
  fridaySlots: TimeSlotDef[];
  sectors?: SectorItem[];
  updatedAt?: Timestamp | null;
}

export interface OrderRecord {
  id: string;
  customerUid: string;
  customerEmail: string;
  customerName: string;
  phone: string;
  sector: string;
  block: string;
  houseAddress: string;
  mapLocationUrl?: string;
  tankType: TankType;
  tankSize: string;
  tankCount: number;
  notes: string;
  date: string;
  slotId: SlotId;
  lockId: string;
  status: OrderStatus;
  quoteAmount: number | null;
  adminNote: string;
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  hasBeforePhoto?: boolean;
  hasAfterPhoto?: boolean;
  reminderMonths?: ReminderIntervalMonths;
  rating?: number | null;
  ratingComment?: string;
  preferredLang: Language;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BookingPrefill {
  customerName: string;
  phone: string;
  sector: string;
  block: string;
  houseAddress: string;
  mapLocationUrl?: string;
  tankType: TankType;
  tankSize: string;
  tankCount: number;
}

export interface SlotLockRecord {
  id: string;
  date: string;
  slotId: SlotId;
  kind: SlotLockKind;
  orderId?: string;
  reason?: string;
  createdAt?: Timestamp | null;
}

export interface UserPreferenceRecord {
  displayName: string;
  preferredLang: Language;
  reminderMonths?: ReminderIntervalMonths;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const BAHRIA_TOWN_SECTORS = [
  'Sector A',
  'Sector B',
  'Sector C',
  'Sector D',
  'Sector E',
  'Sector F',
  'Executive Lodges',
  'Raf Block / Overseas',
  'Safari Villas',
  'Bahria Orchard Phase 1',
  'Bahria Orchard Phase 2',
  'Bahria Orchard Phase 3',
  'Bahria Orchard Phase 4',
  'Bahria Nasheman',
  'Bahria EMC',
] as const;

export const TANK_SIZE_PRESETS = [
  '500 gal',
  '1,000 gal',
  '1,500 gal',
  '2,000 gal',
  '3,000+ gal',
] as const;

const BASE_URL = import.meta.env.BASE_URL;

export const HERO_IMAGE_PATH = `${BASE_URL}src/assets/images/hero_tank_cleaning_1798194388379.jpg`;
export const OVERHEAD_IMAGE_PATH = `${BASE_URL}src/assets/images/service_overhead_tank_1798194389036.jpg`;
export const UNDERGROUND_IMAGE_PATH = `${BASE_URL}src/assets/images/service_underground_tank_1798194389360.jpg`;
export const APP_ICON_PATH = `${BASE_URL}src/assets/images/app_icon_mark_1798194388861.jpg`;
