import React, { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { COPY } from '../../lib/i18n';
import {
  buildLockId,
  buildSlotIdFromTimes,
  buildSlotLabels,
  DEFAULT_FRIDAY_SLOTS,
  DEFAULT_SAT_THU_SLOTS,
  formatDisplayDate,
  getKarachiTodayStr,
  getSlotsForDate,
} from '../../lib/schedule';
import {
  FIELD_LIMITS,
  type Language,
  type ScheduleSettings,
  type SlotLockRecord,
  type TimeSlotDef,
} from '../../types';

interface AdminScheduleTabProps {
  lang: Language;
  slotLocks: Record<string, SlotLockRecord>;
  scheduleSettings: ScheduleSettings;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function toTimeInput(hour: number, minute: number): string {
  if (hour === 24 && minute === 0) return '23:59';
  return `${pad2(hour)}:${pad2(minute)}`;
}

function parseTimeInput(val: string, isEnd: boolean): { hour: number; minute: number } {
  const [hStr, mStr] = val.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (isEnd && h === 23 && m === 59) return { hour: 24, minute: 0 };
  return {
    hour: Math.max(0, Math.min(23, Number.isFinite(h) ? h : 0)),
    minute: Math.max(0, Math.min(59, Number.isFinite(m) ? m : 0)),
  };
}

export const AdminScheduleTab: React.FC<AdminScheduleTabProps> = ({
  lang,
  slotLocks,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const todayStr = getKarachiTodayStr();

  // Individual slot blocking
  const [slotDate, setSlotDate] = useState(todayStr);
  const [blockReason, setBlockReason] = useState('');
  const [slotBusyKey, setSlotBusyKey] = useState<string | null>(null);

  // Full date blocking
  const [newBlockedDate, setNewBlockedDate] = useState(todayStr);
  const [dateBusy, setDateBusy] = useState(false);

  // Edit slot definitions
  const [satThuDraft, setSatThuDraft] = useState<TimeSlotDef[]>(scheduleSettings.satThuSlots);
  const [fridayDraft, setFridayDraft] = useState<TimeSlotDef[]>(scheduleSettings.fridaySlots);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleSaved, setScheduleSaved] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);

  useEffect(() => {
    setSatThuDraft(scheduleSettings.satThuSlots);
    setFridayDraft(scheduleSettings.fridaySlots);
  }, [scheduleSettings.satThuSlots, scheduleSettings.fridaySlots]);

  const slotsForDate = useMemo(
    () => getSlotsForDate(slotDate, scheduleSettings),
    [slotDate, scheduleSettings],
  );

  const persistSettings = async (next: Partial<ScheduleSettings>) => {
    const payload = {
      notAvailableTodayDate:
        next.notAvailableTodayDate ?? scheduleSettings.notAvailableTodayDate ?? '',
      blockedDates: (next.blockedDates ?? scheduleSettings.blockedDates).slice(
        0,
        FIELD_LIMITS.maxBlockedDates,
      ),
      satThuSlots: (next.satThuSlots ?? scheduleSettings.satThuSlots).slice(
        0,
        FIELD_LIMITS.maxSlotsPerGroup,
      ),
      fridaySlots: (next.fridaySlots ?? scheduleSettings.fridaySlots).slice(
        0,
        FIELD_LIMITS.maxSlotsPerGroup,
      ),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'settings', 'schedule'), payload);
  };

  const handleToggleSlotBlock = async (slotId: string, existing?: SlotLockRecord) => {
    const lockId = buildLockId(slotDate, slotId);
    setSlotBusyKey(lockId);
    try {
      if (existing?.kind === 'blocked') {
        await deleteDoc(doc(db, 'slotLocks', lockId));
      } else if (!existing) {
        const cleanReason = blockReason.trim().slice(0, FIELD_LIMITS.reasonMax);
        const payload: {
          date: string;
          slotId: string;
          kind: 'blocked';
          reason?: string;
          createdAt: ReturnType<typeof serverTimestamp>;
        } = {
          date: slotDate,
          slotId,
          kind: 'blocked',
          createdAt: serverTimestamp(),
        };
        if (cleanReason) payload.reason = cleanReason;
        await setDoc(doc(db, 'slotLocks', lockId), payload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `slotLocks/${lockId}`);
    } finally {
      setSlotBusyKey(null);
    }
  };

  const handleAddBlockedDate = async () => {
    if (!FIELD_LIMITS.datePattern.test(newBlockedDate)) return;
    if (scheduleSettings.blockedDates.includes(newBlockedDate)) return;
    setDateBusy(true);
    try {
      const next = [...scheduleSettings.blockedDates, newBlockedDate].sort();
      await persistSettings({ blockedDates: next });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setDateBusy(false);
    }
  };

  const handleRemoveBlockedDate = async (d: string) => {
    setDateBusy(true);
    try {
      const next = scheduleSettings.blockedDates.filter((item) => item !== d);
      await persistSettings({ blockedDates: next });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setDateBusy(false);
    }
  };

  const updateSlotRow = (
    group: 'satThu' | 'friday',
    index: number,
    edge: 'start' | 'end',
    timeVal: string,
  ) => {
    const updater = (list: TimeSlotDef[]) =>
      list.map((row, idx) => {
        if (idx !== index) return row;
        const parsed = parseTimeInput(timeVal, edge === 'end');
        const startHour = edge === 'start' ? parsed.hour : row.startHour;
        const startMinute = edge === 'start' ? parsed.minute : row.startMinute;
        const endHour = edge === 'end' ? parsed.hour : row.endHour;
        const endMinute = edge === 'end' ? parsed.minute : row.endMinute;
        const labels = buildSlotLabels(startHour, startMinute, endHour, endMinute);
        return {
          id: buildSlotIdFromTimes(startHour, startMinute, endHour, endMinute),
          startHour,
          startMinute,
          endHour,
          endMinute,
          labelEn: labels.labelEn,
          labelUr: labels.labelUr,
        };
      });

    if (group === 'satThu') setSatThuDraft(updater);
    else setFridayDraft(updater);
    setScheduleError(null);
  };

  const addSlotRow = (group: 'satThu' | 'friday') => {
    const labels = buildSlotLabels(12, 0, 14, 0);
    const fresh: TimeSlotDef = {
      id: buildSlotIdFromTimes(12, 0, 14, 0),
      startHour: 12,
      startMinute: 0,
      endHour: 14,
      endMinute: 0,
      labelEn: labels.labelEn,
      labelUr: labels.labelUr,
    };
    if (group === 'satThu' && satThuDraft.length < FIELD_LIMITS.maxSlotsPerGroup) {
      setSatThuDraft([...satThuDraft, fresh]);
    }
    if (group === 'friday' && fridayDraft.length < FIELD_LIMITS.maxSlotsPerGroup) {
      setFridayDraft([...fridayDraft, fresh]);
    }
  };

  const removeSlotRow = (group: 'satThu' | 'friday', index: number) => {
    if (group === 'satThu') setSatThuDraft(satThuDraft.filter((_, i) => i !== index));
    else setFridayDraft(fridayDraft.filter((_, i) => i !== index));
  };

  const handleSaveSlots = async () => {
    setScheduleError(null);
    const validateList = (list: TimeSlotDef[]) => {
      for (const s of list) {
        if (s.endHour * 60 + s.endMinute <= s.startHour * 60 + s.startMinute) {
          return false;
        }
      }
      return true;
    };
    if (!validateList(satThuDraft) || !validateList(fridayDraft)) {
      setScheduleError(t.invalidSlotTimeError);
      return;
    }

    const dedupe = (list: TimeSlotDef[]) => {
      const seen = new Set<string>();
      return list
        .filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        })
        .sort((a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute))
        .map((s) => ({
          id: s.id,
          startHour: s.startHour,
          startMinute: s.startMinute,
          endHour: s.endHour,
          endMinute: s.endMinute,
          labelEn: s.labelEn.slice(0, 60),
          labelUr: s.labelUr.slice(0, 60),
        }));
    };

    setSavingSchedule(true);
    try {
      await persistSettings({
        satThuSlots: dedupe(satThuDraft),
        fridaySlots: dedupe(fridayDraft),
      });
      setScheduleSaved(true);
      window.setTimeout(() => setScheduleSaved(false), 2500);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleResetDefaults = () => {
    setSatThuDraft(DEFAULT_SAT_THU_SLOTS);
    setFridayDraft(DEFAULT_FRIDAY_SLOTS);
    setScheduleError(null);
  };

  const renderSlotEditorGroup = (group: 'satThu' | 'friday', title: string, list: TimeSlotDef[]) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#111C20]">{title}</h3>
        <button
          type="button"
          onClick={() => addSlotRow(group)}
          disabled={list.length >= FIELD_LIMITS.maxSlotsPerGroup}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] disabled:opacity-45"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.addSlotBtn}</span>
        </button>
      </div>

      <div className="space-y-2">
        {list.map((slot, idx) => (
          <div
            key={`${group}-${idx}`}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/50 p-2.5"
          >
            <label className="flex items-center gap-1.5 text-xs text-[#516167]">
              <span>{t.startTimeLabel}</span>
              <input
                type="time"
                dir="ltr"
                value={toTimeInput(slot.startHour, slot.startMinute)}
                onChange={(e) => updateSlotRow(group, idx, 'start', e.target.value)}
                className="min-h-[36px] rounded-lg border border-[#DCE4E6] bg-white px-2 text-xs text-[#111C20] tabular-nums"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-[#516167]">
              <span>{t.endTimeLabel}</span>
              <input
                type="time"
                dir="ltr"
                value={toTimeInput(slot.endHour, slot.endMinute)}
                onChange={(e) => updateSlotRow(group, idx, 'end', e.target.value)}
                className="min-h-[36px] rounded-lg border border-[#DCE4E6] bg-white px-2 text-xs text-[#111C20] tabular-nums"
              />
            </label>
            <span className="flex-1 text-xs font-medium text-[#111C20] truncate tabular-nums px-1">
              {lang === 'ur' ? slot.labelUr : slot.labelEn}
            </span>
            <button
              type="button"
              onClick={() => removeSlotRow(group, idx)}
              aria-label={t.removeSlotBtn}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A62E2E] hover:bg-white transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Block full dates & individual slots */}
      <div className="lg:col-span-5 space-y-6">
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#111C20]">
              {t.blockFullDatesTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[#516167]">{t.blockFullDatesDesc}</p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              min={todayStr}
              value={newBlockedDate}
              onChange={(e) => {
                if (FIELD_LIMITS.datePattern.test(e.target.value)) setNewBlockedDate(e.target.value);
              }}
              dir="ltr"
              className="min-h-[42px] flex-1 rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs tabular-nums"
            />
            <button
              type="button"
              disabled={dateBusy || scheduleSettings.blockedDates.includes(newBlockedDate)}
              onClick={() => void handleAddBlockedDate()}
              className="min-h-[42px] rounded-xl bg-[#0B4F5C] px-4 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-50 whitespace-nowrap"
            >
              {t.addBlockedDateBtn}
            </button>
          </div>

          {scheduleSettings.blockedDates.length === 0 ? (
            <p className="text-xs text-[#516167]">{t.noBlockedDates}</p>
          ) : (
            <div className="divide-y divide-[#DCE4E6]">
              {scheduleSettings.blockedDates.map((d) => (
                <div key={d} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <span className="font-semibold text-[#111C20] tabular-nums">
                    {formatDisplayDate(d, lang)}
                  </span>
                  <button
                    type="button"
                    disabled={dateBusy}
                    onClick={() => void handleRemoveBlockedDate(d)}
                    className="min-h-[34px] rounded-lg border border-[#DCE4E6] px-3 font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4]"
                  >
                    {t.removeBlockedDateBtn}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#111C20]">
              {t.slotManagementTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[#516167]">{t.slotManagementDesc}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="date"
              min={todayStr}
              value={slotDate}
              onChange={(e) => {
                if (FIELD_LIMITS.datePattern.test(e.target.value)) setSlotDate(e.target.value);
              }}
              dir="ltr"
              className="min-h-[42px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs tabular-nums"
            />
            <input
              type="text"
              maxLength={FIELD_LIMITS.reasonMax}
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              placeholder={t.blockReasonPlaceholder}
              className="min-h-[42px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs"
            />
          </div>

          <div className="space-y-2">
            {slotsForDate.map((slot) => {
              const lockId = buildLockId(slotDate, slot.id);
              const lock = slotLocks[lockId];
              const isBooked = lock?.kind === 'booked';
              const isBlocked = lock?.kind === 'blocked';
              return (
                <div
                  key={slot.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE4E6] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#111C20] tabular-nums">
                      {lang === 'ur' ? slot.labelUr : slot.labelEn}
                    </p>
                    <p className="text-[#516167]">
                      {isBooked
                        ? t.bookedCannotToggle
                        : isBlocked
                          ? `${t.slotBlocked}${lock.reason ? ` · ${lock.reason}` : ''}`
                          : t.slotAvailable}
                    </p>
                  </div>
                  {!isBooked && (
                    <button
                      type="button"
                      disabled={slotBusyKey === lockId}
                      onClick={() => void handleToggleSlotBlock(slot.id, lock)}
                      className={`min-h-[36px] rounded-lg px-3 font-semibold whitespace-nowrap ${
                        isBlocked
                          ? 'bg-[#0B4F5C] text-white'
                          : 'border border-[#DCE4E6] bg-white text-[#111C20] hover:bg-[#F6F8F8]'
                      }`}
                    >
                      {isBlocked ? t.unblockSlotBtn : t.blockSlotBtn}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Edit daily slot schedule */}
      <div className="lg:col-span-7 rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.editSlotsTitle}</h2>
            <p className="mt-0.5 text-xs text-[#516167]">{t.editSlotsDesc}</p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#516167] hover:text-[#111C20]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.resetScheduleBtn}</span>
          </button>
        </div>

        {renderSlotEditorGroup('satThu', t.editSatThuHeading, satThuDraft)}

        <div className="border-t border-[#DCE4E6] pt-6">
          {renderSlotEditorGroup('friday', t.editFriHeading, fridayDraft)}
        </div>

        {scheduleError && (
          <p className="text-xs font-semibold text-[#A62E2E]">{scheduleError}</p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={savingSchedule}
            onClick={() => void handleSaveSlots()}
            className="min-h-[44px] rounded-xl bg-[#0B4F5C] px-6 text-sm font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors"
          >
            {t.saveScheduleBtn}
          </button>
          {scheduleSaved && (
            <span className="text-xs font-semibold text-[#128C4A]">{t.scheduleSaved}</span>
          )}
        </div>
      </div>
    </div>
  );
};
