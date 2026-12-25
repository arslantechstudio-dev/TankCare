import React from 'react';
import { Check } from 'lucide-react';
import { STATUS_LABELS } from '../lib/i18n';
import type { Language, OrderStatus } from '../types';

const FLOW_STEPS: OrderStatus[] = ['requested', 'quoted', 'accepted', 'on_the_way', 'completed'];

export const StatusTimeline: React.FC<{ status: OrderStatus; lang: Language }> = ({
  status,
  lang,
}) => {
  if (status === 'declined') {
    return (
      <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#A62E2E]">
        <span className="h-2 w-2 rounded-full bg-[#A62E2E]" aria-hidden="true" />
        <span>{STATUS_LABELS[lang].declined}</span>
      </div>
    );
  }

  const activeIdx = FLOW_STEPS.indexOf(status);

  return (
    <div className="mt-4">
      <div className="grid grid-cols-5 gap-1.5">
        {FLOW_STEPS.map((step, idx) => {
          const isCompleted = idx < activeIdx || status === 'completed';
          const isCurrent = idx === activeIdx && status !== 'completed';
          return (
            <div key={step} className="flex flex-col gap-1.5">
              <div
                className={`h-1.5 w-full rounded-full transition-colors ${
                  isCompleted
                    ? 'bg-[#0B4F5C]'
                    : isCurrent
                      ? 'bg-[#0B4F5C]/55'
                      : 'bg-[#DCE4E6]'
                }`}
              />
              <span
                className={`text-[11px] leading-tight flex items-center gap-1 ${
                  isCompleted || isCurrent
                    ? 'font-semibold text-[#111C20]'
                    : 'text-[#516167]/75'
                }`}
              >
                {isCompleted && (
                  <Check className="h-3 w-3 shrink-0 text-[#0B4F5C]" aria-hidden="true" />
                )}
                <span className="truncate">{STATUS_LABELS[lang][step]}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
