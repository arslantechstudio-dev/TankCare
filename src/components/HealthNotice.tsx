import React from 'react';
import {
  Baby,
  Droplets,
  Globe,
  Hand,
  HeartPulse,
  Sprout,
  UserRound,
} from 'lucide-react';
import type { Language } from '../types';

interface HealthCardItem {
  id: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  titleEn: string;
  descEn: string;
  titleUr: string;
  descUr: string;
  featured?: boolean;
}

const HEALTH_ITEMS: HealthCardItem[] = [
  {
    id: 'stomach',
    icon: HeartPulse,
    titleEn: 'Stomach',
    descEn: 'Dirty tank water may carry germs that cause diarrhea, vomiting and stomach pain.',
    titleUr: 'پیٹ',
    descUr: 'گندی ٹینکی کے جراثیم سے دست، قے اور پیٹ درد ہو سکتا ہے۔',
  },
  {
    id: 'skin',
    icon: Hand,
    titleEn: 'Skin',
    descEn: 'May cause irritation, rashes or infection.',
    titleUr: 'جلد',
    descUr: 'خارش، دانے یا انفیکشن ہو سکتا ہے۔',
  },
  {
    id: 'hair',
    icon: UserRound,
    titleEn: 'Hair and scalp',
    descEn: 'Dirty water may irritate the scalp.',
    titleUr: 'بال اور سر',
    descUr: 'گندے پانی سے سر کی جلد میں خارش ہو سکتی ہے۔',
  },
  {
    id: 'algae',
    icon: Sprout,
    titleEn: 'Algae',
    descEn: 'Green layer or bad smell means the tank needs checking.',
    titleUr: 'کائی',
    descUr: 'سبز تہہ یا بدبو ہو تو ٹینکی چیک کروائیں۔',
  },
  {
    id: 'risk',
    icon: Baby,
    titleEn: 'Children and elderly',
    descEn: 'Children and elderly are at higher risk.',
    titleUr: 'بچے اور بزرگ',
    descUr: 'بچوں اور بزرگوں کو زیادہ خطرہ ہے۔',
    featured: true,
  },
];

export const HEALTH_NOTICE_TEXT = {
  en: {
    kicker: 'Health awareness · Bahria Town Lahore',
    title: 'Is your water tank clean?',
    subtitle: 'Unwashed overhead and underground tanks collect germs, sediment, and algae over time.',
    bookBtn: 'Book Appointment',
    laterBtn: 'Later',
    switchLang: 'اردو',
  },
  ur: {
    kicker: 'صحت سے متعلق آگاہی · بحریہ ٹاؤن لاہور',
    title: 'کیا آپ کی ٹینکی صاف ہے؟',
    subtitle: 'وقت کے ساتھ اوور ہیڈ اور انڈر گراؤنڈ ٹینکوں میں جراثیم، مٹی اور کائی جمع ہو جاتی ہے۔',
    bookBtn: 'اپائنٹمنٹ بک کریں',
    laterBtn: 'بعد میں',
    switchLang: 'English',
  },
} as const;

interface HealthRiskCardsProps {
  lang: Language;
  compact?: boolean;
}

export const HealthRiskCards: React.FC<HealthRiskCardsProps> = ({ lang, compact = false }) => {
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-1 sm:grid-cols-2 gap-2'
          : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
      }
    >
      {HEALTH_ITEMS.map((item) => {
        const Icon = item.icon;
        const title = lang === 'ur' ? item.titleUr : item.titleEn;
        const desc = lang === 'ur' ? item.descUr : item.descEn;
        return (
          <div
            key={item.id}
            className={`flex items-start gap-3 rounded-2xl transition-colors ${
              compact ? 'p-3' : 'p-4 sm:p-5'
            } ${
              item.featured
                ? 'bg-[#E6F3F8] border border-[#0B6B8A]/20 sm:col-span-2 lg:col-span-2'
                : 'bg-[#F4F9FB] border border-[#DCEBEF]'
            }`}
          >
            <div
              className={`inline-flex shrink-0 items-center justify-center rounded-xl ${
                compact ? 'h-9 w-9' : 'h-10 w-10'
              } ${
                item.featured
                  ? 'bg-[#0B4F5C] text-white'
                  : 'bg-white text-[#0B4F5C] shadow-[0_1px_2px_rgba(11,79,92,0.08)]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" aria-hidden={true} />
            </div>
            <div className="min-w-0 flex-1">
              <h3
                className={`font-semibold text-[#0E2B36] ${
                  compact ? 'text-[13px] leading-snug' : 'text-sm sm:text-base leading-snug'
                }`}
              >
                {title}
              </h3>
              <p
                className={`mt-0.5 text-[#3D5B66] ${
                  compact ? 'text-xs leading-relaxed' : 'text-xs sm:text-sm leading-relaxed'
                }`}
              >
                {desc}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface WelcomeHealthNoticeProps {
  open: boolean;
  lang: Language;
  onToggleLang: () => void;
  onBookAppointment: () => void;
  onDismiss: () => void;
}

export const WelcomeHealthNotice: React.FC<WelcomeHealthNoticeProps> = ({
  open,
  lang,
  onToggleLang,
  onBookAppointment,
  onDismiss,
}) => {
  if (!open) return null;
  const copy = HEALTH_NOTICE_TEXT[lang];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#072630]/65 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="health-notice-title"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
        {/* Clean blue water header */}
        <div className="bg-gradient-to-br from-[#0B4F5C] via-[#0D6278] to-[#127999] px-5 sm:px-7 pt-4 pb-4 text-white shrink-0">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-100/90">
              <Droplets className="h-3.5 w-3.5 text-sky-200 shrink-0" aria-hidden="true" />
              <span>{copy.kicker}</span>
            </div>

            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
              aria-label="Toggle language"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{copy.switchLang}</span>
            </button>
          </div>

          <h2
            id="health-notice-title"
            className="mt-2.5 font-heading text-2xl sm:text-3xl font-bold text-white leading-tight"
          >
            {copy.title}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-sky-100/90 leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        {/* Scrollable card body for small phones */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-3.5 sm:py-5">
          <HealthRiskCards lang={lang} compact />
        </div>

        {/* Action footer */}
        <div className="border-t border-[#EEF2F3] bg-white px-5 sm:px-7 pt-3.5 pb-safe pb-3.5 flex flex-col items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onBookAppointment}
            className="w-full min-h-[50px] rounded-xl bg-[#0B4F5C] px-6 text-base font-bold text-white shadow-sm hover:bg-[#073842] active:scale-[0.99] transition-all"
          >
            {copy.bookBtn}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[36px] px-4 text-xs font-semibold text-[#516167] hover:text-[#111C20] transition-colors"
          >
            {copy.laterBtn}
          </button>
        </div>
      </div>
    </div>
  );
};

interface HealthNoticeSectionProps {
  lang: Language;
  onBookAppointment: () => void;
}

export const HealthNoticeSection: React.FC<HealthNoticeSectionProps> = ({
  lang,
  onBookAppointment,
}) => {
  const copy = HEALTH_NOTICE_TEXT[lang];

  return (
    <section
      aria-labelledby="home-health-title"
      className="rounded-3xl bg-white border border-[#DCE4E6]/80 shadow-[0_2px_12px_-4px_rgba(11,79,92,0.05)] p-5 sm:p-7 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6278]">
            <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{copy.kicker}</span>
          </p>
          <h2
            id="home-health-title"
            className="mt-1 font-heading text-2xl sm:text-3xl font-bold text-[#0E2B36] tracking-tight"
          >
            {copy.title}
          </h2>
          <p className="mt-1 text-sm text-[#3D5B66] leading-relaxed">{copy.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onBookAppointment}
          className="min-h-[44px] rounded-xl bg-[#0B4F5C] px-5 text-sm font-semibold text-white hover:bg-[#073842] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          {copy.bookBtn}
        </button>
      </div>

      <HealthRiskCards lang={lang} />
    </section>
  );
};
