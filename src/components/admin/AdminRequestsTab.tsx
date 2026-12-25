import React, { useMemo, useState } from 'react';
import { doc, runTransaction, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  CalendarClock,
  ExternalLink,
  ImagePlus,
  MapPin,
  MessageCircle,
  Star,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { COPY, STATUS_LABELS, TANK_TYPE_LABELS } from '../../lib/i18n';
import {
  buildLockId,
  buildWhatsAppOrderUrl,
  formatCurrencyPKR,
  formatDisplayDate,
  formatSlotLabel,
  getKarachiTodayStr,
  getSlotsForDate,
  isSafeHttpUrl,
} from '../../lib/schedule';
import {
  FIELD_LIMITS,
  type Language,
  type OrderRecord,
  type OrderStatus,
  type ScheduleSettings,
  type SlotId,
  type SlotLockRecord,
} from '../../types';

interface AdminRequestsTabProps {
  lang: Language;
  orders: OrderRecord[];
  loading: boolean;
  slotLocks: Record<string, SlotLockRecord>;
  scheduleSettings: ScheduleSettings;
}

const FILTER_OPTIONS: Array<'all' | OrderStatus> = [
  'all',
  'requested',
  'quoted',
  'accepted',
  'on_the_way',
  'completed',
  'declined',
];

const ALL_STATUSES: OrderStatus[] = [
  'requested',
  'quoted',
  'accepted',
  'on_the_way',
  'completed',
  'declined',
];

export const AdminRequestsTab: React.FC<AdminRequestsTabProps> = ({
  lang,
  orders,
  loading,
  slotLocks,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const todayStr = getKarachiTodayStr();

  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [rescheduleOrderId, setRescheduleOrderId] = useState<string | null>(null);
  const [photoEditorId, setPhotoEditorId] = useState<string | null>(null);

  const [quoteDrafts, setQuoteDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, OrderStatus>>({});
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});

  const [rescheduleDate, setRescheduleDate] = useState<string>(todayStr);
  const [rescheduleSlotId, setRescheduleSlotId] = useState<SlotId>('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const [beforeDrafts, setBeforeDrafts] = useState<Record<string, string>>({});
  const [afterDrafts, setAfterDrafts] = useState<Record<string, string>>({});
  const [photoError, setPhotoError] = useState<Record<string, string>>({});
  const [photoSavedId, setPhotoSavedId] = useState<string | null>(null);

  const filteredOrders = useMemo(
    () => (filter === 'all' ? orders : orders.filter((o) => o.status === filter)),
    [orders, filter],
  );

  const openReschedule = (order: OrderRecord) => {
    if (rescheduleOrderId === order.id) {
      setRescheduleOrderId(null);
      return;
    }
    setRescheduleOrderId(order.id);
    setRescheduleDate(order.date >= todayStr ? order.date : todayStr);
    setRescheduleSlotId('');
    setRescheduleError(null);
  };

  const handleSendQuote = async (order: OrderRecord) => {
    const raw = (quoteDrafts[order.id] ?? (order.quoteAmount !== null ? String(order.quoteAmount) : '')).trim();
    const numeric = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > FIELD_LIMITS.quoteMax) {
      setQuoteErrors((prev) => ({ ...prev, [order.id]: t.invalidQuoteError }));
      return;
    }
    setQuoteErrors((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });
    setBusyId(order.id);
    const note = (noteDrafts[order.id] ?? order.adminNote ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.adminNoteMax);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'quoted',
        quoteAmount: Math.round(numeric),
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (order: OrderRecord, nextStatus: OrderStatus) => {
    if (nextStatus === 'declined') {
      await handleRejectOrder(order);
      return;
    }
    setBusyId(order.id);
    const note = (noteDrafts[order.id] ?? order.adminNote ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.adminNoteMax);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: nextStatus,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOrder = async (order: OrderRecord) => {
    setBusyId(order.id);
    const note = (noteDrafts[order.id] ?? order.adminNote ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.adminNoteMax);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), {
        status: 'declined',
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      const existingLock = slotLocks[order.lockId];
      if (existingLock && existingLock.kind === 'booked' && existingLock.orderId === order.id) {
        batch.delete(doc(db, 'slotLocks', order.lockId));
      }
      await batch.commit();
      setConfirmRejectId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReschedule = async (order: OrderRecord) => {
    setRescheduleError(null);
    if (!FIELD_LIMITS.datePattern.test(rescheduleDate) || !FIELD_LIMITS.slotIdPattern.test(rescheduleSlotId)) {
      setRescheduleError(t.rescheduleError);
      return;
    }
    const newLockId = buildLockId(rescheduleDate, rescheduleSlotId);
    if (newLockId === order.lockId) {
      setRescheduleOrderId(null);
      return;
    }
    if (slotLocks[newLockId]) {
      setRescheduleError(t.slotTakenError);
      return;
    }

    setBusyId(order.id);
    try {
      await runTransaction(db, async (tx) => {
        const newLockRef = doc(db, 'slotLocks', newLockId);
        const oldLockRef = doc(db, 'slotLocks', order.lockId);
        const newLockSnap = await tx.get(newLockRef);
        if (newLockSnap.exists() && newLockId !== order.lockId) {
          throw new Error('SLOT_ALREADY_TAKEN');
        }
        const oldLockSnap = await tx.get(oldLockRef);
        tx.update(doc(db, 'orders', order.id), {
          date: rescheduleDate,
          slotId: rescheduleSlotId,
          lockId: newLockId,
          updatedAt: serverTimestamp(),
        });
        tx.set(newLockRef, {
          date: rescheduleDate,
          slotId: rescheduleSlotId,
          kind: 'booked',
          orderId: order.id,
          createdAt: serverTimestamp(),
        });
        if (
          oldLockSnap.exists() &&
          oldLockRef.id !== newLockRef.id &&
          oldLockSnap.data().kind === 'booked' &&
          oldLockSnap.data().orderId === order.id
        ) {
          tx.delete(oldLockRef);
        }
      });
      setRescheduleOrderId(null);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      setRescheduleError(t.slotTakenError);
      if (msg !== 'SLOT_ALREADY_TAKEN') {
        try {
          handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
        } catch {
          // Logged with context
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePhotos = async (order: OrderRecord) => {
    const beforeUrl = (beforeDrafts[order.id] ?? order.beforePhotoUrl ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.photoUrlMax);
    const afterUrl = (afterDrafts[order.id] ?? order.afterPhotoUrl ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.photoUrlMax);

    if ((beforeUrl && !isSafeHttpUrl(beforeUrl)) || (afterUrl && !isSafeHttpUrl(afterUrl))) {
      setPhotoError((prev) => ({ ...prev, [order.id]: t.invalidUrlError }));
      return;
    }

    setPhotoError((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });

    setBusyId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        beforePhotoUrl: beforeUrl,
        afterPhotoUrl: afterUrl,
        updatedAt: serverTimestamp(),
      });
      setPhotoSavedId(order.id);
      window.setTimeout(() => setPhotoSavedId(null), 2500);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = async (order: OrderRecord) => {
    setBusyId(order.id);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'orders', order.id));
      const existingLock = slotLocks[order.lockId];
      if (existingLock && existingLock.kind === 'booked' && existingLock.orderId === order.id) {
        batch.delete(doc(db, 'slotLocks', order.lockId));
      }
      await batch.commit();
      setConfirmDeleteId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const rescheduleSlots = useMemo(
    () => getSlotsForDate(rescheduleDate, scheduleSettings),
    [rescheduleDate, scheduleSettings],
  );

  return (
    <div className="space-y-5">
      {/* Status Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt;
          const count =
            opt === 'all' ? orders.length : orders.filter((o) => o.status === opt).length;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => setFilter(opt)}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                active
                  ? 'bg-[#0B4F5C] text-white'
                  : 'bg-white border border-[#DCE4E6] text-[#516167] hover:text-[#111C20]'
              }`}
            >
              {opt === 'all'
                ? t.filterAll
                : opt === 'requested'
                  ? t.filterNew
                  : STATUS_LABELS[lang][opt]}{' '}
              ({count})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
          {t.loadingOrders}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
          {t.noAdminOrders}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredOrders.map((order) => {
            const isBusy = busyId === order.id;
            const draftQuote =
              quoteDrafts[order.id] ?? (order.quoteAmount !== null ? String(order.quoteAmount) : '');
            const draftNote = noteDrafts[order.id] ?? order.adminNote ?? '';
            const selectedStatus = statusDrafts[order.id] ?? order.status;
            const waUrl = buildWhatsAppOrderUrl(order, lang, scheduleSettings);
            const beforeVal = beforeDrafts[order.id] ?? order.beforePhotoUrl ?? '';
            const afterVal = afterDrafts[order.id] ?? order.afterPhotoUrl ?? '';

            return (
              <article
                key={order.id}
                className="rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-4"
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#516167] tabular-nums">
                    #{order.id.slice(0, 8).toUpperCase()}
                  </span>
                  <span
                    className={`font-semibold ${
                      order.status === 'declined'
                        ? 'text-[#A62E2E]'
                        : order.status === 'completed'
                          ? 'text-[#128C4A]'
                          : 'text-[#0B4F5C]'
                    }`}
                  >
                    {STATUS_LABELS[lang][order.status]}
                  </span>
                </div>

                {/* Details */}
                <div>
                  <h2 className="font-heading text-lg font-bold text-[#111C20]">
                    {order.customerName}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#516167] tabular-nums">
                    <a
                      href={`tel:${order.phone}`}
                      className="font-semibold text-[#0B4F5C] hover:underline"
                      dir="ltr"
                    >
                      {order.phone}
                    </a>
                    <span aria-hidden="true">·</span>
                    <span>{formatDisplayDate(order.date, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatSlotLabel(order.slotId, lang, scheduleSettings)}</span>
                  </div>
                  <p className="mt-2 text-sm text-[#111C20]">
                    {order.sector} · {order.block} · {order.houseAddress}
                  </p>
                  {isSafeHttpUrl(order.mapLocationUrl) && (
                    <a
                      href={order.mapLocationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-2.5 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.openInMaps}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                  <p className="mt-1.5 text-xs text-[#516167] tabular-nums">
                    {TANK_TYPE_LABELS[lang][order.tankType]} · {order.tankSize} ·{' '}
                    {order.tankCount} {order.tankCount === 1 ? t.tanksUnit : t.tanksUnitPlural}
                  </p>
                  {order.notes && (
                    <p className="mt-2 text-xs text-[#516167] italic">“{order.notes}”</p>
                  )}
                  {order.quoteAmount !== null && (
                    <p className="mt-2 text-sm font-bold text-[#111C20] tabular-nums">
                      {t.quotedPriceLabel}: {formatCurrencyPKR(order.quoteAmount, lang)}
                    </p>
                  )}

                  {/* Customer Rating Readout */}
                  {order.rating && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#111C20]">
                      <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {order.rating}/5
                      </span>
                      {order.ratingComment && (
                        <span className="text-[#516167]">“{order.ratingComment}”</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Quote & Status Controls */}
                <div className="border-t border-[#DCE4E6] pt-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#111C20] mb-1">
                        {t.quoteInputLabel}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={FIELD_LIMITS.quoteMax}
                        value={draftQuote}
                        onChange={(e) =>
                          setQuoteDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder="4500"
                        dir="ltr"
                        className="w-full min-h-[42px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-sm tabular-nums text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#111C20] mb-1">
                        {t.quoteNoteLabel}
                      </label>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.adminNoteMax}
                        value={draftNote}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder={t.placeholderAdminNote}
                        className="w-full min-h-[42px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-sm text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {quoteErrors[order.id] && (
                    <p className="text-xs font-semibold text-[#A62E2E]">{quoteErrors[order.id]}</p>
                  )}

                  {/* Quick primary actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSendQuote(order)}
                      className="min-h-[42px] flex-1 rounded-xl bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      {order.quoteAmount !== null ? t.updateQuote : t.sendQuote}
                    </button>

                    {order.status === 'accepted' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(order, 'on_the_way')}
                        className="min-h-[42px] flex-1 rounded-xl bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        {t.markOnTheWay}
                      </button>
                    )}

                    {order.status === 'on_the_way' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(order, 'completed')}
                        className="min-h-[42px] flex-1 rounded-xl bg-[#128C4A] px-3.5 text-xs font-semibold text-white hover:bg-[#0E703B] disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        {t.markCompleted}
                      </button>
                    )}
                  </div>

                  {/* Status selector override */}
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={t.statusLabel}
                      value={selectedStatus}
                      onChange={(e) =>
                        setStatusDrafts((prev) => ({
                          ...prev,
                          [order.id]: e.target.value as OrderStatus,
                        }))
                      }
                      className="min-h-[40px] flex-1 rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs font-semibold text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[lang][st]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isBusy || selectedStatus === order.status}
                      onClick={() => void handleStatusChange(order, selectedStatus)}
                      className="min-h-[40px] rounded-xl border border-[#DCE4E6] bg-white px-3.5 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8] disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      {t.saveStatus}
                    </button>
                  </div>

                  {/* Secondary action toolbar */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openReschedule(order)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors whitespace-nowrap"
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-[#0B4F5C]" aria-hidden="true" />
                      <span>{t.rescheduleOrder}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPhotoEditorId(photoEditorId === order.id ? null : order.id)
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors whitespace-nowrap"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#0B4F5C]" aria-hidden="true" />
                      <span>{t.photosHeading}</span>
                    </button>

                    {order.status !== 'declined' && order.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmRejectId(confirmRejectId === order.id ? null : order.id)
                        }
                        className="inline-flex min-h-[40px] items-center rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#A62E2E] hover:bg-[#F6F8F8] transition-colors whitespace-nowrap"
                      >
                        {t.rejectOrder}
                      </button>
                    )}

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E6] px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#128C4A]" aria-hidden="true" />
                      <span>{t.openWhatsApp}</span>
                    </a>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmDeleteId(confirmDeleteId === order.id ? null : order.id)
                      }
                      aria-label={t.deleteOrder}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#DCE4E6] text-[#A62E2E] hover:bg-[#F6F8F8] transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Reschedule drawer */}
                  {rescheduleOrderId === order.id && (
                    <div className="rounded-xl bg-[#F6F8F8] p-3.5 space-y-3">
                      <p className="text-xs font-semibold text-[#111C20]">{t.rescheduleTitle}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="date"
                          min={todayStr}
                          value={rescheduleDate}
                          onChange={(e) => {
                            if (FIELD_LIMITS.datePattern.test(e.target.value)) {
                              setRescheduleDate(e.target.value);
                              setRescheduleSlotId('');
                            }
                          }}
                          dir="ltr"
                          className="min-h-[40px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs tabular-nums"
                        />
                        <select
                          value={rescheduleSlotId}
                          onChange={(e) => setRescheduleSlotId(e.target.value)}
                          className="min-h-[40px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs"
                        >
                          <option value="">{t.sectionSchedule}</option>
                          {rescheduleSlots.map((sl) => {
                            const lId = buildLockId(rescheduleDate, sl.id);
                            const busyLock = slotLocks[lId] && lId !== order.lockId;
                            return (
                              <option key={sl.id} value={sl.id} disabled={Boolean(busyLock)}>
                                {lang === 'ur' ? sl.labelUr : sl.labelEn}
                                {busyLock ? ` (${t.slotBooked})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      {rescheduleError && (
                        <p className="text-xs font-semibold text-[#A62E2E]">{rescheduleError}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveReschedule(order)}
                          className="min-h-[38px] rounded-lg bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white"
                        >
                          {t.saveReschedule}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleOrderId(null)}
                          className="min-h-[38px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs font-semibold text-[#111C20]"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Before / After photo links editor */}
                  {photoEditorId === order.id && (
                    <div className="rounded-xl bg-[#F6F8F8] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#111C20]">
                          {t.photosHeading}
                        </span>
                        {photoSavedId === order.id && (
                          <span className="text-xs font-semibold text-[#128C4A]">
                            {t.photosSaved}
                          </span>
                        )}
                      </div>
                      <input
                        type="url"
                        dir="ltr"
                        maxLength={FIELD_LIMITS.photoUrlMax}
                        value={beforeVal}
                        onChange={(e) =>
                          setBeforeDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder={`${t.beforePhotoUrlLabel} (${t.photoUrlPlaceholder})`}
                        className="w-full min-h-[38px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs"
                      />
                      <input
                        type="url"
                        dir="ltr"
                        maxLength={FIELD_LIMITS.photoUrlMax}
                        value={afterVal}
                        onChange={(e) =>
                          setAfterDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder={`${t.afterPhotoUrlLabel} (${t.photoUrlPlaceholder})`}
                        className="w-full min-h-[38px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs"
                      />
                      {photoError[order.id] && (
                        <p className="text-xs font-semibold text-[#A62E2E]">
                          {photoError[order.id]}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSavePhotos(order)}
                          className="min-h-[38px] rounded-lg bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white"
                        >
                          {t.savePhotos}
                        </button>
                        {isSafeHttpUrl(order.beforePhotoUrl) && (
                          <a
                            href={order.beforePhotoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F5C] hover:underline"
                          >
                            {t.beforePhotoLabel}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {isSafeHttpUrl(order.afterPhotoUrl) && (
                          <a
                            href={order.afterPhotoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F5C] hover:underline"
                          >
                            {t.afterPhotoLabel}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Confirm reject */}
                  {confirmRejectId === order.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FDF2F2] p-3 text-xs">
                      <span className="font-medium text-[#A62E2E]">{t.confirmRejectOrder}</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRejectOrder(order)}
                          className="min-h-[36px] rounded-lg bg-[#A62E2E] px-3 font-semibold text-white"
                        >
                          {t.rejectOrder}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRejectId(null)}
                          className="min-h-[36px] rounded-lg border border-[#DCE4E6] bg-white px-3 font-semibold text-[#111C20]"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Confirm delete */}
                  {confirmDeleteId === order.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F8F8] p-3 text-xs">
                      <span className="font-medium text-[#111C20]">{t.confirmDeleteOrder}</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteOrder(order)}
                          className="min-h-[36px] rounded-lg bg-[#A62E2E] px-3 font-semibold text-white"
                        >
                          {t.deleteOrder}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-lg border border-[#DCE4E6] bg-white px-3 font-semibold text-[#111C20]"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
