import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Star } from 'lucide-react';
import { COPY, STATUS_LABELS } from '../../lib/i18n';
import {
  formatCurrencyPKR,
  formatDisplayDate,
  formatSlotLabel,
} from '../../lib/schedule';
import type { Language, OrderRecord, ScheduleSettings } from '../../types';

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
}

export const AdminCustomersTab: React.FC<AdminCustomersTabProps> = ({
  lang,
  orders,
  scheduleSettings,
}) => {
  const t = COPY[lang];
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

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
      return g;
    });

    return groups.sort((a, b) => b.orders.length - a.orders.length || b.totalSpent - a.totalSpent);
  }, [orders]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-heading text-lg font-bold text-[#111C20]">{t.customersTitle}</h2>
        <p className="text-xs text-[#516167]">{t.customersDesc}</p>
      </div>

      {customers.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
          {t.noCustomers}
        </div>
      ) : (
        <div className="space-y-3">
          {customers.map((c) => {
            const open = expandedKey === c.key;
            return (
              <div
                key={c.key}
                className="rounded-2xl bg-white border border-[#DCE4E6] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(open ? null : c.key)}
                  className="w-full p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-start hover:bg-[#F6F8F8]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[#111C20] truncate">{c.name}</p>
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
                </button>

                {open && (
                  <div className="border-t border-[#DCE4E6] px-4 sm:px-5 py-3 divide-y divide-[#DCE4E6]/70 bg-[#F6F8F8]/40">
                    {c.orders.map((o) => (
                      <div
                        key={o.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#111C20] tabular-nums">
                            {formatDisplayDate(o.date, lang)} ·{' '}
                            {formatSlotLabel(o.slotId, lang, scheduleSettings)}
                          </p>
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
                    ))}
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
