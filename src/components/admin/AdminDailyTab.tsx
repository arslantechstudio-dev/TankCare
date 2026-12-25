import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { COPY, STATUS_LABELS, TANK_TYPE_LABELS } from '../../lib/i18n';
import {
  buildLockId,
  buildWhatsAppOrderUrl,
  formatCurrencyPKR,
  formatDateChipParts,
  formatDisplayDate,
  getKarachiTodayStr,
  getSlotsForDate,
  getUpcomingDates,
  isDateBlocked,
  isSafeHttpUrl,
} from '../../lib/schedule';
import {
  FIELD_LIMITS,
  type Language,
  type OrderRecord,
  type ScheduleSettings,
  type SlotLockRecord,
} from '../../types';

interface AdminDailyTabProps {
  lang: Language;
  orders: OrderRecord[];
  slotLocks: Record<string, SlotLockRecord>;
  scheduleSettings: ScheduleSettings;
}

export const AdminDailyTab: React.FC<AdminDailyTabProps> = ({
  lang,
  orders,
  slotLocks,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const upcomingDates = useMemo(() => getUpcomingDates(14), []);
  const todayStr = getKarachiTodayStr();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const slots = useMemo(
    () => getSlotsForDate(selectedDate, scheduleSettings),
    [selectedDate, scheduleSettings],
  );
  const dayBlockReason = isDateBlocked(selectedDate, scheduleSettings);

  const ordersByLock = useMemo(() => {
    const map: Record<string, OrderRecord> = {};
    for (const o of orders) {
      if (o.date === selectedDate && o.status !== 'declined') {
        map[o.lockId] = o;
      }
    }
    return map;
  }, [orders, selectedDate]);

  const counts = useMemo(() => {
    let booked = 0;
    let blocked = 0;
    let open = 0;
    for (const sl of slots) {
      const lock = slotLocks[buildLockId(selectedDate, sl.id)];
      if (lock?.kind === 'booked' || ordersByLock[buildLockId(selectedDate, sl.id)]) booked++;
      else if (dayBlockReason || lock?.kind === 'blocked') blocked++;
      else open++;
    }
    return { booked, blocked, open };
  }, [slots, slotLocks, selectedDate, ordersByLock, dayBlockReason]);

  const handleToggleSlot = async (slotId: string, existing?: SlotLockRecord) => {
    const lockId = buildLockId(selectedDate, slotId);
    setBusyKey(lockId);
    try {
      if (existing?.kind === 'blocked') {
        await deleteDoc(doc(db, 'slotLocks', lockId));
      } else if (!existing) {
        await setDoc(doc(db, 'slotLocks', lockId), {
          date: selectedDate,
          slotId,
          kind: 'blocked',
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `slotLocks/${lockId}`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.dailyViewTitle}</h2>
          <p className="text-xs text-[#516167]">{t.dailyViewDesc}</p>
        </div>
        <input
          type="date"
          value={selectedDate}
          onChange={(e) => {
            if (FIELD_LIMITS.datePattern.test(e.target.value)) setSelectedDate(e.target.value);
          }}
          dir="ltr"
          className="min-h-[40px] rounded-xl border border-[#DCE4E6] bg-white px-3 text-xs font-semibold tabular-nums self-start sm:self-auto"
        />
      </div>

      {/* Horizontal date strip */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {upcomingDates.map((d) => {
          const parts = formatDateChipParts(d, lang);
          const active = selectedDate === d;
          const bookedCountForDay = orders.filter(
            (o) => o.date === d && o.status !== 'declined',
          ).length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDate(d)}
              className={`flex min-w-[62px] min-h-[74px] flex-col items-center justify-center rounded-2xl px-2 py-2 transition-colors shrink-0 ${
                active
                  ? 'bg-[#0B4F5C] text-white'
                  : 'bg-white border border-[#DCE4E6] text-[#111C20] hover:bg-[#E8F2F4]'
              }`}
            >
              <span className={`text-[11px] ${active ? 'text-white/80' : 'text-[#516167]'}`}>
                {parts.weekday}
              </span>
              <span className="text-base font-bold tabular-nums leading-tight">{parts.dayNum}</span>
              <span
                className={`text-[10px] tabular-nums mt-0.5 ${
                  active
                    ? 'text-white/85'
                    : bookedCountForDay > 0
                      ? 'text-[#0B4F5C] font-semibold'
                      : 'text-[#516167]'
                }`}
              >
                {bookedCountForDay > 0 ? `${bookedCountForDay} •` : parts.month}
              </span>
            </button>
          );
        })}
      </div>

      {/* Summary bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#516167] tabular-nums border-b border-[#DCE4E6] pb-3">
        <span className="font-semibold text-[#111C20]">
          {formatDisplayDate(selectedDate, lang)}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {counts.booked} {t.dailyBookedCount}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {counts.open} {t.dailyOpenLabel}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {counts.blocked} {t.dailyBlockedCount}
        </span>
      </div>

      {dayBlockReason && (
        <p className="rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] px-4 py-3 text-xs font-semibold text-[#A62E2E]">
          {dayBlockReason === 'unavailable_today'
            ? t.notAvailableTodayBanner
            : t.dateBlockedBanner}
        </p>
      )}

      {/* Timeline rows */}
      <div className="space-y-3">
        {slots.map((slot) => {
          const lockId = buildLockId(selectedDate, slot.id);
          const lock = slotLocks[lockId];
          const order = ordersByLock[lockId];
          const isBlocked = lock?.kind === 'blocked';
          const busy = busyKey === lockId;

          return (
            <div
              key={slot.id}
              className="rounded-2xl bg-white border border-[#DCE4E6] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-sm font-bold text-[#111C20] tabular-nums">
                    {lang === 'ur' ? slot.labelUr : slot.labelEn}
                  </span>
                  <span aria-hidden="true" className="text-[#516167]">
                    ·
                  </span>
                  <span
                    className={`font-semibold ${
                      order
                        ? 'text-[#0B4F5C]'
                        : isBlocked || dayBlockReason
                          ? 'text-[#A62E2E]'
                          : 'text-[#128C4A]'
                    }`}
                  >
                    {order
                      ? STATUS_LABELS[lang][order.status]
                      : isBlocked || dayBlockReason
                        ? t.slotBlocked
                        : t.dailyOpenLabel}
                  </span>
                </div>

                {order ? (
                  <div className="text-xs text-[#516167] space-y-0.5">
                    <p className="text-sm font-semibold text-[#111C20]">
                      {order.customerName} — {order.sector}, {order.block}
                    </p>
                    <p>{order.houseAddress}</p>
                    <p className="tabular-nums">
                      {TANK_TYPE_LABELS[lang][order.tankType]} · {order.tankSize} ·{' '}
                      {order.tankCount} {order.tankCount === 1 ? t.tanksUnit : t.tanksUnitPlural}
                      {order.quoteAmount !== null
                        ? ` · ${formatCurrencyPKR(order.quoteAmount, lang)}`
                        : ''}
                    </p>
                  </div>
                ) : isBlocked && lock?.reason ? (
                  <p className="text-xs text-[#516167]">{lock.reason}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {order ? (
                  <>
                    {isSafeHttpUrl(order.mapLocationUrl) && (
                      <a
                        href={order.mapLocationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4]"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.openInMaps}</span>
                      </a>
                    )}
                    <a
                      href={`tel:${order.phone}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8]"
                      dir="ltr"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#0B4F5C]" />
                      <span className="hidden sm:inline tabular-nums">{order.phone}</span>
                    </a>
                    <a
                      href={buildWhatsAppOrderUrl(order, lang, scheduleSettings)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#128C4A]" />
                      <span>{t.openWhatsApp}</span>
                    </a>
                  </>
                ) : !dayBlockReason ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleSlot(slot.id, lock)}
                    className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isBlocked
                        ? 'bg-[#0B4F5C] text-white hover:bg-[#073842]'
                        : 'border border-[#DCE4E6] bg-white text-[#111C20] hover:bg-[#F6F8F8]'
                    }`}
                  >
                    {isBlocked ? t.unblockSlotBtn : t.blockSlotBtn}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
