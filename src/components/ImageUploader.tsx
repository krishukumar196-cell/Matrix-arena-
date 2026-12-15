import React, { useRef, useState } from 'react';
import { Upload, CheckCircle2, X, Loader2 } from 'lucide-react';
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
  quality?: number;
}

export function ImageUploader({
  label,
  helperText = 'Compressed client-side to WebP/JPEG (< 200 KB) before upload.',
  value,
  onChange,
  existingPreviewUrl,
  maxWidth = 900,
  quality = 0.65,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, { maxWidth, quality });
      onChange(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image compression failed.');
      onChange(null);
    } finally {
      setCompressing(false);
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
        accept="image/*"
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
              className="text-xs font-medium text-slate-200 hover:text-white px-3 py-2 rounded-lg bg-[#1F2532] border border-[#2E3646] transition-colors"
            >
              Replace Screenshot
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange(null)}
                aria-label="Remove screenshot"
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 hover:text-[#D9FF6E] px-2.5 py-2 rounded-lg transition-colors"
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
          disabled={compressing}
          className="w-full min-h-[116px] rounded-xl border border-dashed border-[#2E3646] hover:border-[#C6FF2E]/70 bg-[#0C0E13]/80 hover:bg-[#11141B] transition-colors p-5 flex flex-col items-center justify-center gap-2 text-center"
        >
          {compressing ? (
            <>
              <Loader2 className="w-6 h-6 text-[#C6FF2E] animate-spin" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-200">
                Compressing screenshot...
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

      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
