import React, { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Clock, MapPin, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { COPY } from '../../lib/i18n';
import {
  buildLockId,
  buildSlotIdFromTimes,
  buildSlotLabels,
  DEFAULT_FRIDAY_SLOTS,
  DEFAULT_SAT_THU_SLOTS,
  DEFAULT_SECTORS,
  formatDisplayDate,
  getEffectiveSectors,
  getKarachiTodayStr,
  getSlotsForDate,
} from '../../lib/schedule';
import {
  FIELD_LIMITS,
  type Language,
  type ScheduleSettings,
  type SectorItem,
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

  // Edit service sectors & coming soon
  const sectors = useMemo(() => getEffectiveSectors(scheduleSettings), [scheduleSettings]);
  const [newSectorName, setNewSectorName] = useState('');
  const [newSectorComingSoon, setNewSectorComingSoon] = useState(false);
  const [sectorBusy, setSectorBusy] = useState(false);
  const [sectorError, setSectorError] = useState<string | null>(null);
  const [sectorSaved, setSectorSaved] = useState(false);

  const persistSettings = async (next: Partial<ScheduleSettings>) => {
    const cleanSectors = (next.sectors ?? sectors)
      .slice(0, FIELD_LIMITS.maxSectors)
      .map((s) => ({
        name: s.name.trim().slice(0, FIELD_LIMITS.sectorMax),
        comingSoon: Boolean(s.comingSoon),
      }))
      .filter((s) => s.name.length > 0);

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
      sectors: cleanSectors,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'settings', 'schedule'), payload);
  };

  const flashSectorSaved = () => {
    setSectorSaved(true);
    window.setTimeout(() => setSectorSaved(false), 2200);
  };

  const handleAddSector = async () => {
    const clean = newSectorName.trim().slice(0, FIELD_LIMITS.sectorMax);
    if (!clean) return;
    setSectorError(null);
    if (sectors.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setSectorError(t.sectorDuplicateError);
      return;
    }
    if (sectors.length >= FIELD_LIMITS.maxSectors) return;
    setSectorBusy(true);
    try {
      const next: SectorItem[] = [
        ...sectors,
        { name: clean, comingSoon: newSectorComingSoon },
      ];
      await persistSettings({ sectors: next });
      setNewSectorName('');
      setNewSectorComingSoon(false);
      flashSectorSaved();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setSectorBusy(false);
    }
  };

  const handleToggleSectorComingSoon = async (sectorName: string) => {
    setSectorBusy(true);
    setSectorError(null);
    try {
      const next = sectors.map((s) =>
        s.name === sectorName ? { ...s, comingSoon: !s.comingSoon } : s,
      );
      await persistSettings({ sectors: next });
      flashSectorSaved();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setSectorBusy(false);
    }
  };

  const handleRemoveSector = async (sectorName: string) => {
    if (sectors.length <= 1) return;
    setSectorBusy(true);
    setSectorError(null);
    try {
      const next = sectors.filter((s) => s.name !== sectorName);
      await persistSettings({ sectors: next });
      flashSectorSaved();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setSectorBusy(false);
    }
  };

  const handleResetDefaultSectors = async () => {
    setSectorBusy(true);
    setSectorError(null);
    try {
      await persistSettings({ sectors: DEFAULT_SECTORS });
      flashSectorSaved();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setSectorBusy(false);
    }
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
    <div className="space-y-6">
      {/* Full-width Service Sectors & Coming Soon Manager */}
      <div className="rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F2F4] text-[#0B4F5C]">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.sectorsTitle}</h2>
              <p className="mt-0.5 text-xs text-[#516167]">{t.sectorsDesc}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {sectorSaved && (
              <span className="text-xs font-semibold text-[#128C4A]">{t.sectorSaved}</span>
            )}
            <button
              type="button"
              disabled={sectorBusy}
              onClick={() => void handleResetDefaultSectors()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#516167] hover:text-[#111C20] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.sectorResetBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <input
            type="text"
            maxLength={FIELD_LIMITS.sectorMax}
            value={newSectorName}
            onChange={(e) => {
              setNewSectorName(e.target.value);
              if (sectorError) setSectorError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddSector();
              }
            }}
            placeholder={t.sectorPlaceholder}
            className="min-h-[42px] flex-1 rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none"
          />
          <label className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3.5 text-xs font-semibold text-[#111C20] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={newSectorComingSoon}
              onChange={(e) => setNewSectorComingSoon(e.target.checked)}
              className="h-4 w-4 accent-[#0B4F5C]"
            />
            <span>{t.sectorComingSoonToggle}</span>
          </label>
          <button
            type="button"
            disabled={
              sectorBusy ||
              !newSectorName.trim() ||
              sectors.length >= FIELD_LIMITS.maxSectors
            }
            onClick={() => void handleAddSector()}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0B4F5C] px-4 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.sectorAddBtn}</span>
          </button>
        </div>

        {sectorError && (
          <p className="text-xs font-semibold text-[#A62E2E]">{sectorError}</p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {sectors.map((item) => {
            const isSoon = Boolean(item.comingSoon);
            return (
              <div
                key={item.name}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  isSoon
                    ? 'border-amber-200 bg-amber-50/60'
                    : 'border-[#DCE4E6] bg-[#F6F8F8]/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#111C20] truncate">{item.name}</p>
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold ${
                      isSoon ? 'text-amber-700' : 'text-[#128C4A]'
                    }`}
                  >
                    {isSoon && <Clock className="h-3 w-3" aria-hidden="true" />}
                    <span>{isSoon ? t.sectorComingSoonBadge : t.sectorActiveBadge}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={sectorBusy}
                    onClick={() => void handleToggleSectorComingSoon(item.name)}
                    className={`min-h-[30px] rounded-lg px-2 text-[10px] font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                      isSoon
                        ? 'bg-[#0B4F5C] text-white hover:bg-[#073842]'
                        : 'border border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                    }`}
                  >
                    {isSoon ? t.sectorMarkActive : t.sectorMarkComingSoon}
                  </button>
                  <button
                    type="button"
                    disabled={sectorBusy || sectors.length <= 1}
                    onClick={() => void handleRemoveSector(item.name)}
                    aria-label={t.removeSlotBtn}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A62E2E] hover:bg-white transition-colors disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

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
    </div>
  );
};
