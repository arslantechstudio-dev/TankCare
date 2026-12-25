import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  db,
  getAuthErrorMessage,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../lib/firebase';
import { COPY, TANK_TYPE_LABELS } from '../lib/i18n';
import {
  buildLockId,
  buildWhatsAppOrderUrl,
  extractSafeMapUrl,
  formatDateChipParts,
  formatDisplayDate,
  formatSlotLabel,
  getKarachiClockText,
  getKarachiTodayStr,
  getEffectiveSectors,
  getSlotsForDate,
  getUpcomingDates,
  isDateBlocked,
  isFridayDate,
  isSafeHttpUrl,
  isSlotTooSoon,
} from '../lib/schedule';
import {
  FIELD_LIMITS,
  TANK_SIZE_PRESETS,
  type BookingPrefill,
  type Language,
  type OrderRecord,
  type ScheduleSettings,
  type SlotId,
  type SlotLockRecord,
  type TankType,
} from '../types';

interface BookingFormProps {
  lang: Language;
  user: User | null;
  slotLocks: Record<string, SlotLockRecord>;
  scheduleSettings: ScheduleSettings;
  prefill?: BookingPrefill | null;
  onClearPrefill?: () => void;
  onGoToOrders: () => void;
}

export const BookingForm: React.FC<BookingFormProps> = ({
  lang,
  user,
  slotLocks,
  scheduleSettings,
  prefill,
  onClearPrefill,
  onGoToOrders,
}) => {
  const t = COPY[lang];

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const upcomingDates = useMemo(() => getUpcomingDates(14, nowMs), [nowMs]);
  const todayStr = getKarachiTodayStr(nowMs);
  const karachiClock = getKarachiClockText(nowMs);

  const sectorItems = useMemo(() => getEffectiveSectors(scheduleSettings), [scheduleSettings]);
  const comingSoonSectors = useMemo(
    () => sectorItems.filter((item) => item.comingSoon),
    [sectorItems],
  );
  const firstActiveSector = useMemo(
    () => sectorItems.find((item) => !item.comingSoon)?.name ?? sectorItems[0]?.name ?? 'Sector A',
    [sectorItems],
  );

  const [customerName, setCustomerName] = useState(user?.displayName ?? '');
  const [phone, setPhone] = useState('');
  const [sector, setSector] = useState<string>(firstActiveSector);
  const [block, setBlock] = useState('');
  const [houseAddress, setHouseAddress] = useState('');
  const [mapLocationUrl, setMapLocationUrl] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [tankType, setTankType] = useState<TankType>('overhead');
  const [tankSize, setTankSize] = useState<string>(TANK_SIZE_PRESETS[1]);
  const [tankCount, setTankCount] = useState<number>(1);
  const [notes, setNotes] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(upcomingDates[0]);
  const [selectedSlotId, setSelectedSlotId] = useState<SlotId | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [prefillActive, setPrefillActive] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setConfirmedOrder(null);
    setCustomerName(prefill.customerName || user?.displayName || '');
    setPhone(prefill.phone || '');
    if (prefill.sector) setSector(prefill.sector);
    setBlock(prefill.block || '');
    setHouseAddress(prefill.houseAddress || '');
    setMapLocationUrl(prefill.mapLocationUrl || '');
    setTankType(prefill.tankType);
    if (prefill.tankSize) setTankSize(prefill.tankSize);
    setTankCount(Math.max(1, Math.min(FIELD_LIMITS.tankCountMax, prefill.tankCount || 1)));
    setNotes('');
    setSelectedSlotId(null);
    setFieldErrors({});
    setErrorMsg(null);
    setPrefillActive(true);
    onClearPrefill?.();
  }, [prefill, user?.displayName, onClearPrefill]);

  const normalizePhone = (raw: string): string => {
    return raw
      // Convert Urdu/Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII 0-9
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      // Strip invisible directional / zero-width chars often pasted from WhatsApp/contacts
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
      // Normalize non-breaking spaces and en/em dashes
      .replace(/\u00A0/g, ' ')
      .replace(/[–—]/g, '-')
      // Remove dots or slashes used as separators (e.g., 0300.1234567)
      .replace(/[./]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, FIELD_LIMITS.phoneMax);
  };

  const clearFieldError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (errorMsg) setErrorMsg(null);
  };

  useEffect(() => {
    const match = sectorItems.find((s) => s.name === sector);
    if (!match || match.comingSoon) {
      if (firstActiveSector && sector !== firstActiveSector) {
        setSector(firstActiveSector);
      }
    }
  }, [sectorItems, sector, firstActiveSector]);

  useEffect(() => {
    if (user?.displayName && !customerName) {
      setCustomerName(user.displayName);
    }
  }, [user, customerName]);

  const slotsForDate = useMemo(
    () => getSlotsForDate(selectedDate, scheduleSettings),
    [selectedDate, scheduleSettings],
  );
  const isFri = isFridayDate(selectedDate);
  const dateBlockReason = isDateBlocked(selectedDate, scheduleSettings, nowMs);

  useEffect(() => {
    if (!selectedSlotId) return;
    if (dateBlockReason) {
      setSelectedSlotId(null);
      return;
    }
    const match = slotsForDate.find((s) => s.id === selectedSlotId);
    if (!match) {
      setSelectedSlotId(null);
      return;
    }
    const lockId = buildLockId(selectedDate, selectedSlotId);
    if (slotLocks[lockId] || isSlotTooSoon(selectedDate, match, nowMs)) {
      setSelectedSlotId(null);
    }
  }, [selectedDate, selectedSlotId, slotsForDate, slotLocks, nowMs, dateBlockReason]);

  const handleDateChange = (nextDate: string) => {
    if (!FIELD_LIMITS.datePattern.test(nextDate)) return;
    setSelectedDate(nextDate < todayStr ? todayStr : nextDate);
    setSelectedSlotId(null);
    setErrorMsg(null);
  };

  const addressMapQuery = [houseAddress.trim(), block.trim(), sector.trim(), 'Bahria Town Lahore']
    .filter(Boolean)
    .join(', ');
  const addressMapSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressMapQuery)}`;

  const handleUseCurrentLocation = () => {
    setGpsNotice(null);
    clearFieldError('mapLocationUrl');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice({ kind: 'error', text: t.gpsErrorUnavailable });
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const url = `https://www.google.com/maps?q=${lat},${lng}`;
        setMapLocationUrl(url);
        setGpsNotice({ kind: 'ok', text: t.mapLocationAdded });
        setLocatingGps(false);
      },
      (err) => {
        const lowerMsg = (err.message || '').toLowerCase();
        const isPolicyBlock = lowerMsg.includes('permissions policy') || lowerMsg.includes('disabled');
        setGpsNotice({
          kind: 'error',
          text: isPolicyBlock
            ? t.gpsErrorIframePolicy
            : err.code === 1
              ? t.gpsErrorPermission
              : t.gpsErrorUnavailable,
        });
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };

  const handleSignInInline = async () => {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(getAuthErrorMessage(err, lang));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      setErrorMsg(t.signInPromptTitle);
      return;
    }
    if (!user.email || !user.emailVerified) {
      setErrorMsg(t.emailUnverifiedError);
      return;
    }

    const cleanName = customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
    const cleanPhone = normalizePhone(phone);
    const cleanSector = sector.trim().slice(0, FIELD_LIMITS.sectorMax);
    const cleanBlock = block.trim().slice(0, FIELD_LIMITS.blockMax);
    const cleanAddress = houseAddress.trim().slice(0, FIELD_LIMITS.houseAddressMax);
    const rawMapInput = mapLocationUrl.trim();
    const cleanMapUrl = rawMapInput ? extractSafeMapUrl(rawMapInput) : '';
    const cleanTankSize = tankSize.trim().slice(0, FIELD_LIMITS.tankSizeMax);
    const cleanNotes = notes.trim().slice(0, FIELD_LIMITS.notesMax);

    const nextErrors: Record<string, string> = {};
    const badFields: Array<{ id: string; label: string }> = [];

    if (cleanName.length < FIELD_LIMITS.customerNameMin) {
      nextErrors.customerName =
        lang === 'ur'
          ? 'براہ کرم کم از کم 2 حروف کا درست نام لکھیں۔'
          : 'Enter your name (at least 2 characters).';
      badFields.push({ id: 'tc-name', label: t.fieldName });
    }
    if (cleanPhone.length < FIELD_LIMITS.phoneMin || !FIELD_LIMITS.phonePattern.test(cleanPhone)) {
      nextErrors.phone =
        lang === 'ur'
          ? 'براہ کرم درست فون نمبر درج کریں (مثلاً 03001234567)۔'
          : 'Enter a valid phone number (7–24 digits, e.g. 0300 1234567).';
      badFields.push({ id: 'tc-phone', label: t.fieldPhone });
    }
    const selectedSectorObj = sectorItems.find((s) => s.name === cleanSector);
    if (cleanSector.length < 1) {
      nextErrors.sector =
        lang === 'ur' ? 'براہ کرم سیکٹر منتخب کریں۔' : 'Please select a Bahria Town sector.';
      badFields.push({ id: 'tc-sector', label: t.fieldSector });
    } else if (selectedSectorObj?.comingSoon) {
      nextErrors.sector = t.sectorComingSoonError;
      badFields.push({ id: 'tc-sector', label: t.fieldSector });
    }
    if (cleanBlock.length < 1) {
      nextErrors.block =
        lang === 'ur' ? 'براہ کرم بلاک لکھیں (مثلاً C یا ٹیولپ)۔' : 'Enter your block (e.g. C or Tulip).';
      badFields.push({ id: 'tc-block', label: t.fieldBlock });
    }
    if (cleanAddress.length < FIELD_LIMITS.houseAddressMin) {
      nextErrors.houseAddress =
        lang === 'ur'
          ? 'براہ کرم مکمل مکان اور گلی نمبر لکھیں (کم از کم 3 حروف)۔'
          : 'Enter your house/street address (at least 3 characters).';
      badFields.push({ id: 'tc-address', label: t.fieldAddress });
    }
    if (rawMapInput && !cleanMapUrl) {
      nextErrors.mapLocationUrl = t.invalidMapUrlError;
      badFields.push({ id: 'tc-map-url', label: t.fieldMapLocation });
    }
    if (cleanTankSize.length < 1) {
      nextErrors.tankSize =
        lang === 'ur' ? 'براہ کرم ٹینک کا سائز منتخب کریں یا لکھیں۔' : 'Select or enter tank size.';
      badFields.push({ id: 'tc-size', label: t.fieldTankSize });
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const summary = badFields.map((f) => f.label).join(', ');
      setErrorMsg(
        lang === 'ur'
          ? `براہ کرم یہ خانے درست کریں: ${summary}`
          : `Please check: ${summary}`,
      );
      const firstEl = document.getElementById(badFields[0].id);
      if (firstEl) {
        firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => firstEl.focus(), 200);
      }
      return;
    }

    setFieldErrors({});
    if (cleanPhone !== phone) {
      setPhone(cleanPhone);
    }
    if (cleanMapUrl !== mapLocationUrl) {
      setMapLocationUrl(cleanMapUrl);
    }

    if (dateBlockReason || !selectedSlotId) {
      setErrorMsg(t.validationErrorMissingSlot);
      return;
    }

    const slotObj = slotsForDate.find((s) => s.id === selectedSlotId);
    const lockId = buildLockId(selectedDate, selectedSlotId);
    if (!slotObj || isSlotTooSoon(selectedDate, slotObj, Date.now()) || slotLocks[lockId]) {
      setErrorMsg(t.slotTakenError);
      return;
    }

    setSubmitting(true);
    const orderRef = doc(collection(db, 'orders'));
    const lockRef = doc(db, 'slotLocks', lockId);
    const safeCount = Math.min(
      FIELD_LIMITS.tankCountMax,
      Math.max(FIELD_LIMITS.tankCountMin, Math.round(tankCount)),
    );

    const payload = {
      customerUid: user.uid,
      customerEmail: user.email,
      customerName: cleanName,
      phone: cleanPhone,
      sector: cleanSector,
      block: cleanBlock,
      houseAddress: cleanAddress,
      mapLocationUrl: cleanMapUrl,
      tankType,
      tankSize: cleanTankSize,
      tankCount: safeCount,
      notes: cleanNotes,
      date: selectedDate,
      slotId: selectedSlotId,
      lockId,
      status: 'requested' as const,
      quoteAmount: null,
      adminNote: '',
      beforePhotoUrl: '',
      afterPhotoUrl: '',
      rating: null,
      ratingComment: '',
      preferredLang: lang,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await runTransaction(db, async (tx) => {
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists()) {
          throw new Error('SLOT_ALREADY_TAKEN');
        }
        const settingsSnap = await tx.get(doc(db, 'settings', 'schedule'));
        if (settingsSnap.exists()) {
          const s = settingsSnap.data() as Partial<ScheduleSettings>;
          const todayKarachi = getKarachiTodayStr();
          if (selectedDate === todayKarachi && s.notAvailableTodayDate === todayKarachi) {
            throw new Error('DATE_BLOCKED');
          }
          if (Array.isArray(s.blockedDates) && s.blockedDates.includes(selectedDate)) {
            throw new Error('DATE_BLOCKED');
          }
        }
        tx.set(orderRef, payload);
        tx.set(lockRef, {
          date: selectedDate,
          slotId: selectedSlotId,
          kind: 'booked',
          orderId: orderRef.id,
          createdAt: serverTimestamp(),
        });
      });

      setConfirmedOrder({
        id: orderRef.id,
        ...payload,
        createdAt: null,
        updatedAt: null,
      });
      setSelectedSlotId(null);
      setNotes('');
      setMapLocationUrl('');
      setGpsNotice(null);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const lower = msg.toLowerCase();
      if (msg === 'SLOT_ALREADY_TAKEN' || msg === 'DATE_BLOCKED' || lower.includes('already exists')) {
        setErrorMsg(t.slotTakenError);
      } else {
        const errCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code || '')
            : '';
        setErrorMsg(errCode ? `${t.submitFailedError} (${errCode})` : t.submitFailedError);
        try {
          handleFirestoreError(error, OperationType.WRITE, `orders/${orderRef.id}`);
        } catch {
          // Logged with structured context
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const waUrl = buildWhatsAppOrderUrl(confirmedOrder, lang, scheduleSettings);
    const shortRef = confirmedOrder.id.slice(0, 8).toUpperCase();

    return (
      <section id="booking-form" className="scroll-mt-20">
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-6 sm:p-10 max-w-2xl mx-auto">
          <div className="flex items-center gap-3 text-[#0B4F5C]">
            <CheckCircle2 className="h-8 w-8 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs font-medium text-[#516167] tabular-nums">
                {t.orderRefLabel}: #{shortRef}
              </p>
              <h2 className="font-heading text-2xl font-bold text-[#111C20]">
                {t.confirmTitle}
              </h2>
            </div>
          </div>

          <p className="mt-4 text-sm text-[#516167] leading-relaxed">{t.confirmDesc}</p>

          <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 border-t border-b border-[#DCE4E6] py-5 text-sm">
            <div>
              <dt className="text-xs text-[#516167]">{t.dateLabel}</dt>
              <dd className="mt-0.5 font-semibold text-[#111C20]">
                {formatDisplayDate(confirmedOrder.date, lang)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#516167]">{t.sectionSchedule}</dt>
              <dd className="mt-0.5 font-semibold text-[#111C20] tabular-nums">
                {formatSlotLabel(confirmedOrder.slotId, lang, scheduleSettings)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#516167]">{t.fieldSector}</dt>
              <dd className="mt-0.5 font-semibold text-[#111C20]">
                {confirmedOrder.sector} · {confirmedOrder.block}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#516167]">{t.sectionTank}</dt>
              <dd className="mt-0.5 font-semibold text-[#111C20] tabular-nums">
                {TANK_TYPE_LABELS[lang][confirmedOrder.tankType]} · {confirmedOrder.tankSize} ·{' '}
                {confirmedOrder.tankCount}{' '}
                {confirmedOrder.tankCount === 1 ? t.tanksUnit : t.tanksUnitPlural}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[#516167]">{t.fieldAddress}</dt>
              <dd className="mt-0.5 font-semibold text-[#111C20]">
                {confirmedOrder.houseAddress}
              </dd>
              {isSafeHttpUrl(confirmedOrder.mapLocationUrl) && (
                <a
                  href={confirmedOrder.mapLocationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.openInMaps}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </dl>

          <div className="mt-6 space-y-3">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#128C4A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0E703B] transition-colors"
            >
              <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.whatsappButton}</span>
            </a>
            <p className="text-center text-xs text-[#516167]">{t.whatsappNote}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={onGoToOrders}
                className="min-h-[44px] rounded-xl bg-[#0B4F5C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
              >
                {t.viewMyOrders}
              </button>
              <button
                type="button"
                onClick={() => setConfirmedOrder(null)}
                className="min-h-[44px] rounded-xl border border-[#DCE4E6] bg-white px-4 py-2.5 text-sm font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors"
              >
                {t.bookAnother}
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="booking-form" className="scroll-mt-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
        <div>
          <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[#111C20] tracking-tight">
            {t.bookingTitle}
          </h2>
          <p className="mt-1 text-sm text-[#516167]">{t.bookingSubtitle}</p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#516167] tabular-nums">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#0B4F5C]" aria-hidden="true" />
          <span>
            {t.karachiTimeLabel}: {karachiClock} (PKT)
          </span>
        </div>
      </div>

      {prefillActive && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-[#BFE0E6] bg-[#EBF5F7] px-4 py-3 text-xs font-medium text-[#0B4F5C]">
          <span>{t.reminderPrefilledBanner}</span>
          <button
            type="button"
            onClick={() => setPrefillActive(false)}
            aria-label={t.close}
            className="shrink-0 rounded p-0.5 hover:bg-[#0B4F5C]/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start"
      >
        {/* Left column: Contact & Tank details */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#DCE4E6]/90 shadow-[0_2px_12px_-4px_rgba(11,79,92,0.06)] p-5 sm:p-7 space-y-7">
          <div>
            <h3 className="flex items-center gap-2.5 font-heading text-base font-bold text-[#111C20] pb-3 border-b border-[#EEF2F3]">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F2F4] text-xs font-bold text-[#0B4F5C] tabular-nums">
                1
              </span>
              <span>{t.sectionContact}</span>
            </h3>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="tc-name" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldName}
                </label>
                <input
                  id="tc-name"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.customerNameMax}
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    clearFieldError('customerName');
                  }}
                  placeholder={t.placeholderName}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none ${
                    fieldErrors.customerName ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                />
                {fieldErrors.customerName && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.customerName}</p>
                )}
              </div>

              <div>
                <label htmlFor="tc-phone" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldPhone}
                </label>
                <input
                  id="tc-phone"
                  type="tel"
                  required
                  dir="ltr"
                  maxLength={FIELD_LIMITS.phoneMax}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError('phone');
                  }}
                  placeholder={t.placeholderPhone}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none tabular-nums ${
                    fieldErrors.phone ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.phone}</p>
                )}
              </div>

              <div>
                <label htmlFor="tc-sector" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldSector}
                </label>
                <select
                  id="tc-sector"
                  value={sector}
                  onChange={(e) => {
                    setSector(e.target.value);
                    clearFieldError('sector');
                  }}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none ${
                    fieldErrors.sector ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                >
                  {sectorItems.map((s) => (
                    <option key={s.name} value={s.name} disabled={Boolean(s.comingSoon)}>
                      {s.comingSoon ? `${s.name} — ${t.sectorComingSoonBadge}` : s.name}
                    </option>
                  ))}
                </select>
                {comingSoonSectors.length > 0 && (
                  <p className="mt-1.5 text-[11px] text-amber-800 leading-relaxed">
                    <span className="font-semibold">{t.sectorComingSoonBadge}:</span>{' '}
                    {comingSoonSectors.map((s) => s.name).join(', ')}
                  </p>
                )}
                {fieldErrors.sector && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.sector}</p>
                )}
              </div>

              <div>
                <label htmlFor="tc-block" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldBlock}
                </label>
                <input
                  id="tc-block"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.blockMax}
                  value={block}
                  onChange={(e) => {
                    setBlock(e.target.value);
                    clearFieldError('block');
                  }}
                  placeholder={t.placeholderBlock}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none ${
                    fieldErrors.block ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                />
                {fieldErrors.block && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.block}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="tc-address" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldAddress}
                </label>
                <input
                  id="tc-address"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.houseAddressMax}
                  value={houseAddress}
                  onChange={(e) => {
                    setHouseAddress(e.target.value);
                    clearFieldError('houseAddress');
                  }}
                  placeholder={t.placeholderAddress}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none ${
                    fieldErrors.houseAddress ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                />
                {fieldErrors.houseAddress && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.houseAddress}</p>
                )}
              </div>

              {/* Google Maps location with prominent Get Current Location button */}
              <div className="sm:col-span-2 pt-1 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="tc-map-url"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111C20]"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#0B4F5C] shrink-0" aria-hidden="true" />
                    <span>{t.fieldMapLocation}</span>
                  </label>
                  <a
                    href={addressMapSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F5C] hover:underline whitespace-nowrap"
                  >
                    <span>{t.pickOnMaps}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>

                <button
                  type="button"
                  disabled={locatingGps}
                  onClick={handleUseCurrentLocation}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B4F5C] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#073842] disabled:opacity-60 transition-colors"
                >
                  {locatingGps ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{locatingGps ? t.locatingGps : t.useCurrentLocation}</span>
                </button>

                <div className="relative flex items-center">
                  <input
                    id="tc-map-url"
                    type="text"
                    dir="ltr"
                    maxLength={FIELD_LIMITS.mapUrlMax}
                    value={mapLocationUrl}
                    onChange={(e) => {
                      setMapLocationUrl(e.target.value);
                      setGpsNotice(null);
                      clearFieldError('mapLocationUrl');
                    }}
                    placeholder={t.placeholderMapLocation}
                    className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:ring-2 focus:ring-[#0B4F5C]/12 focus:outline-none transition-shadow ${
                      mapLocationUrl ? 'pe-10' : ''
                    } ${fieldErrors.mapLocationUrl ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'}`}
                  />
                  {mapLocationUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setMapLocationUrl('');
                        setGpsNotice(null);
                        clearFieldError('mapLocationUrl');
                      }}
                      aria-label={t.clearLocation}
                      className="absolute end-2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#516167] hover:bg-[#E8F2F4] hover:text-[#A62E2E] transition-colors"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {fieldErrors.mapLocationUrl ? (
                  <p className="text-xs font-medium text-[#A62E2E]">{fieldErrors.mapLocationUrl}</p>
                ) : gpsNotice?.kind === 'error' ? (
                  <p className="text-xs font-medium text-[#A62E2E] leading-relaxed">{gpsNotice.text}</p>
                ) : extractSafeMapUrl(mapLocationUrl) ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#128C4A]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.mapLocationAdded}</span>
                    </span>
                    <a
                      href={extractSafeMapUrl(mapLocationUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0B4F5C] hover:underline"
                    >
                      <span>{t.openInMaps}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div>
            <h3 className="flex items-center gap-2.5 font-heading text-base font-bold text-[#111C20] pb-3 border-b border-[#EEF2F3]">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F2F4] text-xs font-bold text-[#0B4F5C] tabular-nums">
                2
              </span>
              <span>{t.sectionTank}</span>
            </h3>

            <div className="mt-5 space-y-5">
              <div>
                <span className="block text-xs font-semibold text-[#111C20] mb-2">
                  {t.fieldTankType}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['overhead', 'underground', 'both'] as TankType[]).map((type) => {
                    const active = tankType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setTankType(type)}
                        className={`min-h-[44px] rounded-xl px-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#0B4F5C] text-white'
                            : 'bg-[#F6F8F8] text-[#111C20] hover:bg-[#E8F2F4]'
                        }`}
                      >
                        {TANK_TYPE_LABELS[lang][type]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="tc-size" className="block text-xs font-semibold text-[#111C20] mb-2">
                  {t.fieldTankSize}
                </label>
                <div className="flex flex-wrap gap-2 mb-2.5">
                  {TANK_SIZE_PRESETS.map((preset) => {
                    const active = tankSize === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setTankSize(preset);
                          clearFieldError('tankSize');
                        }}
                        className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors tabular-nums ${
                          active
                            ? 'bg-[#E8F2F4] text-[#0B4F5C] border border-[#0B4F5C]/40'
                            : 'bg-[#F6F8F8] text-[#516167] hover:text-[#111C20]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <input
                  id="tc-size"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.tankSizeMax}
                  value={tankSize}
                  onChange={(e) => {
                    setTankSize(e.target.value);
                    clearFieldError('tankSize');
                  }}
                  placeholder={t.placeholderTankSize}
                  className={`w-full min-h-[44px] rounded-xl border bg-[#F6F8F8]/60 px-3.5 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none tabular-nums ${
                    fieldErrors.tankSize ? 'border-[#A62E2E]' : 'border-[#DCE4E6]'
                  }`}
                />
                {fieldErrors.tankSize && (
                  <p className="mt-1 text-xs font-medium text-[#A62E2E]">{fieldErrors.tankSize}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 py-2">
                <span className="text-sm font-semibold text-[#111C20]">{t.fieldTankCount}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Decrease tanks"
                    onClick={() => setTankCount((c) => Math.max(1, c - 1))}
                    disabled={tankCount <= 1}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE4E6] bg-white text-[#111C20] disabled:opacity-40 hover:bg-[#F6F8F8] transition-colors"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-base font-bold text-[#111C20] tabular-nums">
                    {tankCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase tanks"
                    onClick={() => setTankCount((c) => Math.min(10, c + 1))}
                    disabled={tankCount >= 10}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE4E6] bg-white text-[#111C20] disabled:opacity-40 hover:bg-[#F6F8F8] transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="tc-notes" className="block text-xs font-semibold text-[#111C20] mb-1.5">
                  {t.fieldNotes}
                </label>
                <textarea
                  id="tc-notes"
                  rows={3}
                  maxLength={FIELD_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.placeholderNotes}
                  className="w-full rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3.5 py-3 text-sm text-[#111C20] placeholder:text-[#516167]/60 focus:border-[#0B4F5C] focus:bg-white focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right column: Date & Asia/Karachi Time Slot + Submit */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#DCE4E6]/90 shadow-[0_2px_12px_-4px_rgba(11,79,92,0.06)] p-5 sm:p-7 space-y-5 lg:sticky lg:top-20">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EEF2F3]">
              <h3 className="flex items-center gap-2.5 font-heading text-base font-bold text-[#111C20]">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F2F4] text-xs font-bold text-[#0B4F5C] tabular-nums">
                  3
                </span>
                <span>{t.sectionSchedule}</span>
              </h3>
              <span className="text-[11px] font-medium text-[#516167] tabular-nums">
                {isFri ? t.fridayBadge : t.regularBadge}
              </span>
            </div>

            <div className="mt-4 flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
              {upcomingDates.map((d) => {
                const parts = formatDateChipParts(d, lang);
                const active = selectedDate === d;
                const dBlocked = Boolean(isDateBlocked(d, scheduleSettings, nowMs));
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDateChange(d)}
                    className={`flex min-w-[58px] min-h-[68px] flex-col items-center justify-center rounded-2xl px-2 py-2 transition-colors shrink-0 ${
                      active
                        ? 'bg-[#0B4F5C] text-white'
                        : dBlocked
                          ? 'bg-[#F6F8F8] text-[#516167]/50 line-through'
                          : 'bg-[#F6F8F8] text-[#111C20] hover:bg-[#E8F2F4]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        active ? 'text-white/80' : 'text-[#516167]'
                      }`}
                    >
                      {parts.weekday}
                    </span>
                    <span className="text-base font-bold tabular-nums leading-tight mt-0.5">
                      {parts.dayNum}
                    </span>
                    <span
                      className={`text-[10px] ${
                        active ? 'text-white/75' : 'text-[#516167]'
                      }`}
                    >
                      {parts.month}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <label
                htmlFor="tc-date"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#516167]"
              >
                <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.customDateLabel}</span>
              </label>
              <input
                id="tc-date"
                type="date"
                min={todayStr}
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                dir="ltr"
                className="min-h-[40px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs font-medium text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none tabular-nums"
              />
            </div>

            {dateBlockReason && (
              <p className="mt-4 rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] px-4 py-3 text-xs font-semibold text-[#A62E2E]">
                {dateBlockReason === 'unavailable_today'
                  ? t.notAvailableTodayBanner
                  : t.dateBlockedBanner}
              </p>
            )}

            <div className="mt-5 grid grid-cols-1 gap-2.5">
              {slotsForDate.map((slot) => {
                const lockId = buildLockId(selectedDate, slot.id);
                const lock = slotLocks[lockId];
                const tooSoon = isSlotTooSoon(selectedDate, slot, nowMs);
                const disabled = Boolean(dateBlockReason) || Boolean(lock) || tooSoon;
                const active = selectedSlotId === slot.id && !disabled;

                let stateLabel: string = t.slotAvailable;
                if (dateBlockReason) stateLabel = t.slotBlocked;
                else if (lock?.kind === 'booked') stateLabel = t.slotBooked;
                else if (lock?.kind === 'blocked') stateLabel = t.slotBlocked;
                else if (tooSoon) stateLabel = t.slotTooSoon;

                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelectedSlotId(slot.id);
                      setErrorMsg(null);
                    }}
                    className={`flex min-h-[50px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm transition-colors ${
                      active
                        ? 'border-[#0B4F5C] bg-[#0B4F5C] text-white'
                        : disabled
                          ? 'border-[#DCE4E6]/70 bg-[#F6F8F8] text-[#516167]/60 cursor-not-allowed'
                          : 'border-[#DCE4E6] bg-white text-[#111C20] hover:border-[#0B4F5C]/60 hover:bg-[#E8F2F4]/60'
                    }`}
                  >
                    <span className="font-semibold tabular-nums">
                      {lang === 'ur' ? slot.labelUr : slot.labelEn}
                    </span>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        active
                          ? 'text-white/90'
                          : disabled
                            ? 'text-[#516167]/60'
                            : 'text-[#0B4F5C]'
                      }`}
                    >
                      {stateLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[#DCE4E6] pt-5 space-y-4">
            {selectedSlotId && (
              <div className="text-xs text-[#111C20] font-medium flex flex-wrap items-center gap-1.5 tabular-nums">
                <span className="text-[#516167]">{t.selectedSlotPrefix}:</span>
                <span>{formatDisplayDate(selectedDate, lang)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatSlotLabel(selectedSlotId, lang, scheduleSettings)}</span>
              </div>
            )}

            <p className="text-xs text-[#516167] leading-relaxed">{t.noQuotePriceNote}</p>

            {errorMsg && (
              <p role="alert" className="text-xs font-semibold text-[#A62E2E]">
                {errorMsg}
              </p>
            )}

            {!user ? (
              <div className="space-y-3">
                <div className="text-xs text-[#516167]">
                  <p className="font-semibold text-[#111C20]">{t.signInPromptTitle}</p>
                  <p className="mt-0.5">{t.signInPromptDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSignInInline}
                  disabled={signingIn}
                  className="w-full min-h-[48px] rounded-xl bg-[#0B4F5C] px-5 text-sm font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors"
                >
                  {t.signInGoogle}
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={submitting || Boolean(dateBlockReason)}
                className="w-full min-h-[48px] rounded-xl bg-[#0B4F5C] px-5 text-sm font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors"
              >
                {submitting ? t.submitting : t.submitBooking}
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
};
