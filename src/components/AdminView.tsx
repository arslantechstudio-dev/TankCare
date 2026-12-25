import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  CalendarDays,
  Inbox,
  LayoutDashboard,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { COPY } from '../lib/i18n';
import { getKarachiTodayStr, isNotAvailableToday } from '../lib/schedule';
import {
  FIELD_LIMITS,
  type Language,
  type OrderRecord,
  type OrderStatus,
  type ScheduleSettings,
  type SlotLockRecord,
} from '../types';
import { AdminCustomersTab } from './admin/AdminCustomersTab';
import { AdminDailyTab } from './admin/AdminDailyTab';
import { AdminEarningsTab } from './admin/AdminEarningsTab';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminRequestsTab } from './admin/AdminRequestsTab';
import { AdminScheduleTab } from './admin/AdminScheduleTab';

interface AdminViewProps {
  lang: Language;
  slotLocks: Record<string, SlotLockRecord>;
  scheduleSettings: ScheduleSettings;
}

type AdminTab = 'overview' | 'requests' | 'daily' | 'schedule' | 'customers' | 'earnings';

export const AdminView: React.FC<AdminViewProps> = ({
  lang,
  slotLocks,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const [tab, setTab] = useState<AdminTab>('overview');
  const [requestsFilter, setRequestsFilter] = useState<'all' | OrderStatus>('all');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingToday, setTogglingToday] = useState(false);

  const newRequestCount = orders.filter((o) => o.status === 'requested').length;

  const unavailableToday = isNotAvailableToday(scheduleSettings);
  const todayStr = getKarachiTodayStr();

  useEffect(() => {
    setLoading(true);
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: OrderRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        setOrders(next);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );
    return unsubscribe;
  }, []);

  const handleToggleTodayUnavailable = async () => {
    setTogglingToday(true);
    try {
      await setDoc(doc(db, 'settings', 'schedule'), {
        notAvailableTodayDate: unavailableToday ? '' : todayStr,
        blockedDates: scheduleSettings.blockedDates.slice(0, FIELD_LIMITS.maxBlockedDates),
        satThuSlots: scheduleSettings.satThuSlots.slice(0, FIELD_LIMITS.maxSlotsPerGroup),
        fridaySlots: scheduleSettings.fridaySlots.slice(0, FIELD_LIMITS.maxSlotsPerGroup),
        sectors: (scheduleSettings.sectors ?? []).slice(0, FIELD_LIMITS.maxSectors),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/schedule');
    } finally {
      setTogglingToday(false);
    }
  };

  const jumpToRequests = (statusFilter: 'all' | OrderStatus = 'all') => {
    setRequestsFilter(statusFilter);
    setTab('requests');
  };

  const tabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    badge?: number;
  }> = [
    { id: 'overview', label: t.adminTabOverview, icon: LayoutDashboard },
    { id: 'requests', label: t.adminTabRequests, icon: Inbox, badge: newRequestCount },
    { id: 'daily', label: t.adminTabDaily, icon: CalendarDays },
    { id: 'schedule', label: t.adminTabSchedule, icon: SlidersHorizontal },
    { id: 'customers', label: t.adminTabCustomers, icon: Users },
    { id: 'earnings', label: t.adminTabEarnings, icon: TrendingUp },
  ];

  return (
    <section className="space-y-6">
      {/* Header + 1-tap "Not available today" toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#111C20] tracking-tight">
            {tab === 'overview' ? t.dashWelcome : t.adminTitle}
          </h1>
          <p className="mt-1 text-sm text-[#516167]">
            {tab === 'overview' ? t.dashSubtitle : t.adminSubtitle}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={unavailableToday}
          disabled={togglingToday}
          onClick={() => void handleToggleTodayUnavailable()}
          className={`inline-flex min-h-[46px] items-center justify-between gap-3 rounded-xl border px-4 text-xs font-semibold transition-colors self-start sm:self-auto whitespace-nowrap ${
            unavailableToday
              ? 'border-[#A62E2E] bg-[#FDF2F2] text-[#A62E2E]'
              : 'border-[#DCE4E6] bg-white text-[#111C20] hover:bg-[#F6F8F8]'
          }`}
        >
          <span>{t.notAvailableTodayLabel}</span>
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              unavailableToday ? 'bg-[#A62E2E]' : 'bg-[#DCE4E6]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                unavailableToday ? 'translate-x-4 rtl:-translate-x-4' : 'translate-x-0.5 rtl:-translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      {/* 6-Tab Professional Navigation Bar */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-2xl bg-[#E8F2F4] p-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'requests') setRequestsFilter('all');
                setTab(item.id);
              }}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-[#111C20] shadow-xs'
                  : 'text-[#516167] hover:text-[#111C20]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
              <span>{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <AdminOverviewTab
          lang={lang}
          orders={orders}
          loading={loading}
          scheduleSettings={scheduleSettings}
          onJumpToRequests={jumpToRequests}
          onJumpToDaily={() => setTab('daily')}
          onJumpToEarnings={() => setTab('earnings')}
        />
      )}

      {tab === 'requests' && (
        <AdminRequestsTab
          key={requestsFilter}
          lang={lang}
          orders={orders}
          loading={loading}
          slotLocks={slotLocks}
          scheduleSettings={scheduleSettings}
          initialFilter={requestsFilter}
        />
      )}

      {tab === 'daily' && (
        <AdminDailyTab
          lang={lang}
          orders={orders}
          slotLocks={slotLocks}
          scheduleSettings={scheduleSettings}
        />
      )}

      {tab === 'schedule' && (
        <AdminScheduleTab
          lang={lang}
          slotLocks={slotLocks}
          scheduleSettings={scheduleSettings}
        />
      )}

      {tab === 'customers' && (
        <AdminCustomersTab
          lang={lang}
          orders={orders}
          scheduleSettings={scheduleSettings}
        />
      )}

      {tab === 'earnings' && <AdminEarningsTab lang={lang} orders={orders} />}
    </section>
  );
};
