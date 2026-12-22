import React, { useRef, useState } from 'react';
import { AlertCircle, Upload, CheckCircle2, X, Loader2 } from 'lucide-react';
import {
  compressImageFile,
  formatBytes,
  type CompressedImageResult,
} from '../lib/imageCompress';

interface ImageUploaderProps {
  label: string;
  helperText?: string;
  value: CompressedImageResult | null;
  onChange: (result: CompressedImageResult | null) => void;
  existingPreviewUrl?: string;
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxBytes?: number;
  forceJpeg?: boolean;
  strictDataUrlLimit?: boolean;
  accept?: string;
  allowedMimeTypes?: string[];
  validateImage?: (result: CompressedImageResult) => Promise<string | null>;
  warnImage?: (result: CompressedImageResult) => Promise<string | null>;
  validatingLabel?: string;
  onValidatingChange?: (validating: boolean) => void;
}

export function ImageUploader({
  label,
  helperText = 'Compressed client-side to WebP/JPEG (< 200 KB) before upload.',
  value,
  onChange,
  existingPreviewUrl,
  maxWidth = 900,
  maxHeight,
  quality = 0.65,
  maxBytes,
  forceJpeg = false,
  strictDataUrlLimit = false,
  accept = 'image/*',
  allowedMimeTypes,
  validateImage,
  warnImage,
  validatingLabel = 'Verifying screenshot...',
  onValidatingChange,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const validationSeqRef = useRef(0);
  const [compressing, setCompressing] = useState(false);
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const busy = compressing || validating;

  const setValidatingState = (next: boolean) => {
    setValidating(next);
    onValidatingChange?.(next);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const seq = ++validationSeqRef.current;
    setError(null);
    setWarning(null);
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth,
        maxHeight,
        quality,
        maxBytes,
        forceJpeg,
        strictDataUrlLimit,
        allowedMimeTypes,
      });
      if (seq !== validationSeqRef.current) return;
      setCompressing(false);

      if (validateImage) {
        setValidatingState(true);
        const validationError = await validateImage(compressed);
        if (seq !== validationSeqRef.current) return;
        if (validationError) {
          onChange(null);
          setError(validationError);
          return;
        }
      }

      onChange(compressed);

      if (warnImage) {
        setValidatingState(true);
        try {
          const warningMsg = await warnImage(compressed);
          if (seq === validationSeqRef.current && warningMsg) {
            setWarning(warningMsg);
          }
        } catch {
          // Silently ignore unreachable automated checks
        }
      }
    } catch (err) {
      if (seq === validationSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Image upload failed.');
        onChange(null);
      }
    } finally {
      if (seq === validationSeqRef.current) {
        setCompressing(false);
        setValidatingState(false);
      }
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const previewUrl = value?.dataUrl || existingPreviewUrl || null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-medium text-slate-200">{label}</label>
        {value && (
          <span className="text-xs font-mono tabular-nums text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {formatBytes(value.byteSize)} · {value.width}×{value.height}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="sr-only"
        aria-label={label}
      />

      {previewUrl ? (
        <div className="relative rounded-xl overflow-hidden border border-[#2E3646] bg-[#0C0E13]">
          <img
            src={previewUrl}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-full max-h-60 object-contain bg-[#0C0E13]"
          />
          <div className="p-3 bg-[#11141B] border-t border-[#242A37] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={compressing}
              className="text-xs font-medium text-slate-200 hover:text-white px-3 py-2 rounded-lg bg-[#1F2532] border border-[#2E3646] transition-colors disabled:opacity-50"
            >
              {validating ? validatingLabel : 'Replace Screenshot'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  validationSeqRef.current += 1;
                  onChange(null);
                  setError(null);
                  setWarning(null);
                  setValidatingState(false);
                }}
                disabled={compressing}
                aria-label="Remove screenshot"
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 hover:text-accent-bright px-2.5 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className={`w-full min-h-[116px] rounded-xl border border-dashed transition-colors p-5 flex flex-col items-center justify-center gap-2 text-center ${
            error
              ? 'border-rose-500/80 bg-rose-950/20 hover:bg-rose-950/30'
              : 'border-[#2E3646] hover:border-accent/70 bg-[#0C0E13]/80 hover:bg-[#11141B]'
          }`}
        >
          {busy ? (
            <>
              <Loader2 className="w-6 h-6 text-accent animate-spin" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-200">
                {validating ? validatingLabel : 'Compressing screenshot...'}
              </span>
            </>
          ) : (
            <>
              <Upload className="w-6 h-6 text-slate-400" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-200">
                Tap to select image
              </span>
              <span className="text-xs text-slate-400">{helperText}</span>
            </>
          )}
        </button>
      )}

      {warning && !error && (
        <div
          role="status"
          className="rounded-xl bg-amber-950/50 border border-amber-700/70 px-3.5 py-2.5 text-xs font-medium text-amber-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
          <span>{warning}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-950/60 border border-rose-700/80 px-3.5 py-2.5 text-xs font-medium text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
