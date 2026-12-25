import React, { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { COPY } from '../../lib/i18n';
import { formatCurrencyPKR, formatMonthLabel, getKarachiTodayStr } from '../../lib/schedule';
import type { Language, OrderRecord } from '../../types';

interface AdminEarningsTabProps {
  lang: Language;
  orders: OrderRecord[];
}

interface MonthBucket {
  monthKey: string;
  revenue: number;
  count: number;
}

export const AdminEarningsTab: React.FC<AdminEarningsTabProps> = ({ lang, orders }) => {
  const t = COPY[lang];
  const currentMonthKey = getKarachiTodayStr().slice(0, 7);

  const stats = useMemo(() => {
    const completed = orders.filter((o) => o.status === 'completed');
    const pendingCount = orders.filter((o) => o.status === 'requested').length;
    const activeCount = orders.filter((o) =>
      ['quoted', 'accepted', 'on_the_way'].includes(o.status),
    ).length;

    const bucketMap = new Map<string, MonthBucket>();
    let allTimeRevenue = 0;

    for (const o of completed) {
      const key = o.date.slice(0, 7);
      const val = o.quoteAmount ?? 0;
      allTimeRevenue += val;
      const existing = bucketMap.get(key) ?? { monthKey: key, revenue: 0, count: 0 };
      existing.revenue += val;
      existing.count += 1;
      bucketMap.set(key, existing);
    }

    if (!bucketMap.has(currentMonthKey)) {
      bucketMap.set(currentMonthKey, { monthKey: currentMonthKey, revenue: 0, count: 0 });
    }

    const buckets = Array.from(bucketMap.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey),
    );
    const rated = orders.filter((o) => typeof o.rating === 'number' && (o.rating ?? 0) >= 1);
    const avgRating =
      rated.length > 0 ? rated.reduce((s, o) => s + (o.rating ?? 0), 0) / rated.length : null;

    return {
      buckets,
      allTimeRevenue,
      totalCompleted: completed.length,
      pendingCount,
      activeCount,
      avgRating,
      ratedCount: rated.length,
    };
  }, [orders, currentMonthKey]);

  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const selectedBucket =
    stats.buckets.find((b) => b.monthKey === selectedMonth) ?? {
      monthKey: selectedMonth,
      revenue: 0,
      count: 0,
    };
  const avgJobValue =
    selectedBucket.count > 0 ? Math.round(selectedBucket.revenue / selectedBucket.count) : 0;
  const maxRevenue = Math.max(1, ...stats.buckets.map((b) => b.revenue));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.earningsTitle}</h2>
          <p className="text-xs text-[#516167]">{t.earningsDesc}</p>
        </div>
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="min-h-[40px] rounded-xl border border-[#DCE4E6] bg-white px-3 text-xs font-semibold text-[#111C20] self-start sm:self-auto"
        >
          {stats.buckets.map((b) => (
            <option key={b.monthKey} value={b.monthKey}>
              {formatMonthLabel(b.monthKey, lang)}
            </option>
          ))}
        </select>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#DCE4E6] p-5">
          <p className="text-xs font-medium text-[#516167]">{t.selectedMonthRevenue}</p>
          <p className="mt-1.5 text-2xl font-bold text-[#0B4F5C] tabular-nums">
            {formatCurrencyPKR(selectedBucket.revenue, lang)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE4E6] p-5">
          <p className="text-xs font-medium text-[#516167]">{t.allTimeRevenue}</p>
          <p className="mt-1.5 text-2xl font-bold text-[#111C20] tabular-nums">
            {formatCurrencyPKR(stats.allTimeRevenue, lang)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE4E6] p-5">
          <p className="text-xs font-medium text-[#516167]">{t.completedThisMonth}</p>
          <p className="mt-1.5 text-2xl font-bold text-[#111C20] tabular-nums">
            {selectedBucket.count}
          </p>
          <p className="mt-0.5 text-[11px] text-[#516167] tabular-nums">
            {t.avgJobValue}: {formatCurrencyPKR(avgJobValue, lang)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE4E6] p-5">
          <p className="text-xs font-medium text-[#516167]">{t.avgRatingLabel}</p>
          <p className="mt-1.5 text-2xl font-bold text-[#111C20] tabular-nums flex items-center gap-1.5">
            {stats.avgRating !== null ? (
              <>
                <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
                <span>{stats.avgRating.toFixed(1)}</span>
              </>
            ) : (
              <span>—</span>
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-[#516167] tabular-nums">
            {stats.pendingCount} {t.pendingQuotesStat} · {stats.activeCount} {t.activeBookingsStat}
          </p>
        </div>
      </div>

      {/* Month-by-month breakdown */}
      <div className="rounded-3xl bg-white border border-[#DCE4E6] p-5 sm:p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#111C20]">
          {t.monthlyBreakdownTitle}
        </h3>

        {stats.totalCompleted === 0 ? (
          <p className="text-sm text-[#516167] py-4">{t.noEarningsYet}</p>
        ) : (
          <div className="space-y-4">
            {stats.buckets.map((b) => {
              const pct = Math.max(b.revenue > 0 ? 6 : 0, Math.round((b.revenue / maxRevenue) * 100));
              return (
                <div key={b.monthKey} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold text-[#111C20]">
                      {formatMonthLabel(b.monthKey, lang)}
                    </span>
                    <span className="text-[#516167]">
                      {b.count} {t.completedJobsLabel} ·{' '}
                      <strong className="text-[#111C20]">
                        {formatCurrencyPKR(b.revenue, lang)}
                      </strong>
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F6F8F8] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B4F5C] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
