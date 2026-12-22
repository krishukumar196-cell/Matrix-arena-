export interface CompressedImageResult {
  dataUrl: string;
  byteSize: number;
  width: number;
  height: number;
  format: 'image/webp' | 'image/jpeg';
}

export const MAX_IMAGE_BYTES = 200 * 1024; // Strictly under 200 KB for Spark plan Firestore proofs
export const DEFAULT_MAX_WIDTH = 900;
export const DEFAULT_QUALITY = 0.65;

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function renderToDataUrl(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  quality: number,
  forceJpeg = false,
): { dataUrl: string; format: 'image/webp' | 'image/jpeg' } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('HTML5 Canvas 2D context is unavailable in this browser.');
  }
  ctx.fillStyle = '#07080A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const jpegUrl = canvas.toDataURL('image/jpeg', quality);
  if (forceJpeg) {
    return { dataUrl: jpegUrl, format: 'image/jpeg' };
  }

  const webpUrl = canvas.toDataURL('image/webp', quality);

  // Use WebP when supported and smaller; fall back to JPEG otherwise
  if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= jpegUrl.length) {
    return { dataUrl: webpUrl, format: 'image/webp' };
  }
  return { dataUrl: jpegUrl, format: 'image/jpeg' };
}

/**
 * Compresses an uploaded image file client-side using HTML5 Canvas into WebP/JPEG.
 * Enforces max dimensions and byte size limits for Firestore proofs.
 */
export async function compressImageFile(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    maxBytes?: number;
    forceJpeg?: boolean;
    strictDataUrlLimit?: boolean;
    allowedMimeTypes?: string[];
  },
): Promise<CompressedImageResult> {
  const normalizedType = file.type.trim().toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : file.type.trim().toLowerCase();
  const allowedMimeTypes = options?.allowedMimeTypes?.map((t) =>
    t.trim().toLowerCase() === 'image/jpg' ? 'image/jpeg' : t.trim().toLowerCase(),
  );

  if (allowedMimeTypes && allowedMimeTypes.length > 0) {
    const ext = file.name.split('.').pop()?.trim().toLowerCase() || '';
    const extMimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    };
    const inferredMime = normalizedType || extMimeMap[ext] || '';
    if (!allowedMimeTypes.includes(inferredMime)) {
      throw new Error('Please upload a valid image file (PNG, JPEG, or WebP).');
    }
  } else if (!normalizedType.startsWith('image/')) {
    throw new Error('Please upload a valid image file (PNG, JPG, or WebP).');
  }

  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options?.maxHeight;
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_BYTES;
  const forceJpeg = options?.forceJpeg ?? false;
  const strictDataUrlLimit = options?.strictDataUrlLimit ?? false;
  let quality = options?.quality ?? DEFAULT_QUALITY;

  const img = await loadImageFromFile(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const widthScale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const heightScale = maxHeight && naturalHeight > maxHeight ? maxHeight / naturalHeight : 1;
  let scale = Math.min(widthScale, heightScale);
  let width = Math.max(1, Math.round(naturalWidth * scale));
  let height = Math.max(1, Math.round(naturalHeight * scale));

  let attempt = renderToDataUrl(img, width, height, quality, forceJpeg);
  let byteSize = estimateDataUrlBytes(attempt.dataUrl);

  const isOversized = (dataUrl: string, bytes: number) =>
    bytes >= maxBytes ||
    dataUrl.length >= 349000 ||
    (strictDataUrlLimit && dataUrl.length >= maxBytes);

  // Iteratively step down quality and then dimensions until strictly within size budget
  let safetyCounter = 0;
  while (isOversized(attempt.dataUrl, byteSize) && safetyCounter < 10) {
    safetyCounter += 1;
    if (quality > 0.35) {
      quality = Math.max(0.35, Number((quality - 0.08).toFixed(2)));
    } else {
      scale *= 0.8;
      width = Math.max(200, Math.round(naturalWidth * scale));
      height = Math.max(180, Math.round(naturalHeight * scale));
    }
    attempt = renderToDataUrl(img, width, height, quality, forceJpeg);
    byteSize = estimateDataUrlBytes(attempt.dataUrl);
  }

  if (isOversized(attempt.dataUrl, byteSize)) {
    throw new Error(
      `Compressed image is still too large (${formatBytes(byteSize)}). Please crop or choose a simpler screenshot.`,
    );
  }

  return {
    dataUrl: attempt.dataUrl,
    byteSize,
    width,
    height,
    format: attempt.format,
  };
}

export const MAX_AVATAR_BYTES = 90 * 1024; // Strictly under 90 KB (< 125 KB base64) for user doc avatarDataUrl

/**
 * Center-crops and compresses a user profile photo to a square 256x256 JPEG/WebP data URL.
 */
export async function compressAvatarImage(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid photo (JPG, PNG, or WebP).');
  }

  const img = await loadImageFromFile(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  const cropSide = Math.min(naturalWidth, naturalHeight);
  const sx = Math.max(0, Math.floor((naturalWidth - cropSide) / 2));
  const sy = Math.max(0, Math.floor((naturalHeight - cropSide) / 2));

  const renderSquare = (
    size: number,
    quality: number,
  ): { dataUrl: string; format: 'image/webp' | 'image/jpeg' } => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }
    ctx.fillStyle = '#07080A';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);

    const webpUrl = canvas.toDataURL('image/webp', quality);
    const jpegUrl = canvas.toDataURL('image/jpeg', quality);
    if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= jpegUrl.length) {
      return { dataUrl: webpUrl, format: 'image/webp' };
    }
    return { dataUrl: jpegUrl, format: 'image/jpeg' };
  };

  let size = 256;
  let quality = 0.82;
  let attempt = renderSquare(size, quality);
  let byteSize = estimateDataUrlBytes(attempt.dataUrl);

  let steps = 0;
  while ((byteSize >= MAX_AVATAR_BYTES || attempt.dataUrl.length >= 145000) && steps < 8) {
    steps += 1;
    if (quality > 0.45) {
      quality = Math.max(0.45, Number((quality - 0.1).toFixed(2)));
    } else {
      size = Math.max(128, Math.round(size * 0.8));
    }
    attempt = renderSquare(size, quality);
    byteSize = estimateDataUrlBytes(attempt.dataUrl);
  }

  if (byteSize >= MAX_AVATAR_BYTES || attempt.dataUrl.length >= 145000) {
    throw new Error('Selected photo is too large. Please pick a smaller image.');
  }

  return {
    dataUrl: attempt.dataUrl,
    byteSize,
    width: size,
    height: size,
    format: attempt.format,
  };
}
