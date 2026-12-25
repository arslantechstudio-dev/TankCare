import {
  BAHRIA_TOWN_SECTORS,
  LIVE_APP_URL,
  WHATSAPP_NUMBER,
  type Language,
  type OrderRecord,
  type ReminderIntervalMonths,
  type ScheduleSettings,
  type SectorItem,
  type SlotId,
  type TimeSlotDef,
} from '../types';

export const DEFAULT_SAT_THU_SLOTS: TimeSlotDef[] = [
  {
    id: '0600_0800',
    startHour: 6,
    startMinute: 0,
    endHour: 8,
    endMinute: 0,
    labelEn: '6:00 AM – 8:00 AM',
    labelUr: 'صبح 6:00 – 8:00',
    shortEn: '6–8 AM',
    shortUr: '6–8 صبح',
  },
  {
    id: '0800_1000',
    startHour: 8,
    startMinute: 0,
    endHour: 10,
    endMinute: 0,
    labelEn: '8:00 AM – 10:00 AM',
    labelUr: 'صبح 8:00 – 10:00',
    shortEn: '8–10 AM',
    shortUr: '8–10 صبح',
  },
  {
    id: '2130_2400',
    startHour: 21,
    startMinute: 30,
    endHour: 24,
    endMinute: 0,
    labelEn: '9:30 PM – 12:00 AM',
    labelUr: 'رات 9:30 – 12:00',
    shortEn: '9:30 PM–12 AM',
    shortUr: '9:30–12 رات',
  },
];

export const DEFAULT_FRIDAY_SLOTS: TimeSlotDef[] = [
  {
    id: '0600_0800',
    startHour: 6,
    startMinute: 0,
    endHour: 8,
    endMinute: 0,
    labelEn: '6:00 AM – 8:00 AM',
    labelUr: 'صبح 6:00 – 8:00',
    shortEn: '6–8 AM',
    shortUr: '6–8 صبح',
  },
  {
    id: '0800_1000',
    startHour: 8,
    startMinute: 0,
    endHour: 10,
    endMinute: 0,
    labelEn: '8:00 AM – 10:00 AM',
    labelUr: 'صبح 8:00 – 10:00',
    shortEn: '8–10 AM',
    shortUr: '8–10 صبح',
  },
  {
    id: '1000_1200',
    startHour: 10,
    startMinute: 0,
    endHour: 12,
    endMinute: 0,
    labelEn: '10:00 AM – 12:00 PM',
    labelUr: 'صبح 10:00 – دوپہر 12:00',
    shortEn: '10 AM–12 PM',
    shortUr: '10–12 دوپہر',
  },
  {
    id: '1430_1630',
    startHour: 14,
    startMinute: 30,
    endHour: 16,
    endMinute: 30,
    labelEn: '2:30 PM – 4:30 PM',
    labelUr: 'دوپہر 2:30 – شام 4:30',
    shortEn: '2:30–4:30 PM',
    shortUr: '2:30–4:30 دوپہر',
  },
  {
    id: '1630_1830',
    startHour: 16,
    startMinute: 30,
    endHour: 18,
    endMinute: 30,
    labelEn: '4:30 PM – 6:30 PM',
    labelUr: 'شام 4:30 – 6:30',
    shortEn: '4:30–6:30 PM',
    shortUr: '4:30–6:30 شام',
  },
  {
    id: '1830_2030',
    startHour: 18,
    startMinute: 30,
    endHour: 20,
    endMinute: 30,
    labelEn: '6:30 PM – 8:30 PM',
    labelUr: 'شام 6:30 – رات 8:30',
    shortEn: '6:30–8:30 PM',
    shortUr: '6:30–8:30 شام',
  },
  {
    id: '2130_2400',
    startHour: 21,
    startMinute: 30,
    endHour: 24,
    endMinute: 0,
    labelEn: '9:30 PM – 12:00 AM',
    labelUr: 'رات 9:30 – 12:00',
    shortEn: '9:30 PM–12 AM',
    shortUr: '9:30–12 رات',
  },
];

export const DEFAULT_SECTORS: SectorItem[] = BAHRIA_TOWN_SECTORS.map((name) => ({
  name,
  comingSoon: false,
}));

export function getEffectiveSectors(settings?: ScheduleSettings): SectorItem[] {
  if (Array.isArray(settings?.sectors) && settings.sectors.length > 0) {
    return settings.sectors;
  }
  return DEFAULT_SECTORS;
}

export const DEFAULT_SCHEDULE_SETTINGS: ScheduleSettings = {
  notAvailableTodayDate: '',
  blockedDates: [],
  satThuSlots: DEFAULT_SAT_THU_SLOTS,
  fridaySlots: DEFAULT_FRIDAY_SLOTS,
  sectors: DEFAULT_SECTORS,
};

// Pakistan Standard Time (Asia/Karachi) is permanently UTC+05:00 with no DST
export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
export const MIN_ADVANCE_MS = 3 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateStr(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function getKarachiTodayStr(nowMs: number = Date.now()): string {
  const shifted = new Date(nowMs + PKT_OFFSET_MS);
  return formatDateStr(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function getKarachiClockText(nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(nowMs));
}

export function getDayOfWeekForDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 5 = Friday
}

export function isFridayDate(dateStr: string): boolean {
  return getDayOfWeekForDateStr(dateStr) === 5;
}

export function buildSlotIdFromTimes(
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number,
): SlotId {
  return `${pad2(startHour)}${pad2(startMinute)}_${pad2(endHour)}${pad2(endMinute)}`;
}

export function formatTime12h(hour: number, minute: number, lang: Language): string {
  const hNorm = hour === 24 ? 0 : hour;
  const isPm = hNorm >= 12 && hour !== 24;
  const displayH = hNorm % 12 === 0 ? 12 : hNorm % 12;
  const minStr = pad2(minute);
  if (lang === 'ur') {
    const period =
      hour === 24 || hNorm < 5
        ? 'رات'
        : hNorm < 12
          ? 'صبح'
          : hNorm < 17
            ? 'دوپہر'
            : hNorm < 20
              ? 'شام'
              : 'رات';
    return `${period} ${displayH}:${minStr}`;
  }
  return `${displayH}:${minStr} ${isPm ? 'PM' : 'AM'}`;
}

export function buildSlotLabels(
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number,
): { labelEn: string; labelUr: string } {
  return {
    labelEn: `${formatTime12h(startHour, startMinute, 'en')} – ${formatTime12h(endHour, endMinute, 'en')}`,
    labelUr: `${formatTime12h(startHour, startMinute, 'ur')} – ${formatTime12h(endHour, endMinute, 'ur')}`,
  };
}

export function getSlotsForDate(
  dateStr: string,
  settings: ScheduleSettings = DEFAULT_SCHEDULE_SETTINGS,
): TimeSlotDef[] {
  const list = isFridayDate(dateStr) ? settings.fridaySlots : settings.satThuSlots;
  return [...list].sort(
    (a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute),
  );
}

export function isNotAvailableToday(
  settings: ScheduleSettings,
  nowMs: number = Date.now(),
): boolean {
  return settings.notAvailableTodayDate === getKarachiTodayStr(nowMs);
}

export function isDateBlocked(
  dateStr: string,
  settings: ScheduleSettings,
  nowMs: number = Date.now(),
): 'unavailable_today' | 'blocked_date' | null {
  if (dateStr === getKarachiTodayStr(nowMs) && isNotAvailableToday(settings, nowMs)) {
    return 'unavailable_today';
  }
  if (settings.blockedDates.includes(dateStr)) {
    return 'blocked_date';
  }
  return null;
}

export function parseSlotIdToFallbackLabel(slotId: SlotId, lang: Language): string {
  const m = /^([0-9]{2})([0-9]{2})_([0-9]{2})([0-9]{2})$/.exec(slotId);
  if (!m) return slotId;
  const sh = Number(m[1]);
  const sm = Number(m[2]);
  const eh = Number(m[3]);
  const em = Number(m[4]);
  const labels = buildSlotLabels(sh, sm, eh, em);
  return lang === 'ur' ? labels.labelUr : labels.labelEn;
}

export function getKarachiSlotStartMs(dateStr: string, slot: TimeSlotDef): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d, slot.startHour, slot.startMinute, 0) - PKT_OFFSET_MS;
}

export function isSlotTooSoon(
  dateStr: string,
  slot: TimeSlotDef,
  nowMs: number = Date.now(),
): boolean {
  return getKarachiSlotStartMs(dateStr, slot) < nowMs + MIN_ADVANCE_MS;
}

export function buildLockId(dateStr: string, slotId: SlotId): string {
  return `${dateStr}__${slotId}`;
}

export function getUpcomingDates(count: number = 14, nowMs: number = Date.now()): string[] {
  const shifted = new Date(nowMs + PKT_OFFSET_MS);
  const baseUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(baseUtc + i * 24 * 60 * 60 * 1000);
    list.push(formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()));
  }
  return list;
}

const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_UR = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_UR = [
  'جنوری',
  'فروری',
  'مارچ',
  'اپریل',
  'مئی',
  'جون',
  'جولائی',
  'اگست',
  'ستمبر',
  'اکتوبر',
  'نومبر',
  'دسمبر',
];

export function formatDateChipParts(dateStr: string, lang: Language) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return {
    dayNum: String(d),
    weekday: lang === 'ur' ? WEEKDAY_UR[dow] : WEEKDAY_EN[dow],
    month: lang === 'ur' ? MONTH_UR[m - 1] : MONTH_EN[m - 1],
    isFriday: dow === 5,
  };
}

export function formatDisplayDate(dateStr: string, lang: Language): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (lang === 'ur') {
    return `${WEEKDAY_UR[dow]}، ${d} ${MONTH_UR[m - 1]} ${y}`;
  }
  return `${WEEKDAY_EN[dow]}, ${d} ${MONTH_EN[m - 1]} ${y}`;
}

export function formatMonthLabel(monthKey: string, lang: Language): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${lang === 'ur' ? MONTH_UR[mIdx] : MONTH_EN[mIdx]} ${yStr}`;
}

export function formatSlotLabel(
  slotId: SlotId,
  lang: Language,
  settings: ScheduleSettings = DEFAULT_SCHEDULE_SETTINGS,
): string {
  const found =
    settings.satThuSlots.find((s) => s.id === slotId) ||
    settings.fridaySlots.find((s) => s.id === slotId) ||
    DEFAULT_FRIDAY_SLOTS.find((s) => s.id === slotId);
  if (found) {
    return lang === 'ur' ? found.labelUr : found.labelEn;
  }
  return parseSlotIdToFallbackLabel(slotId, lang);
}

export function formatCurrencyPKR(amount: number, lang: Language): string {
  const formatted = new Intl.NumberFormat('en-PK').format(amount);
  return lang === 'ur' ? `روپے ${formatted}` : `PKR ${formatted}`;
}

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractSafeMapUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/https?:\/\/[^\s]+/i);
  const candidate = (match ? match[0] : trimmed).replace(/[),.;]+$/, '');
  return isSafeHttpUrl(candidate) ? candidate.slice(0, 500) : '';
}

export function buildWhatsAppOrderUrl(
  order: Pick<
    OrderRecord,
    | 'id'
    | 'customerName'
    | 'phone'
    | 'sector'
    | 'block'
    | 'houseAddress'
    | 'mapLocationUrl'
    | 'tankType'
    | 'tankSize'
    | 'tankCount'
    | 'notes'
    | 'date'
    | 'slotId'
    | 'status'
    | 'quoteAmount'
  >,
  lang: Language,
  settings: ScheduleSettings = DEFAULT_SCHEDULE_SETTINGS,
): string {
  const tankLabelEn =
    order.tankType === 'overhead'
      ? 'Overhead'
      : order.tankType === 'underground'
        ? 'Underground'
        : 'Overhead & Underground';
  const tankLabelUr =
    order.tankType === 'overhead'
      ? 'اوور ہیڈ (چھت کا ٹینک)'
      : order.tankType === 'underground'
        ? 'انڈر گراؤنڈ ٹینک'
        : 'اوور ہیڈ اور انڈر گراؤنڈ دونوں';

  const shortRef = order.id.slice(0, 8).toUpperCase();
  const lines =
    lang === 'ur'
      ? [
          `السلام علیکم ٹینک کیئر (بحریہ ٹاؤن لاہور)،`,
          `میری بکنگ کی تفصیلات:`,
          `آرڈر نمبر: #${shortRef}`,
          `نام: ${order.customerName}`,
          `فون: ${order.phone}`,
          `سیکٹر / بلاک: ${order.sector}، بلاک ${order.block}`,
          `پتہ: ${order.houseAddress}`,
          isSafeHttpUrl(order.mapLocationUrl) ? `گوگل میپ لوکیشن: ${order.mapLocationUrl}` : '',
          `ٹینک کی قسم: ${tankLabelUr}`,
          `سائز: ${order.tankSize}`,
          `تعداد: ${order.tankCount}`,
          `تاریخ: ${formatDisplayDate(order.date, 'ur')}`,
          `وقت: ${formatSlotLabel(order.slotId, 'ur', settings)} (PKT)`,
          order.quoteAmount ? `کوٹ کی گئی قیمت: روپے ${order.quoteAmount}` : `قیمت: کوٹیشن درکار ہے`,
          order.notes ? `نوٹس: ${order.notes}` : '',
        ]
      : [
          `Assalam-o-Alaikum TankCare (Bahria Town Lahore),`,
          `Here are my water tank cleaning order details:`,
          `Order Ref: #${shortRef}`,
          `Name: ${order.customerName}`,
          `Phone: ${order.phone}`,
          `Area: ${order.sector}, Block ${order.block}`,
          `Address: ${order.houseAddress}`,
          isSafeHttpUrl(order.mapLocationUrl) ? `Google Maps: ${order.mapLocationUrl}` : '',
          `Tank Type: ${tankLabelEn}`,
          `Size: ${order.tankSize}`,
          `Number of Tanks: ${order.tankCount}`,
          `Date: ${formatDisplayDate(order.date, 'en')}`,
          `Slot: ${formatSlotLabel(order.slotId, 'en', settings)} (Asia/Karachi)`,
          order.quoteAmount
            ? `Quoted Price: PKR ${order.quoteAmount}`
            : `Price: Awaiting custom quote`,
          order.notes ? `Notes: ${order.notes}` : '',
        ];

  const text = lines.filter(Boolean).join('\n');
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

// -----------------------------------------------------------------------------
// Tank Cleaning History & 3 / 6 Month Reminder Helpers
// -----------------------------------------------------------------------------

export function addMonthsToDateStr(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonthIndex = (m - 1) + months;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const safeDay = Math.min(d, daysInTargetMonth);
  return formatDateStr(targetYear, targetMonth + 1, safeDay);
}

function dateStrToUtcDayMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDaysBetweenDateStr(fromDateStr: string, toDateStr: string): number {
  return Math.round((dateStrToUtcDayMs(toDateStr) - dateStrToUtcDayMs(fromDateStr)) / 86400000);
}

export type ReminderStatus = 'overdue' | 'due_soon' | 'on_track';

export interface CleaningReminderSummary {
  lastOrder: OrderRecord;
  lastCleanedDate: string;
  completedOrders: OrderRecord[];
  intervalMonths: ReminderIntervalMonths;
  nextDueDate: string;
  daysRemaining: number;
  daysSince: number;
  status: ReminderStatus;
}

export function buildCleaningReminderSummary(
  orders: OrderRecord[],
  preferredMonths?: ReminderIntervalMonths,
  nowMs: number = Date.now(),
): CleaningReminderSummary | null {
  const completedOrders = orders
    .filter((o) => o.status === 'completed')
    .sort((a, b) => b.date.localeCompare(a.date));

  if (completedOrders.length === 0) return null;

  const lastOrder = completedOrders[0];
  const lastCleanedDate = lastOrder.date;
  const intervalMonths: ReminderIntervalMonths =
    preferredMonths === 3 || preferredMonths === 6
      ? preferredMonths
      : lastOrder.reminderMonths === 6
        ? 6
        : 3;

  const todayStr = getKarachiTodayStr(nowMs);
  const nextDueDate = addMonthsToDateStr(lastCleanedDate, intervalMonths);
  const daysRemaining = diffDaysBetweenDateStr(todayStr, nextDueDate);
  const daysSince = Math.max(0, diffDaysBetweenDateStr(lastCleanedDate, todayStr));

  const status: ReminderStatus =
    daysRemaining < 0 ? 'overdue' : daysRemaining <= 14 ? 'due_soon' : 'on_track';

  return {
    lastOrder,
    lastCleanedDate,
    completedOrders,
    intervalMonths,
    nextDueDate,
    daysRemaining,
    daysSince,
    status,
  };
}

export function formatPhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('3')) return `92${digits}`;
  return digits;
}

export function buildWhatsAppReminderUrl(
  customerName: string,
  phone: string,
  lastCleanedDate: string,
  nextDueDate: string,
  intervalMonths: ReminderIntervalMonths,
  lang: Language,
): string {
  const waPhone = formatPhoneForWhatsApp(phone);
  if (!waPhone) return '';
  const text =
    lang === 'ur'
      ? [
          `السلام علیکم ${customerName}،`,
          `ٹینک کیئر (بحریہ ٹاؤن لاہور) کی طرف سے یاد دہانی: آپ کے واٹر ٹینک کی آخری صفائی ${formatDisplayDate(lastCleanedDate, 'ur')} کو ہوئی تھی (${intervalMonths} ماہ کا شیڈول)۔`,
          `صاف اور صحت مند پانی کے لیے اگلی صفائی کی متوقع تاریخ: ${formatDisplayDate(nextDueDate, 'ur')}۔`,
          `دوبارہ بکنگ کے لیے یہاں کلک کریں: ${LIVE_APP_URL}`,
        ].join('\n')
      : [
          `Assalam-o-Alaikum ${customerName},`,
          `Reminder from TankCare (Bahria Town Lahore): your water tank was last cleaned on ${formatDisplayDate(lastCleanedDate, 'en')} (${intervalMonths}-month cycle).`,
          `Your next recommended cleaning date is ${formatDisplayDate(nextDueDate, 'en')}.`,
          `Book again easily here: ${LIVE_APP_URL}`,
        ].join('\n');

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function downloadReminderIcs(
  lastCleanedDate: string,
  nextDueDate: string,
  intervalMonths: ReminderIntervalMonths,
  lang: Language,
  areaLabel: string,
): void {
  const dtStart = nextDueDate.replace(/-/g, '');
  const nextDayStr = (() => {
    const [y, m, d] = nextDueDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()).replace(
      /-/g,
      '',
    );
  })();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const summary =
    lang === 'ur'
      ? 'TankCare - واٹر ٹینک صفائی کا وقت'
      : 'TankCare - Water Tank Cleaning Due';
  const description =
    lang === 'ur'
      ? `آخری صفائی: ${lastCleanedDate} (${intervalMonths} ماہ بعد یاد دہانی)۔ مقام: ${areaLabel}۔ بکنگ: ${LIVE_APP_URL}`
      : `Last cleaned: ${lastCleanedDate} (${intervalMonths}-month reminder). Area: ${areaLabel}. Book again: ${LIVE_APP_URL}`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TankCare//Bahria Town Lahore//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:tankcare-reminder-${dtStart}-${intervalMonths}m@tankcare`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${nextDayStr}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tankcare-reminder-${nextDueDate}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
