import React, { useMemo } from 'react';
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  Inbox,
  MapPin,
  MessageCircle,
  Phone,
  Star,
  TrendingUp,
} from 'lucide-react';
import { COPY, STATUS_LABELS } from '../../lib/i18n';
import {
  buildWhatsAppOrderUrl,
  formatCurrencyPKR,
  formatDateChipParts,
  formatDateStr,
  formatDisplayDate,
  formatSlotLabel,
  getKarachiTodayStr,
  isSafeHttpUrl,
  PKT_OFFSET_MS,
} from '../../lib/schedule';
import type { Language, OrderRecord, OrderStatus, ScheduleSettings } from '../../types';

interface AdminOverviewTabProps {
  lang: Language;
  orders: OrderRecord[];
  loading: boolean;
  scheduleSettings: ScheduleSettings;
  onJumpToRequests: (statusFilter?: 'all' | OrderStatus) => void;
  onJumpToDaily: () => void;
  onJumpToEarnings: () => void;
}

const PIPELINE_ORDER: Array<{ key: OrderStatus; barClass: string }> = [
  { key: 'requested', barClass: 'bg-amber-500' },
  { key: 'quoted', barClass: 'bg-sky-600' },
  { key: 'accepted', barClass: 'bg-[#0B4F5C]' },
  { key: 'on_the_way', barClass: 'bg-indigo-600' },
  { key: 'completed', barClass: 'bg-[#128C4A]' },
  { key: 'declined', barClass: 'bg-[#A62E2E]' },
];

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  lang,
  orders,
  loading,
  scheduleSettings,
  onJumpToRequests,
  onJumpToDaily,
  onJumpToEarnings,
}) => {
  const t = COPY[lang];
  const todayStr = getKarachiTodayStr();
  const currentMonthKey = todayStr.slice(0, 7);

  const metrics = useMemo(() => {
    const newRequests = orders.filter((o) => o.status === 'requested');
    const todayJobs = orders
      .filter((o) => o.date === todayStr && o.status !== 'declined')
      .sort((a, b) => a.slotId.localeCompare(b.slotId));
    const activePipeline = orders.filter(
      (o) => o.status === 'quoted' || o.status === 'accepted' || o.status === 'on_the_way',
    );
    const completedThisMonth = orders.filter(
      (o) => o.status === 'completed' && o.date.startsWith(currentMonthKey),
    );
    const monthRevenue = completedThisMonth.reduce(
      (sum, o) => sum + (typeof o.quoteAmount === 'number' ? o.quoteAmount : 0),
    0);

    const rated = orders.filter((o) => typeof o.rating === 'number' && o.rating >= 1);
    const avgRating =
      rated.length > 0
        ? rated.reduce((s, o) => s + (o.rating ?? 0), 0) / rated.length
        : null;

    const statusCounts: Record<OrderStatus, number> = {
      requested: 0,
      quoted: 0,
      accepted: 0,
      on_the_way: 0,
      completed: 0,
      declined: 0,
    };
    const sectorMap = new Map<string, number>();
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      const key = o.sector.trim() || 'Other';
      sectorMap.set(key, (sectorMap.get(key) ?? 0) + 1);
    }

    const topSectors = Array.from(sectorMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      newRequests,
      todayJobs,
      activePipeline,
      completedThisMonth,
      monthRevenue,
      avgRating,
      ratedCount: rated.length,
      statusCounts,
      topSectors,
    };
  }, [orders, todayStr, currentMonthKey]);

  const last7Days = useMemo(() => {
    const shifted = new Date(Date.now() + PKT_OFFSET_MS);
    const baseUtc = Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    );
    const days: Array<{ date: string; label: string; count: number; revenue: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(baseUtc - i * 24 * 60 * 60 * 1000);
      const dateStr = formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      const parts = formatDateChipParts(dateStr, lang);
      const dayOrders = orders.filter((o) => o.date === dateStr && o.status !== 'declined');
      const rev = dayOrders
        .filter((o) => o.status === 'completed')
        .reduce((s, o) => s + (o.quoteAmount ?? 0), 0);
      days.push({
        date: dateStr,
        label: parts.weekday,
        count: dayOrders.length,
        revenue: rev,
      });
    }
    return days;
  }, [orders, lang]);

  const maxDayCount = Math.max(1, ...last7Days.map((d) => d.count));
  const totalOrders = Math.max(1, orders.length);

  if (loading) {
    return (
      <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
        {t.loadingOrders}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => onJumpToRequests('requested')}
          className="text-start rounded-2xl bg-white border border-[#DCE4E6] p-4 sm:p-5 hover:border-[#0B4F5C]/50 shadow-[0_2px_10px_-4px_rgba(11,79,92,0.06)] transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#516167]">{t.dashKpiNew}</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 shrink-0">
              <Inbox className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-[#111C20] tabular-nums">
            {metrics.newRequests.length}
          </p>
          <p className="mt-1 text-[11px] font-medium text-amber-700">
            {t.dashNeedsQuoteTitle}
          </p>
        </button>

        <button
          type="button"
          onClick={onJumpToDaily}
          className="text-start rounded-2xl bg-white border border-[#DCE4E6] p-4 sm:p-5 hover:border-[#0B4F5C]/50 shadow-[0_2px_10px_-4px_rgba(11,79,92,0.06)] transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#516167]">{t.dashKpiToday}</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2F4] text-[#0B4F5C] shrink-0">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-[#111C20] tabular-nums">
            {metrics.todayJobs.length}
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#516167] truncate">
            {formatDisplayDate(todayStr, lang)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onJumpToRequests('accepted')}
          className="text-start rounded-2xl bg-white border border-[#DCE4E6] p-4 sm:p-5 hover:border-[#0B4F5C]/50 shadow-[0_2px_10px_-4px_rgba(11,79,92,0.06)] transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#516167]">{t.dashKpiActive}</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700 shrink-0">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-[#111C20] tabular-nums">
            {metrics.activePipeline.length}
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#516167] tabular-nums">
            {metrics.statusCounts.completed} {t.completedJobsLabel}
          </p>
        </button>

        <button
          type="button"
          onClick={onJumpToEarnings}
          className="text-start rounded-2xl bg-gradient-to-br from-[#0B4F5C] to-[#083B45] p-4 sm:p-5 text-white shadow-sm hover:opacity-95 transition-opacity"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/80">{t.dashKpiMonthRev}</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 text-white shrink-0">
              <Banknote className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-lg sm:text-2xl font-bold tabular-nums leading-tight">
            {formatCurrencyPKR(metrics.monthRevenue, lang)}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-sky-100 tabular-nums">
            <Star className="h-3 w-3 fill-amber-300 text-amber-300" aria-hidden="true" />
            <span>
              {metrics.avgRating !== null ? `${metrics.avgRating.toFixed(1)}/5` : '—'}
              {metrics.ratedCount > 0 ? ` (${metrics.ratedCount})` : ''}
            </span>
          </p>
        </button>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 7-Day Activity Chart */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#DCE4E6] shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="font-heading text-base font-bold text-[#111C20]">
              {t.dashChartTitle}
            </h2>
            <span className="text-xs font-medium text-[#516167] tabular-nums">
              {last7Days.reduce((s, d) => s + d.count, 0)} {t.dashChartBookings}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-44 pt-4">
            {last7Days.map((day) => {
              const heightPct = day.count === 0 ? 6 : Math.max(16, Math.round((day.count / maxDayCount) * 100));
              const isToday = day.date === todayStr;
              return (
                <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-bold text-[#111C20] tabular-nums">
                    {day.count > 0 ? day.count : ''}
                  </span>
                  <div className="w-full max-w-[38px] flex-1 flex items-end">
                    <div
                      title={`${formatDisplayDate(day.date, lang)} — ${day.count} ${t.dashChartBookings}`}
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-xl transition-all ${
                        day.count === 0
                          ? 'bg-[#EEF2F3]'
                          : isToday
                            ? 'bg-[#0B4F5C]'
                            : 'bg-[#0B4F5C]/65 hover:bg-[#0B4F5C]'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-medium truncate max-w-full ${
                      isToday ? 'text-[#0B4F5C] font-bold' : 'text-[#516167]'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Order Pipeline Breakdown */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#DCE4E6] shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-[#111C20]">
              {t.dashPipelineTitle}
            </h2>
            <span className="text-xs font-semibold text-[#516167] tabular-nums">
              {orders.length} total
            </span>
          </div>

          <div className="space-y-3">
            {PIPELINE_ORDER.map(({ key, barClass }) => {
              const count = metrics.statusCounts[key];
              const pct = Math.round((count / totalOrders) * 100);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onJumpToRequests(key)}
                  className="w-full text-start group"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[#111C20] group-hover:text-[#0B4F5C] transition-colors">
                      {STATUS_LABELS[lang][key]}
                    </span>
                    <span className="font-bold text-[#111C20] tabular-nums">
                      {count} <span className="font-normal text-[#516167]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EEF2F3] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barClass}`}
                      style={{ width: `${count === 0 ? 0 : Math.max(4, pct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Operational Action Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Needs Quote Action Queue */}
        <div className="lg:col-span-6 rounded-3xl bg-white border border-[#DCE4E6] shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-[#111C20] flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>{t.dashNeedsQuoteTitle}</span>
            </h2>
            <button
              type="button"
              onClick={() => onJumpToRequests('requested')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F5C] hover:underline"
            >
              <span>{t.filterAll}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          </div>

          {metrics.newRequests.length === 0 ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#F4F9FB] px-4 py-5 text-xs font-medium text-[#516167]">
              <CheckCircle2 className="h-4 w-4 text-[#128C4A] shrink-0" />
              <span>{t.dashNoPendingQuotes}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2F3]">
              {metrics.newRequests.slice(0, 4).map((o) => (
                <div key={o.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111C20] truncate">
                      {o.customerName}
                    </p>
                    <p className="text-xs text-[#516167] truncate tabular-nums">
                      {o.sector}, {o.block} · {formatDisplayDate(o.date, lang)} ·{' '}
                      {formatSlotLabel(o.slotId, lang, scheduleSettings)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToRequests('requested')}
                    className="shrink-0 min-h-[36px] rounded-lg bg-[#0B4F5C] px-3 text-xs font-semibold text-white hover:bg-[#073842] transition-colors"
                  >
                    {t.dashQuoteNow}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Today's Schedule Snapshot */}
        <div className="lg:col-span-6 rounded-3xl bg-white border border-[#DCE4E6] shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-[#111C20] flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#0B4F5C] shrink-0" aria-hidden="true" />
              <span>{t.dashTodayScheduleTitle}</span>
            </h2>
            <button
              type="button"
              onClick={onJumpToDaily}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F5C] hover:underline"
            >
              <span>{t.dashViewFullSchedule}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          </div>

          {metrics.todayJobs.length === 0 ? (
            <div className="rounded-2xl bg-[#F4F9FB] px-4 py-5 text-xs font-medium text-[#516167]">
              {t.dashNoTodayJobs}
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2F3]">
              {metrics.todayJobs.slice(0, 4).map((o) => (
                <div key={o.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B4F5C] tabular-nums">
                      {formatSlotLabel(o.slotId, lang, scheduleSettings)} ·{' '}
                      <span className="text-[#516167] font-semibold">
                        {STATUS_LABELS[lang][o.status]}
                      </span>
                    </p>
                    <p className="text-sm font-semibold text-[#111C20] truncate">
                      {o.customerName} — {o.sector}, {o.block}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSafeHttpUrl(o.mapLocationUrl) && (
                      <a
                        href={o.mapLocationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t.openInMaps}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4E6] text-[#0B4F5C] hover:bg-[#E8F2F4]"
                      >
                        <MapPin className="h-4 w-4" />
                      </a>
                    )}
                    <a
                      href={`tel:${o.phone}`}
                      aria-label={o.phone}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4E6] text-[#0B4F5C] hover:bg-[#E8F2F4]"
                    >
                      <Phone className="h-4 w-4" />
                    </a>
                    <a
                      href={buildWhatsAppOrderUrl(o, lang, scheduleSettings)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t.openWhatsApp}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4E6] text-[#128C4A] hover:bg-[#E8F2F4]"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top Bahria Town Lahore Sectors */}
      <div className="rounded-3xl bg-white border border-[#DCE4E6] shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-[#111C20]">
          {t.dashTopSectorsTitle}
        </h2>
        {metrics.topSectors.length === 0 ? (
          <p className="text-xs text-[#516167]">{t.dashNoSectorData}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {metrics.topSectors.map(([sector, count]) => (
              <div
                key={sector}
                className="rounded-2xl bg-[#F4F9FB] border border-[#DCEBEF] px-4 py-3 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-[#111C20] truncate">{sector}</span>
                <span className="text-sm font-bold text-[#0B4F5C] tabular-nums shrink-0">
                  {count}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
