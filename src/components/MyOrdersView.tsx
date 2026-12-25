import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ExternalLink, MapPin, MessageCircle, Star } from 'lucide-react';
import {
  db,
  getAuthErrorMessage,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../lib/firebase';
import { COPY, STATUS_LABELS, TANK_TYPE_LABELS } from '../lib/i18n';
import {
  buildWhatsAppOrderUrl,
  formatCurrencyPKR,
  formatDisplayDate,
  formatSlotLabel,
  isSafeHttpUrl,
} from '../lib/schedule';
import { FIELD_LIMITS, type Language, type OrderRecord, type ScheduleSettings } from '../types';
import { StatusTimeline } from './StatusTimeline';

interface MyOrdersViewProps {
  lang: Language;
  user: User | null;
  authReady: boolean;
  scheduleSettings: ScheduleSettings;
  onStartBooking: () => void;
}

export const MyOrdersView: React.FC<MyOrdersViewProps> = ({
  lang,
  user,
  authReady,
  scheduleSettings,
  onStartBooking,
}) => {
  const t = COPY[lang];
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeclineId, setConfirmDeclineId] = useState<string | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);

  const [ratingDrafts, setRatingDrafts] = useState<Record<string, number>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [savedRatingId, setSavedRatingId] = useState<string | null>(null);

  const handleSignIn = async () => {
    setSignInError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setSignInError(getAuthErrorMessage(err, lang));
    }
  };

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) {
      setOrders([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(collection(db, 'orders'), where('customerUid', '==', uid), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: OrderRecord[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderRecord, 'id'>),
          }))
          .sort((a, b) => {
            const am = a.createdAt?.toMillis?.() ?? Date.now();
            const bm = b.createdAt?.toMillis?.() ?? Date.now();
            return bm - am;
          });
        setOrders(next);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  const handleAccept = async (order: OrderRecord) => {
    setBusyId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (order: OrderRecord) => {
    setBusyId(order.id);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'slotLocks', order.lockId));
      await batch.commit();
      setConfirmDeclineId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitRating = async (order: OrderRecord) => {
    const score = ratingDrafts[order.id] ?? order.rating ?? 0;
    if (score < 1 || score > 5) return;
    const comment = (commentDrafts[order.id] ?? order.ratingComment ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.ratingCommentMax);

    setBusyId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        rating: score,
        ratingComment: comment,
        updatedAt: serverTimestamp(),
      });
      setSavedRatingId(order.id);
      window.setTimeout(() => setSavedRatingId(null), 2500);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#111C20]">
          {t.myOrdersTitle}
        </h1>
        <p className="mt-1 text-sm text-[#516167]">{t.myOrdersSubtitle}</p>
      </div>

      {!user ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center max-w-lg mx-auto">
          <h2 className="font-heading text-lg font-bold text-[#111C20]">
            {t.ordersSignInTitle}
          </h2>
          <p className="mt-2 text-sm text-[#516167]">{t.ordersSignInDesc}</p>
          <button
            type="button"
            onClick={() => void handleSignIn()}
            className="mt-6 min-h-[48px] rounded-xl bg-[#0B4F5C] px-6 text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
          >
            {t.signInGoogle}
          </button>
          {signInError && (
            <p role="alert" className="mt-3 text-xs font-medium text-[#A62E2E] leading-relaxed">
              {signInError}
            </p>
          )}
        </div>
      ) : loading ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center text-sm text-[#516167]">
          {t.loadingOrders}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#DCE4E6] p-8 text-center max-w-lg mx-auto">
          <h2 className="font-heading text-lg font-bold text-[#111C20]">
            {t.noOrdersTitle}
          </h2>
          <p className="mt-2 text-sm text-[#516167]">{t.noOrdersDesc}</p>
          <button
            type="button"
            onClick={onStartBooking}
            className="mt-6 min-h-[48px] rounded-xl bg-[#0B4F5C] px-6 text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
          >
            {t.heroPrimaryCta}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {orders.map((order) => {
            const shortRef = order.id.slice(0, 8).toUpperCase();
            const waUrl = buildWhatsAppOrderUrl(order, lang, scheduleSettings);
            const isBusy = busyId === order.id;
            const hasBefore = isSafeHttpUrl(order.beforePhotoUrl);
            const hasAfter = isSafeHttpUrl(order.afterPhotoUrl);
            const currentRating = ratingDrafts[order.id] ?? order.rating ?? 0;
            const currentComment = commentDrafts[order.id] ?? order.ratingComment ?? '';

            return (
              <article
                key={order.id}
                className="rounded-3xl bg-white border border-[#DCE4E6]/90 shadow-[0_2px_12px_-4px_rgba(11,79,92,0.06)] p-5 sm:p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#516167]">
                    <span className="tabular-nums font-medium">#{shortRef}</span>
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

                  <h2 className="mt-1.5 font-heading text-lg font-bold text-[#111C20] tabular-nums">
                    {formatDisplayDate(order.date, lang)}
                  </h2>
                  <p className="text-sm font-medium text-[#0B4F5C] tabular-nums">
                    {formatSlotLabel(order.slotId, lang, scheduleSettings)}
                  </p>

                  <p className="mt-3 text-sm text-[#111C20] leading-snug">
                    {order.sector} · {order.block} · {order.houseAddress}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#516167] tabular-nums">
                    <span>
                      {TANK_TYPE_LABELS[lang][order.tankType]} · {order.tankSize} ·{' '}
                      {order.tankCount} {order.tankCount === 1 ? t.tanksUnit : t.tanksUnitPlural}
                    </span>
                    {isSafeHttpUrl(order.mapLocationUrl) && (
                      <a
                        href={order.mapLocationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#0B4F5C] hover:underline"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.openInMaps}</span>
                      </a>
                    )}
                  </div>

                  <StatusTimeline status={order.status} lang={lang} />

                  <div className="mt-4 border-t border-[#EEF2F3] pt-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#516167]">
                      {order.quoteAmount !== null ? t.quotedPriceLabel : t.quotePending}
                    </span>
                    {order.quoteAmount !== null && (
                      <span className="text-lg font-bold text-[#111C20] tabular-nums">
                        {formatCurrencyPKR(order.quoteAmount, lang)}
                      </span>
                    )}
                  </div>

                  {order.adminNote && (
                    <p className="mt-2 text-xs text-[#516167]">
                      <span className="font-semibold text-[#111C20]">{t.adminNoteLabel}: </span>
                      {order.adminNote}
                    </p>
                  )}

                  {/* Before / After photo links */}
                  {(hasBefore || hasAfter) && (
                    <div className="mt-4 border-t border-[#DCE4E6] pt-3">
                      <p className="text-xs font-semibold text-[#111C20] mb-2">
                        {t.photosHeading}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {hasBefore && (
                          <a
                            href={order.beforePhotoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                          >
                            <span>{t.beforePhotoLabel}</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                        {hasAfter && (
                          <a
                            href={order.afterPhotoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                          >
                            <span>{t.afterPhotoLabel}</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Customer Rating on completed orders */}
                  {order.status === 'completed' && (
                    <div className="mt-4 border-t border-[#DCE4E6] pt-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#111C20]">
                          {order.rating ? t.yourRatingLabel : t.rateServiceTitle}
                        </span>
                        {savedRatingId === order.id && (
                          <span className="text-xs font-semibold text-[#128C4A]">
                            {t.ratingSaved}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const filled = star <= currentRating;
                          return (
                            <button
                              key={star}
                              type="button"
                              aria-label={`${star} star`}
                              onClick={() =>
                                setRatingDrafts((prev) => ({ ...prev, [order.id]: star }))
                              }
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[#F6F8F8] transition-colors"
                            >
                              <Star
                                className={`h-5 w-5 ${
                                  filled
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-[#DCE4E6]'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.ratingCommentMax}
                        value={currentComment}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder={t.ratingPlaceholder}
                        className="w-full min-h-[40px] rounded-xl border border-[#DCE4E6] bg-[#F6F8F8]/60 px-3 text-xs text-[#111C20] focus:border-[#0B4F5C] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy || currentRating < 1}
                        onClick={() => void handleSubmitRating(order)}
                        className="min-h-[40px] rounded-xl bg-[#0B4F5C] px-4 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-50 transition-colors"
                      >
                        {order.rating ? t.updateRating : t.saveRating}
                      </button>
                    </div>
                  )}
                </div>

                {/* Order Actions */}
                <div className="mt-5 space-y-2.5">
                  {order.status === 'quoted' && confirmDeclineId !== order.id && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAccept(order)}
                        className="min-h-[44px] rounded-xl bg-[#0B4F5C] px-4 text-sm font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors"
                      >
                        {t.acceptQuote}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeclineId(order.id)}
                        className="min-h-[44px] rounded-xl border border-[#DCE4E6] bg-white px-4 text-sm font-semibold text-[#A62E2E] hover:bg-[#F6F8F8] disabled:opacity-60 transition-colors"
                      >
                        {t.declineQuote}
                      </button>
                    </div>
                  )}

                  {order.status === 'quoted' && confirmDeclineId === order.id && (
                    <div className="rounded-xl bg-[#F6F8F8] p-3.5 space-y-3">
                      <p className="text-xs font-medium text-[#111C20]">{t.confirmDecline}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDecline(order)}
                          className="min-h-[40px] rounded-lg bg-[#A62E2E] px-3 text-xs font-semibold text-white hover:bg-[#8A2424] transition-colors"
                        >
                          {t.confirm}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeclineId(null)}
                          className="min-h-[40px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs font-semibold text-[#111C20]"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#128C4A]/35 bg-[#128C4A]/5 px-4 text-sm font-semibold text-[#0E703B] hover:bg-[#128C4A]/10 transition-colors"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.openWhatsApp}</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
