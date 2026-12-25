import React, { useEffect, useRef, useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Camera,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { COPY } from '../lib/i18n';
import { compressImageToDataUrl } from '../lib/imageUpload';
import { isSafeHttpUrl } from '../lib/schedule';
import { FIELD_LIMITS, type Language, type OrderRecord } from '../types';

type PhotoKind = 'before' | 'after';

interface PhotoLightboxProps {
  src: string;
  label: string;
  onClose: () => void;
}

const PhotoLightbox: React.FC<PhotoLightboxProps> = ({ src, label, onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    role="dialog"
    aria-modal="true"
    onClick={onClose}
  >
    <div
      className="relative max-w-3xl w-full flex flex-col items-center gap-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="w-full flex items-center justify-between text-white">
        <span className="text-sm font-semibold">{label}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <img
        src={src}
        alt={label}
        className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain bg-black"
      />
    </div>
  </div>
);

interface AdminOrderPhotoUploaderProps {
  lang: Language;
  order: OrderRecord;
}

export const AdminOrderPhotoUploader: React.FC<AdminOrderPhotoUploaderProps> = ({
  lang,
  order,
}) => {
  const t = COPY[lang];
  const [photos, setPhotos] = useState<{ before?: string; after?: string }>({});
  const [loading, setLoading] = useState(true);
  const [uploadingKind, setUploadingKind] = useState<PhotoKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [showUrlFallback, setShowUrlFallback] = useState(false);
  const [beforeUrl, setBeforeUrl] = useState(order.beforePhotoUrl ?? '');
  const [afterUrl, setAfterUrl] = useState(order.afterPhotoUrl ?? '');
  const [savingUrls, setSavingUrls] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null);

  const beforeCamRef = useRef<HTMLInputElement>(null);
  const beforeGalRef = useRef<HTMLInputElement>(null);
  const afterCamRef = useRef<HTMLInputElement>(null);
  const afterGalRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const loadPhotos = async () => {
      setLoading(true);
      try {
        const [beforeSnap, afterSnap] = await Promise.all([
          getDoc(doc(db, 'orders', order.id, 'photos', 'before')),
          getDoc(doc(db, 'orders', order.id, 'photos', 'after')),
        ]);
        if (!active) return;
        const next: { before?: string; after?: string } = {};
        if (beforeSnap.exists() && typeof beforeSnap.data().dataUrl === 'string') {
          next.before = beforeSnap.data().dataUrl as string;
        }
        if (afterSnap.exists() && typeof afterSnap.data().dataUrl === 'string') {
          next.after = afterSnap.data().dataUrl as string;
        }
        setPhotos(next);
      } catch {
        // Non-blocking initial load
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPhotos();
    return () => {
      active = false;
    };
  }, [order.id]);

  const handleFileChosen = async (kind: PhotoKind, file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setUploadingKind(kind);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      await setDoc(doc(db, 'orders', order.id, 'photos', kind), {
        kind,
        dataUrl,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'orders', order.id), {
        [kind === 'before' ? 'hasBeforePhoto' : 'hasAfterPhoto']: true,
        updatedAt: serverTimestamp(),
      });
      setPhotos((prev) => ({ ...prev, [kind]: dataUrl }));
      setSavedMsg(t.photosSaved);
      window.setTimeout(() => setSavedMsg(null), 2500);
    } catch (error) {
      setErrorMsg(t.photoUploadError);
      try {
        handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}/photos/${kind}`);
      } catch {
        // Logged with context
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleDeletePhoto = async (kind: PhotoKind) => {
    setErrorMsg(null);
    setUploadingKind(kind);
    try {
      await deleteDoc(doc(db, 'orders', order.id, 'photos', kind));
      await updateDoc(doc(db, 'orders', order.id), {
        [kind === 'before' ? 'hasBeforePhoto' : 'hasAfterPhoto']: false,
        updatedAt: serverTimestamp(),
      });
      setPhotos((prev) => {
        const next = { ...prev };
        delete next[kind];
        return next;
      });
    } catch (error) {
      setErrorMsg(t.photoUploadError);
      try {
        handleFirestoreError(error, OperationType.DELETE, `orders/${order.id}/photos/${kind}`);
      } catch {
        // Logged with context
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleSaveUrls = async () => {
    const cleanBefore = beforeUrl.trim().slice(0, FIELD_LIMITS.photoUrlMax);
    const cleanAfter = afterUrl.trim().slice(0, FIELD_LIMITS.photoUrlMax);
    if ((cleanBefore && !isSafeHttpUrl(cleanBefore)) || (cleanAfter && !isSafeHttpUrl(cleanAfter))) {
      setErrorMsg(t.invalidUrlError);
      return;
    }
    setErrorMsg(null);
    setSavingUrls(true);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        beforePhotoUrl: cleanBefore,
        afterPhotoUrl: cleanAfter,
        updatedAt: serverTimestamp(),
      });
      setSavedMsg(t.photosSaved);
      window.setTimeout(() => setSavedMsg(null), 2500);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setSavingUrls(false);
    }
  };

  const renderSlot = (
    kind: PhotoKind,
    label: string,
    camRef: React.RefObject<HTMLInputElement | null>,
    galRef: React.RefObject<HTMLInputElement | null>,
    externalUrl?: string,
  ) => {
    const uploadedSrc = photos[kind];
    const isBusy = uploadingKind === kind;

    return (
      <div className="rounded-xl bg-white border border-[#DCE4E6] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#111C20]">{label}</span>
          {uploadedSrc && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleDeletePhoto(kind)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A62E2E] hover:underline disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              <span>{t.photoRemove}</span>
            </button>
          )}
        </div>

        {/* Hidden native inputs: Camera + Gallery */}
        <input
          ref={camRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = '';
            void handleFileChosen(kind, f);
          }}
        />
        <input
          ref={galRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = '';
            void handleFileChosen(kind, f);
          }}
        />

        {loading ? (
          <div className="flex h-24 items-center justify-center rounded-lg bg-[#F6F8F8] text-xs text-[#516167]">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : uploadedSrc ? (
          <button
            type="button"
            onClick={() => setLightbox({ src: uploadedSrc, label })}
            className="group relative block w-full overflow-hidden rounded-lg border border-[#DCE4E6]"
          >
            <img
              src={uploadedSrc}
              alt={label}
              className="h-32 w-full object-cover transition-transform group-hover:scale-[1.02]"
            />
            <span className="absolute bottom-1.5 end-1.5 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
              {t.photoViewFull}
            </span>
          </button>
        ) : isSafeHttpUrl(externalUrl) ? (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-16 items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#0B4F5C]/40 bg-[#E8F2F4]/40 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4]"
          >
            <span>{label}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => camRef.current?.click()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#0B4F5C] px-2.5 text-xs font-semibold text-white hover:bg-[#073842] disabled:opacity-60 transition-colors"
          >
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <Camera className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{isBusy ? t.photoUploading : t.photoTakeCamera}</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => galRef.current?.click()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E6] bg-[#F6F8F8] px-2.5 text-xs font-semibold text-[#111C20] hover:bg-[#E8F2F4] disabled:opacity-60 transition-colors"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[#0B4F5C] shrink-0" />
            <span>{t.photoChooseGallery}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl bg-[#F6F8F8] border border-[#DCE4E6] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#111C20]">{t.photosHeading}</span>
        {savedMsg && <span className="text-xs font-semibold text-[#128C4A]">{savedMsg}</span>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {renderSlot('before', t.beforePhotoLabel, beforeCamRef, beforeGalRef, order.beforePhotoUrl)}
        {renderSlot('after', t.afterPhotoLabel, afterCamRef, afterGalRef, order.afterPhotoUrl)}
      </div>

      {errorMsg && <p className="text-xs font-semibold text-[#A62E2E]">{errorMsg}</p>}

      <button
        type="button"
        onClick={() => setShowUrlFallback((v) => !v)}
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#516167] hover:text-[#0B4F5C] transition-colors"
      >
        <Link2 className="h-3 w-3" />
        <span>{t.photoOptionalLink}</span>
      </button>

      {showUrlFallback && (
        <div className="space-y-2 pt-1">
          <input
            type="url"
            dir="ltr"
            maxLength={FIELD_LIMITS.photoUrlMax}
            value={beforeUrl}
            onChange={(e) => setBeforeUrl(e.target.value)}
            placeholder={`${t.beforePhotoUrlLabel} (${t.photoUrlPlaceholder})`}
            className="w-full min-h-[38px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs"
          />
          <input
            type="url"
            dir="ltr"
            maxLength={FIELD_LIMITS.photoUrlMax}
            value={afterUrl}
            onChange={(e) => setAfterUrl(e.target.value)}
            placeholder={`${t.afterPhotoUrlLabel} (${t.photoUrlPlaceholder})`}
            className="w-full min-h-[38px] rounded-lg border border-[#DCE4E6] bg-white px-3 text-xs"
          />
          <button
            type="button"
            disabled={savingUrls}
            onClick={() => void handleSaveUrls()}
            className="min-h-[36px] rounded-lg bg-[#0B4F5C] px-3.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {t.savePhotos}
          </button>
        </div>
      )}

      {lightbox && (
        <PhotoLightbox
          src={lightbox.src}
          label={lightbox.label}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};

interface CustomerOrderPhotosViewerProps {
  lang: Language;
  order: OrderRecord;
}

export const CustomerOrderPhotosViewer: React.FC<CustomerOrderPhotosViewerProps> = ({
  lang,
  order,
}) => {
  const t = COPY[lang];
  const [photos, setPhotos] = useState<{ before?: string; after?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null);

  const hasBeforeUrl = isSafeHttpUrl(order.beforePhotoUrl);
  const hasAfterUrl = isSafeHttpUrl(order.afterPhotoUrl);
  const updatedMs = order.updatedAt?.toMillis?.() ?? 0;
  const flaggedPhoto = Boolean(order.hasBeforePhoto || order.hasAfterPhoto);
  const shouldAutoCheck = order.status !== 'declined';

  const loadPhotos = async () => {
    setLoading(true);
    try {
      const [beforeSnap, afterSnap] = await Promise.all([
        getDoc(doc(db, 'orders', order.id, 'photos', 'before')),
        getDoc(doc(db, 'orders', order.id, 'photos', 'after')),
      ]);
      const next: { before?: string; after?: string } = {};
      if (beforeSnap.exists() && typeof beforeSnap.data().dataUrl === 'string') {
        next.before = beforeSnap.data().dataUrl as string;
      }
      if (afterSnap.exists() && typeof afterSnap.data().dataUrl === 'string') {
        next.after = afterSnap.data().dataUrl as string;
      }
      setPhotos(next);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.GET, `orders/${order.id}/photos`);
      } catch {
        // Non-blocking error report
      }
      setPhotos({});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (shouldAutoCheck || flaggedPhoto) {
      void loadPhotos();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, order.hasBeforePhoto, order.hasAfterPhoto, updatedMs, shouldAutoCheck]);

  const hasUploaded = Boolean(photos?.before || photos?.after);
  if (!hasUploaded && !hasBeforeUrl && !hasAfterUrl && !flaggedPhoto && !loading) {
    return null;
  }

  return (
    <div className="mt-4 border-t border-[#EEF2F3] pt-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#111C20]">{t.photosHeading}</p>
        {!loading && (
          <button
            type="button"
            onClick={() => void loadPhotos()}
            className="text-[11px] font-semibold text-[#0B4F5C] hover:underline"
          >
            {hasUploaded ? t.photoRefreshBtn : t.photoLoadBtn}
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[#516167]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{t.loadingOrders}</span>
        </div>
      ) : hasUploaded || hasBeforeUrl || hasAfterUrl ? (
        <div className="space-y-2.5">
          {hasUploaded && (
            <div className="grid grid-cols-2 gap-2.5">
              {photos?.before && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox({ src: photos.before!, label: t.beforePhotoLabel })
                  }
                  className="group relative overflow-hidden rounded-xl border border-[#DCE4E6]"
                >
                  <img
                    src={photos.before}
                    alt={t.beforePhotoLabel}
                    className="h-28 w-full object-cover transition-transform group-hover:scale-[1.03]"
                  />
                  <span className="absolute bottom-1.5 start-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {t.beforePhotoLabel}
                  </span>
                </button>
              )}
              {photos?.after && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox({ src: photos.after!, label: t.afterPhotoLabel })
                  }
                  className="group relative overflow-hidden rounded-xl border border-[#DCE4E6]"
                >
                  <img
                    src={photos.after}
                    alt={t.afterPhotoLabel}
                    className="h-28 w-full object-cover transition-transform group-hover:scale-[1.03]"
                  />
                  <span className="absolute bottom-1.5 start-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {t.afterPhotoLabel}
                  </span>
                </button>
              )}
            </div>
          )}

          {(hasBeforeUrl || hasAfterUrl) && (
            <div className="flex flex-wrap gap-2">
              {hasBeforeUrl && (
                <a
                  href={order.beforePhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                >
                  <span>{t.beforePhotoLabel}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {hasAfterUrl && (
                <a
                  href={order.afterPhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4E6] px-3 text-xs font-semibold text-[#0B4F5C] hover:bg-[#E8F2F4] transition-colors"
                >
                  <span>{t.afterPhotoLabel}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-[#516167]">{t.photoNoneSaved}</p>
      )}

      {lightbox && (
        <PhotoLightbox
          src={lightbox.src}
          label={lightbox.label}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
