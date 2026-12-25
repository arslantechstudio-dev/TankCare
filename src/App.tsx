import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BellRing,
  CalendarCheck,
  ClipboardList,
  Droplets,
  Globe,
  LogOut,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminView } from './components/AdminView';
import { BookingForm } from './components/BookingForm';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HealthNoticeSection, WelcomeHealthNotice } from './components/HealthNotice';
import { MyOrdersView } from './components/MyOrdersView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import {
  auth,
  db,
  getAuthErrorMessage,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import { COPY } from './lib/i18n';
import {
  buildCleaningReminderSummary,
  DEFAULT_SCHEDULE_SETTINGS,
  DEFAULT_SECTORS,
  formatDisplayDate,
} from './lib/schedule';
import {
  ADMIN_EMAIL,
  HERO_IMAGE_PATH,
  OVERHEAD_IMAGE_PATH,
  UNDERGROUND_IMAGE_PATH,
  type BookingPrefill,
  type Language,
  type OrderRecord,
  type ReminderIntervalMonths,
  type ScheduleSettings,
  type SectorItem,
  type SlotLockRecord,
} from './types';

type ActiveView = 'book' | 'orders' | 'admin';

const LANG_STORAGE_KEY = 'tankcare_lang';
const HEALTH_NOTICE_SESSION_KEY = 'tankcare_health_notice_seen';

const SafeImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}> = ({ src, alt, className = '', fallbackTitle }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0B4F5C] to-[#073842] text-white p-6 text-center ${className}`}
      >
        <Droplets className="h-10 w-10 text-white/80" aria-hidden="true" />
        <span className="mt-2 text-sm font-semibold text-white/90">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'ur' ? 'ur' : 'en';
    } catch {
      return 'en';
    }
  });

  const [view, setView] = useState<ActiveView>('book');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [slotLocks, setSlotLocks] = useState<Record<string, SlotLockRecord>>({});
  const [scheduleSettings, setScheduleSettings] = useState<ScheduleSettings>(
    DEFAULT_SCHEDULE_SETTINGS,
  );
  const [reminderMonths, setReminderMonths] = useState<ReminderIntervalMonths | undefined>(
    undefined,
  );
  const [customerOrders, setCustomerOrders] = useState<OrderRecord[]>([]);
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefill | null>(null);
  const [showHealthNotice, setShowHealthNotice] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(HEALTH_NOTICE_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const dismissHealthNotice = () => {
    setShowHealthNotice(false);
    try {
      window.sessionStorage.setItem(HEALTH_NOTICE_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const t = COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  // Startup connection check & strict admin-email Auth listener
  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setIsAdmin(false);
        setReminderMonths(undefined);
        setCustomerOrders([]);
        return;
      }

      setAuthError(null);

      // Admin panel is visible strictly to verified arslanhyder028@gmail.com
      const strictAdmin =
        Boolean(nextUser.emailVerified) && nextUser.email === ADMIN_EMAIL;
      setIsAdmin(strictAdmin);
      if (strictAdmin) {
        setView('admin');
      }

      try {
        const prefSnap = await getDoc(doc(db, 'users', nextUser.uid));
        if (prefSnap.exists()) {
          const data = prefSnap.data();
          if (data.preferredLang === 'en' || data.preferredLang === 'ur') {
            setLang(data.preferredLang);
          }
          if (data.reminderMonths === 3 || data.reminderMonths === 6) {
            setReminderMonths(data.reminderMonths);
          }
        }
      } catch {
        // Non-blocking preference load
      }
    });

    return unsubscribe;
  }, []);

  // Load non-admin customer's own orders for home-screen cleaning reminder banner
  const currentUid = user?.uid;
  useEffect(() => {
    if (!authReady || !currentUid || isAdmin) {
      setCustomerOrders([]);
      return;
    }
    const q = query(
      collection(db, 'orders'),
      where('customerUid', '==', currentUid),
      limit(30),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: OrderRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        setCustomerOrders(next);
      },
      () => {
        // Non-blocking reminder summary listener
      },
    );
    return unsubscribe;
  }, [authReady, currentUid, isAdmin]);

  useEffect(() => {
    if (!authReady) return;
    if (!isAdmin && view === 'admin') {
      setView('book');
    } else if (isAdmin && view !== 'admin') {
      setView('admin');
    }
  }, [authReady, view, isAdmin]);

  // Live zero-PII slot availability listener
  useEffect(() => {
    const q = query(
      collection(db, 'slotLocks'),
      where('kind', 'in', ['booked', 'blocked']),
      limit(300),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const map: Record<string, SlotLockRecord> = {};
        for (const d of snapshot.docs) {
          map[d.id] = {
            id: d.id,
            ...(d.data() as Omit<SlotLockRecord, 'id'>),
          };
        }
        setSlotLocks(map);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'slotLocks');
      },
    );
    return unsubscribe;
  }, []);

  // Live admin-managed schedule settings (custom slots, blocked dates, Not available today)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'schedule'),
      (snap) => {
        if (!snap.exists()) {
          setScheduleSettings(DEFAULT_SCHEDULE_SETTINGS);
          return;
        }
        const data = snap.data() as Partial<ScheduleSettings>;
        setScheduleSettings({
          notAvailableTodayDate:
            typeof data.notAvailableTodayDate === 'string' ? data.notAvailableTodayDate : '',
          blockedDates: Array.isArray(data.blockedDates) ? data.blockedDates : [],
          satThuSlots:
            Array.isArray(data.satThuSlots) && data.satThuSlots.length > 0
              ? data.satThuSlots
              : DEFAULT_SCHEDULE_SETTINGS.satThuSlots,
          fridaySlots:
            Array.isArray(data.fridaySlots) && data.fridaySlots.length > 0
              ? data.fridaySlots
              : DEFAULT_SCHEDULE_SETTINGS.fridaySlots,
          sectors:
            Array.isArray(data.sectors) && data.sectors.length > 0
              ? (data.sectors
                  .filter(
                    (s): s is SectorItem =>
                      Boolean(s) &&
                      typeof s === 'object' &&
                      typeof (s as SectorItem).name === 'string' &&
                      (s as SectorItem).name.trim().length > 0,
                  )
                  .map((s) => ({
                    name: s.name.trim().slice(0, 80),
                    comingSoon: Boolean(s.comingSoon),
                  })))
              : DEFAULT_SECTORS,
          updatedAt: data.updatedAt ?? null,
        });
      },
      () => {
        // Fallback to defaults if unreadable
        setScheduleSettings(DEFAULT_SCHEDULE_SETTINGS);
      },
    );
    return unsubscribe;
  }, []);

  const syncUserPref = async (
    nextLang: Language,
    nextReminder?: ReminderIntervalMonths,
  ) => {
    if (!user || !user.emailVerified) return;
    const ref = doc(db, 'users', user.uid);
    const existing = await getDoc(ref);
    const safeName = (user.displayName || 'Customer').slice(0, 100);
    const resolvedReminder =
      nextReminder ??
      (existing.exists() &&
      (existing.data().reminderMonths === 3 || existing.data().reminderMonths === 6)
        ? (existing.data().reminderMonths as ReminderIntervalMonths)
        : undefined);
    const payload: Record<string, unknown> = {
      displayName: safeName,
      preferredLang: nextLang,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (resolvedReminder === 3 || resolvedReminder === 6) {
      payload.reminderMonths = resolvedReminder;
    }
    await setDoc(ref, payload, { merge: false });
  };

  const handleToggleLanguage = async () => {
    const nextLang: Language = lang === 'en' ? 'ur' : 'en';
    setLang(nextLang);
    try {
      await syncUserPref(nextLang, reminderMonths);
    } catch {
      // Ignore preference sync errors
    }
  };

  const handleUpdateReminderMonths = async (months: ReminderIntervalMonths) => {
    setReminderMonths(months);
    try {
      await syncUserPref(lang, months);
    } catch {
      // Keep local choice even if offline
    }
  };

  const handleBookAgain = (prefill: BookingPrefill) => {
    setBookingPrefill(prefill);
    setView('book');
    window.setTimeout(() => {
      document.getElementById('booking-form')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleHeaderSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(getAuthErrorMessage(err, lang));
    }
  };

  const scrollToBooking = () => {
    setView('book');
    window.setTimeout(() => {
      document.getElementById('booking-form')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  const homeReminder = !isAdmin
    ? buildCleaningReminderSummary(customerOrders, reminderMonths)
    : null;
  const userInitial = (user?.displayName || user?.email || 'U').charAt(0).toUpperCase();
  const satThuSummary = scheduleSettings.satThuSlots
    .map((s) => (lang === 'ur' ? s.labelUr : s.labelEn))
    .join(' · ');
  const friSummary = scheduleSettings.fridaySlots
    .map((s) => (lang === 'ur' ? s.labelUr : s.labelEn))
    .join(' · ');

  return (
    <ErrorBoundary lang={lang}>
      <div className="min-h-screen bg-[#F6F8F8] text-[#111C20] flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#DCE4E6] bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-12 md:h-16 max-w-6xl items-center justify-between gap-4 md:gap-8 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setView(isAdmin ? 'admin' : 'book')}
              className="inline-flex items-center gap-2 font-heading text-lg md:text-xl font-bold tracking-tight text-[#0B4F5C] whitespace-nowrap shrink-0"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B4F5C] text-white shrink-0">
                <Droplets className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{t.brand}</span>
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-semibold">
              {!isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setView('book')}
                    className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                      view === 'book'
                        ? 'border-[#0B4F5C] text-[#111C20]'
                        : 'border-transparent text-[#516167] hover:text-[#111C20]'
                    }`}
                  >
                    {t.navBook}
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('orders')}
                    className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                      view === 'orders'
                        ? 'border-[#0B4F5C] text-[#111C20]'
                        : 'border-transparent text-[#516167] hover:text-[#111C20]'
                    }`}
                  >
                    {t.navOrders}
                  </button>
                </>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 border-b-2 border-[#0B4F5C] text-[#111C20]"
                >
                  <ShieldCheck className="h-4 w-4 text-[#0B4F5C]" aria-hidden="true" />
                  <span>{t.navAdmin}</span>
                </button>
              )}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleToggleLanguage()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#111C20] hover:bg-[#E8F2F4] transition-colors whitespace-nowrap shrink-0"
                aria-label="Toggle language"
              >
                <Globe className="h-3.5 w-3.5 text-[#0B4F5C] shrink-0" aria-hidden="true" />
                <span>{t.langSwitchLabel}</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  title={t.signOut}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#DCE4E6] bg-white px-2.5 sm:px-3.5 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors whitespace-nowrap shrink-0"
                >
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0B4F5C] text-[11px] font-bold text-white">
                    {userInitial}
                  </span>
                  <span className="hidden sm:inline">{t.signOut}</span>
                  <LogOut className="h-3.5 w-3.5 sm:hidden text-[#516167]" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleHeaderSignIn()}
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white hover:bg-[#073842] transition-colors whitespace-nowrap shrink-0"
                >
                  {t.signIn}
                </button>
              )}
            </div>
          </div>
        </header>

        {authError && (
          <div
            role="alert"
            className="border-b border-[#F5C6C6] bg-[#FDF2F2] px-4 py-2.5 text-xs text-[#A62E2E]"
          >
            <div className="mx-auto flex max-w-6xl items-start justify-between gap-3">
              <p className="font-medium leading-relaxed break-words">{authError}</p>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                aria-label={t.close}
                className="shrink-0 rounded p-0.5 hover:bg-[#F5C6C6]/40"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <main
          className={`mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 py-5 sm:py-9 ${
            isAdmin ? 'pb-10 md:pb-12' : 'pb-24 md:pb-12'
          }`}
        >
          {view === 'book' && !isAdmin && (
            <div className="space-y-9 sm:space-y-12">
              {homeReminder && (
                <div
                  className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    homeReminder.status === 'overdue'
                      ? 'border-[#F5C6C6] bg-[#FDF2F2]'
                      : homeReminder.status === 'due_soon'
                        ? 'border-amber-200 bg-amber-50'
                        : 'border-[#BFE0E6] bg-[#EBF5F7]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        homeReminder.status === 'overdue'
                          ? 'bg-[#A62E2E] text-white'
                          : homeReminder.status === 'due_soon'
                            ? 'bg-amber-500 text-white'
                            : 'bg-[#0B4F5C] text-white'
                      }`}
                    >
                      <BellRing className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold text-[#111C20]">
                        {t.reminderAlertBadge}:{' '}
                        {homeReminder.status === 'overdue'
                          ? `${t.reminderOverduePrefix} ${Math.abs(homeReminder.daysRemaining)} ${t.reminderDaysUnit}`
                          : homeReminder.daysRemaining === 0
                            ? t.reminderDueToday
                            : `${t.reminderDueInPrefix} ${homeReminder.daysRemaining} ${t.reminderDaysUnit}`}
                      </p>
                      <p className="text-[#516167] tabular-nums">
                        {t.reminderLastCleaned}:{' '}
                        <strong className="text-[#111C20]">
                          {formatDisplayDate(homeReminder.lastCleanedDate, lang)}
                        </strong>{' '}
                        · {t.reminderNextDue}:{' '}
                        <strong className="text-[#0B4F5C]">
                          {formatDisplayDate(homeReminder.nextDueDate, lang)}
                        </strong>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setView('orders');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[38px] rounded-xl border border-[#DCE4E6] bg-white px-3 text-xs font-semibold text-[#111C20] hover:bg-[#F6F8F8]"
                    >
                      {t.reminderBannerViewHistory}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleBookAgain({
                          customerName: homeReminder.lastOrder.customerName,
                          phone: homeReminder.lastOrder.phone,
                          sector: homeReminder.lastOrder.sector,
                          block: homeReminder.lastOrder.block,
                          houseAddress: homeReminder.lastOrder.houseAddress,
                          mapLocationUrl: homeReminder.lastOrder.mapLocationUrl,
                          tankType: homeReminder.lastOrder.tankType,
                          tankSize: homeReminder.lastOrder.tankSize,
                          tankCount: homeReminder.lastOrder.tankCount,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white hover:bg-[#073842]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.reminderBannerBookNow}</span>
                    </button>
                  </div>
                </div>
              )}

              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4F5C]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#128C4A]" aria-hidden="true" />
                    <span>{t.areaLine}</span>
                  </p>
                  <h1 className="mt-2 font-heading text-3xl sm:text-5xl font-bold tracking-tight text-[#111C20] leading-[1.14]">
                    {t.heroTitle}
                  </h1>
                  <p className="mt-3 max-w-xl text-sm sm:text-base text-[#516167] leading-relaxed">
                    {t.heroSubtitle}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={scrollToBooking}
                      className="min-h-[46px] rounded-xl bg-[#0B4F5C] px-6 text-sm font-semibold text-white shadow-sm hover:bg-[#073842] transition-colors whitespace-nowrap"
                    >
                      {t.heroPrimaryCta}
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('orders')}
                      className="min-h-[46px] rounded-xl border border-[#DCE4E6] bg-white px-5 text-sm font-semibold text-[#111C20] hover:bg-[#E8F2F4] transition-colors whitespace-nowrap"
                    >
                      {t.heroSecondaryCta}
                    </button>
                    <PWAInstallButton lang={lang} />
                  </div>

                  <div className="mt-6 rounded-2xl border border-[#DCE4E6]/80 bg-white/80 px-4 py-3 text-xs text-[#516167] tabular-nums space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#111C20]">{t.serviceWindowLabel}</span>
                      <span className="text-[11px] text-[#0B4F5C] font-medium">
                        {t.advanceRuleNote}
                      </span>
                    </div>
                    <p>
                      <span className="font-semibold text-[#111C20]">{t.serviceWindowSatThu}:</span>{' '}
                      {satThuSummary}
                    </p>
                    <p>
                      <span className="font-semibold text-[#111C20]">{t.serviceWindowFri}:</span>{' '}
                      {friSummary}
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[340px] overflow-hidden rounded-3xl border border-[#DCE4E6]/80 shadow-[0_6px_24px_-8px_rgba(11,79,92,0.12)] bg-[#E8F2F4]">
                    <SafeImage
                      src={HERO_IMAGE_PATH}
                      alt={t.heroTitle}
                      fallbackTitle={t.brand}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </section>

              <HealthNoticeSection lang={lang} onBookAppointment={scrollToBooking} />

              <section className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="overflow-hidden rounded-3xl bg-white border border-[#DCE4E6]/80 shadow-[0_2px_10px_-4px_rgba(11,79,92,0.05)]">
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#E8F2F4]">
                      <SafeImage
                        src={OVERHEAD_IMAGE_PATH}
                        alt={t.overheadTitle}
                        fallbackTitle={t.overheadTitle}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-5">
                      <h2 className="font-heading text-lg font-bold text-[#111C20]">
                        {t.overheadTitle}
                      </h2>
                      <p className="mt-1 text-sm text-[#516167] leading-relaxed">
                        {t.overheadDesc}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-3xl bg-white border border-[#DCE4E6]/80 shadow-[0_2px_10px_-4px_rgba(11,79,92,0.05)]">
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#E8F2F4]">
                      <SafeImage
                        src={UNDERGROUND_IMAGE_PATH}
                        alt={t.undergroundTitle}
                        fallbackTitle={t.undergroundTitle}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-5">
                      <h2 className="font-heading text-lg font-bold text-[#111C20]">
                        {t.undergroundTitle}
                      </h2>
                      <p className="mt-1 text-sm text-[#516167] leading-relaxed">
                        {t.undergroundDesc}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-b border-[#DCE4E6]/80 py-6">
                  <h2 className="font-heading text-lg sm:text-xl font-bold text-[#111C20] mb-4">
                    {t.howItWorksTitle}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-8">
                    <div>
                      <h3 className="text-sm font-bold text-[#0B4F5C]">{t.step1Title}</h3>
                      <p className="mt-1 text-sm text-[#516167] leading-relaxed">
                        {t.step1Desc}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B4F5C]">{t.step2Title}</h3>
                      <p className="mt-1 text-sm text-[#516167] leading-relaxed">
                        {t.step2Desc}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B4F5C]">{t.step3Title}</h3>
                      <p className="mt-1 text-sm text-[#516167] leading-relaxed">
                        {t.step3Desc}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <BookingForm
                lang={lang}
                user={user}
                slotLocks={slotLocks}
                scheduleSettings={scheduleSettings}
                prefill={bookingPrefill}
                onClearPrefill={() => setBookingPrefill(null)}
                onGoToOrders={() => {
                  setView('orders');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          )}

          {view === 'orders' && !isAdmin && (
            <MyOrdersView
              lang={lang}
              user={user}
              authReady={authReady}
              scheduleSettings={scheduleSettings}
              reminderMonths={reminderMonths}
              onUpdateReminderMonths={handleUpdateReminderMonths}
              onBookAgain={handleBookAgain}
              onStartBooking={scrollToBooking}
            />
          )}

          {view === 'admin' && isAdmin && (
            <AdminView
              lang={lang}
              slotLocks={slotLocks}
              scheduleSettings={scheduleSettings}
            />
          )}
        </main>

        <footer className="hidden md:block border-t border-[#DCE4E6] bg-white">
          <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between text-xs text-[#516167]">
            <span>{t.footerServiceNote}</span>
            <a
              href="https://wa.me/923035378343"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0B4F5C] hover:underline tabular-nums"
              dir="ltr"
            >
              {t.footerContact}
            </a>
          </div>
        </footer>

        {!isAdmin && (
          <nav
            aria-label="Primary"
            className="fixed bottom-0 left-0 right-0 z-40 md:hidden border-t border-[#DCE4E6] bg-white/95 backdrop-blur-md pb-safe"
          >
            <div className="grid grid-cols-2 h-[52px] items-center">
              <button
                type="button"
                onClick={() => {
                  setView('book');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  view === 'book' ? 'text-[#0B4F5C]' : 'text-[#516167]'
                }`}
              >
                <CalendarCheck className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-none">{t.navBook}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('orders');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  view === 'orders' ? 'text-[#0B4F5C]' : 'text-[#516167]'
                }`}
              >
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-none">{t.navOrders}</span>
              </button>
            </div>
          </nav>
        )}

        <OfflineIndicator lang={lang} />

        <WelcomeHealthNotice
          open={showHealthNotice && authReady && !isAdmin}
          lang={lang}
          onToggleLang={() => void handleToggleLanguage()}
          onDismiss={dismissHealthNotice}
          onBookAppointment={() => {
            dismissHealthNotice();
            scrollToBooking();
          }}
        />
      </div>
    </ErrorBoundary>
  );
}
