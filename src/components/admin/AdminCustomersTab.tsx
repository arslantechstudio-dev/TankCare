import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  BellRing,
  Camera,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  Star,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { COPY, STATUS_LABELS } from '../../lib/i18n';
import {
  buildCleaningReminderSummary,
  buildWhatsAppReminderUrl,
  formatCurrencyPKR,
  formatDisplayDate,
  formatSlotLabel,
  type CleaningReminderSummary,
} from '../../lib/schedule';
import type {
  Language,
  OrderRecord,
  ReminderIntervalMonths,
  ScheduleSettings,
} from '../../types';

interface AdminCustomersTabProps {
  lang: Language;
  orders: OrderRecord[];
  scheduleSettings: ScheduleSettings;
}

interface CustomerGroup {
  key: string;
  name: string;
  phone: string;
  email: string;
  areaSummary: string;
  orders: OrderRecord[];
  completedCount: number;
  totalSpent: number;
  avgRating: number | null;
  reminder: CleaningReminderSummary | null;
}

type ReminderFilter = 'all' | 'due' | 'upcoming';

export const AdminCustomersTab: React.FC<AdminCustomersTabProps> = ({
  lang,
  orders,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReminderFilter>('all');
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  const [savedOrderId, setSavedOrderId] = useState<string | null>(null);

  const customers = useMemo<CustomerGroup[]>(() => {
    const map = new Map<string, CustomerGroup>();

    for (const o of orders) {
      const key = o.customerUid || o.phone || o.customerEmail;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          name: o.customerName,
          phone: o.phone,
          email: o.customerEmail,
          areaSummary: `${o.sector}, ${o.block}`,
          orders: [],
          completedCount: 0,
          totalSpent: 0,
          avgRating: null,
          reminder: null,
        };
        map.set(key, group);
      }
      group.orders.push(o);
      if (o.status === 'completed') {
        group.completedCount += 1;
        if (o.quoteAmount !== null) {
          group.totalSpent += o.quoteAmount;
        }
      }
    }

    const groups = Array.from(map.values()).map((g) => {
      const rated = g.orders.filter((o) => typeof o.rating === 'number' && (o.rating ?? 0) >= 1);
      g.avgRating =
        rated.length > 0
          ? rated.reduce((sum, o) => sum + (o.rating ?? 0), 0) / rated.length
          : null;
      g.orders.sort((a, b) => b.date.localeCompare(a.date));
      g.reminder = buildCleaningReminderSummary(g.orders);
      return g;
    });

    return groups.sort((a, b) => {
      // Put overdue/due-soon customers first when sorting overall
      const aDue = a.reminder ? a.reminder.daysRemaining : 99999;
      const bDue = b.reminder ? b.reminder.daysRemaining : 99999;
      if (aDue !== bDue) return aDue - bDue;
      return b.orders.length - a.orders.length || b.totalSpent - a.totalSpent;
    });
  }, [orders]);

  const dueCount = useMemo(
    () =>
      customers.filter(
        (c) => c.reminder && (c.reminder.status === 'overdue' || c.reminder.status === 'due_soon'),
      ).length,
    [customers],
  );

  const upcomingCount = useMemo(
    () => customers.filter((c) => c.reminder && c.reminder.status === 'on_track').length,
    [customers],
  );

  const filteredCustomers = useMemo(() => {
    if (filter === 'due') {
      return customers.filter(
        (c) => c.reminder && (c.reminder.status === 'overdue' || c.reminder.status === 'due_soon'),
      );
    }
    if (filter === 'upcoming') {
      return customers.filter((c) => c.reminder && c.reminder.status === 'on_track');
    }
    return customers;
  }, [customers, filter]);

  const handleSetCycle = async (orderId: string, months: ReminderIntervalMonths) => {
    setSavingOrderId(orderId);
    setSavedOrderId(null);
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        reminderMonths: months,
        updatedAt: serverTimestamp(),
      });
      setSavedOrderId(orderId);
      window.setTimeout(() => setSavedOrderId(null), 2000);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    } finally {
      setSavingOrderId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.customersTitle}</h2>
          <p className="text-xs text-[#516167]">{t.customersDesc}</p>
        </div>

        <div className="inline-flex rounded-xl bg-[#E8F2F4] p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap ${
              filter === 'all' ? 'bg-white text-[#111C20] shadow-xs' : 'text-[#516167]'
            }`}
          >
            {t.reminderFilterAll} ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('due')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap ${
              filter === 'due' ? 'bg-white text-[#A62E2E] shadow-xs' : 'text-[#516167]'
            }`}
          >
            {t.reminderFilterDue} ({dueCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('upcoming')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap ${
              filter === 'upcoming' ? 'bg-white text-[#0B4F5C] shadow-xs' : 'text-[#516167]'
            }`}
          >
            {t.reminderFilterUpcoming} ({upcomingCount})
          </button>
        </div>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
          {t.noCustomers}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCustomers.map((c) => {
            const open = expandedKey === c.key;
            const rem = c.reminder;
            const waReminderUrl = rem
              ? buildWhatsAppReminderUrl(
                  c.name,
                  c.phone,
                  rem.lastCleanedDate,
                  rem.nextDueDate,
                  rem.intervalMonths,
                  lang,
                )
              : '';

            return (
              <div
                key={c.key}
                className="rounded-2xl bg-white border border-[#DCE4E6] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(open ? null : c.key)}
                  className="w-full p-4 sm:p-5 flex flex-col gap-3 text-start hover:bg-[#F6F8F8]/60 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-[#111C20] truncate">{c.name}</p>
                        {rem && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              rem.status === 'overdue'
                                ? 'bg-[#FDF2F2] text-[#A62E2E] border border-[#F5C6C6]'
                                : rem.status === 'due_soon'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-[#E8F2F4] text-[#0B4F5C]'
                            }`}
                          >
                            <BellRing className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {rem.status === 'overdue'
                                ? `${t.reminderStatusOverdue} (${Math.abs(rem.daysRemaining)}d)`
                                : rem.status === 'due_soon'
                                  ? `${t.reminderStatusDueSoon} (${rem.daysRemaining}d)`
                                  : `${t.reminderStatusOnTrack} (${rem.daysRemaining}d)`}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#516167] tabular-nums truncate">
                        <span dir="ltr">{c.phone}</span> · {c.areaSummary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums shrink-0">
                      <span>
                        <strong className="text-[#111C20]">{c.orders.length}</strong>{' '}
                        <span className="text-[#516167]">{t.totalBookingsLabel}</span>
                      </span>
                      <span>
                        <strong className="text-[#111C20]">{c.completedCount}</strong>{' '}
                        <span className="text-[#516167]">{t.completedJobsLabel}</span>
                      </span>
                      <span className="font-bold text-[#0B4F5C]">
                        {formatCurrencyPKR(c.totalSpent, lang)}
                      </span>
                      {c.avgRating !== null && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#111C20]">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {c.avgRating.toFixed(1)}
                        </span>
                      )}
                      {open ? (
                        <ChevronUp className="h-4 w-4 text-[#516167]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#516167]" />
                      )}
                    </div>
                  </div>

                  {/* Last cleaned & Next due strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F3] pt-2.5 text-xs">
                    {rem ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                        <span className="text-[#516167]">
                          {t.reminderLastCleaned}:{' '}
                          <strong className="text-[#111C20]">
                            {formatDisplayDate(rem.lastCleanedDate, lang)}
                          </strong>
                        </span>
                        <span className="text-[#516167]">
                          {t.reminderNextDue}:{' '}
                          <strong
                            className={
                              rem.status === 'overdue'
                                ? 'text-[#A62E2E]'
                                : rem.status === 'due_soon'
                                  ? 'text-amber-700'
                                  : 'text-[#0B4F5C]'
                            }
                          >
                            {formatDisplayDate(rem.nextDueDate, lang)}
                          </strong>{' '}
                          <span className="text-[11px]">
                            ({rem.intervalMonths === 3 ? t.reminderMonths3 : t.reminderMonths6})
                          </span>
                        </span>
                      </div>
                    ) : (
                      <span className="text-[#516167]">{t.reminderNoCompleted}</span>
                    )}

                    {waReminderUrl && (
                      <a
                        href={waReminderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#128C4A]/35 bg-[#128C4A]/5 px-2.5 text-[11px] font-semibold text-[#0E703B] hover:bg-[#128C4A]/15 transition-colors"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.reminderSendWhatsApp}</span>
                      </a>
                    )}
                  </div>
                </button>

                {open && (
                  <div className="border-t border-[#DCE4E6] bg-[#F6F8F8]/40 px-4 sm:px-5 py-3.5 space-y-3">
                    {rem && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-[#DCE4E6] px-3 py-2.5 text-xs">
                        <span className="font-semibold text-[#111C20]">
                          {t.reminderCycleLabel}:
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="inline-flex rounded-lg bg-[#E8F2F4] p-0.5">
                            {([3, 6] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                disabled={savingOrderId === rem.lastOrder.id}
                                onClick={() => void handleSetCycle(rem.lastOrder.id, m)}
                                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-semibold transition-all ${
                                  rem.intervalMonths === m
                                    ? 'bg-white text-[#0B4F5C] shadow-xs'
                                    : 'text-[#516167] hover:text-[#111C20]'
                                }`}
                              >
                                {m === 3 ? t.reminderMonths3 : t.reminderMonths6}
                              </button>
                            ))}
                          </div>
                          {savedOrderId === rem.lastOrder.id && (
                            <span className="text-[11px] font-semibold text-[#128C4A]">
                              {t.reminderSaved}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="divide-y divide-[#DCE4E6]/70">
                      {c.orders.map((o) => {
                        const hasPhotos = Boolean(
                          o.hasBeforePhoto ||
                            o.hasAfterPhoto ||
                            o.beforePhotoUrl ||
                            o.afterPhotoUrl,
                        );
                        return (
                          <div
                            key={o.id}
                            className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-[#111C20] tabular-nums">
                                  {formatDisplayDate(o.date, lang)} ·{' '}
                                  {formatSlotLabel(o.slotId, lang, scheduleSettings)}
                                </p>
                                {rem && o.id === rem.lastOrder.id && (
                                  <span className="rounded bg-[#0B4F5C]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#0B4F5C]">
                                    {t.reminderLastCleaned}
                                  </span>
                                )}
                                {hasPhotos && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#128C4A]">
                                    <Camera className="h-3 w-3" aria-hidden="true" />
                                    <span>{t.photosHeading}</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-[#516167]">
                                {o.sector}, {o.block} · {o.houseAddress}
                              </p>
                              {o.ratingComment && (
                                <p className="mt-1 italic text-[#516167]">“{o.ratingComment}”</p>
                              )}
                            </div>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="font-semibold text-[#0B4F5C]">
                                {STATUS_LABELS[lang][o.status]}
                              </span>
                              {o.quoteAmount !== null && (
                                <span className="font-bold text-[#111C20]">
                                  {formatCurrencyPKR(o.quoteAmount, lang)}
                                </span>
                              )}
                              {o.rating && (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-[#111C20]">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                  {o.rating}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
