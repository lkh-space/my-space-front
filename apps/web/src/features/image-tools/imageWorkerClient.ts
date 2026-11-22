/**
 * @fileoverview 메인 스레드에서 이미지 Web Worker를 지연 로딩·조율하고,
 * 미지원 브라우저(구형 환경 등)에서는 HTMLCanvasElement 폴백으로 처리하는 클라이언트 브리지 (SCR-053~055, FN-013).
 */

import {
  IMAGE_FORMAT_LABEL,
  IMAGE_MIME_BY_FORMAT,
  readImageHeaderDimensions,
  type ImageDimensions,
  type SupportedImageFormat,
} from './imageValidation';
import type {
  WorkerImageRequest,
  WorkerImageResponse,
} from './imageProcessing.worker';

export interface ProcessImageOptions {
  sourceFormat: SupportedImageFormat;
  targetFormat: SupportedImageFormat;
  /** 1 ~ 100 */
  quality: number;
  width?: number;
  height?: number;
  backgroundColor?: string;
  onProgress?: (percent: number) => void;
}

export interface ProcessImageResult {
  buffer: ArrayBuffer;
  blob: Blob;
  actualMime: string;
  width: number;
  height: number;
  fallbackUsed: boolean;
  fallbackWarning: string | null;
}

interface PendingJob {
  resolve: (result: ProcessImageResult) => void;
  reject: (err: Error) => void;
  options: ProcessImageOptions;
}

let sharedWorker: Worker | null = null;
let jobSeq = 0;
const pendingJobs = new Map<string, PendingJob>();

function buildFallbackWarning(
  requestedFormat: SupportedImageFormat,
  actualMime: string,
  fallbackUsed: boolean,
): string | null {
  if (!fallbackUsed) return null;
  const requestedLabel = IMAGE_FORMAT_LABEL[requestedFormat];
  return `현재 브라우저가 ${requestedLabel} 직접 인코딩을 지원하지 않아 ${actualMime} 형식으로 대체 저장되었습니다.`;
}

function canUseModuleWorker(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap !== 'undefined'
  );
}

function ensureWorker(): Worker {
  if (sharedWorker) return sharedWorker;

  const worker = new Worker(
    new URL('./imageProcessing.worker.ts', import.meta.url),
    { type: 'module' },
  );

  worker.onmessage = (event: MessageEvent<WorkerImageResponse>) => {
    const msg = event.data;
    const job = pendingJobs.get(msg.id);
    if (!job) return;

    if (msg.type === 'progress') {
      job.options.onProgress?.(msg.percent);
      return;
    }

    pendingJobs.delete(msg.id);

    if (msg.type === 'error') {
      job.reject(new Error(msg.message));
      return;
    }

    const blob = new Blob([msg.buffer], { type: msg.actualMime });
    job.resolve({
      buffer: msg.buffer,
      blob,
      actualMime: msg.actualMime,
      width: msg.width,
      height: msg.height,
      fallbackUsed: msg.fallbackUsed,
      fallbackWarning: buildFallbackWarning(
        job.options.targetFormat,
        msg.actualMime,
        msg.fallbackUsed,
      ),
    });
  };

  worker.onerror = (event: ErrorEvent) => {
    const err = new Error(event.message || '이미지 Web Worker 실행 오류');
    for (const [id, job] of pendingJobs.entries()) {
      pendingJobs.delete(id);
      job.reject(err);
    }
    sharedWorker?.terminate();
    sharedWorker = null;
  };

  sharedWorker = worker;
  return worker;
}

/**
 * 활성화된 이미지 처리 Web Worker를 종료합니다.
 */
export function terminateImageWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  pendingJobs.clear();
}

/**
 * 헤더 메타데이터 또는 브라우저 ImageBitmap을 통해 이미지 해상도(가로·세로)를 조회합니다.
 */
export async function readImageDimensions(
  buffer: ArrayBuffer,
  format: SupportedImageFormat,
): Promise<ImageDimensions> {
  const fromHeader = readImageHeaderDimensions(buffer, format);
  if (fromHeader) return fromHeader;

  if (typeof createImageBitmap === 'function') {
    try {
      const blob = new Blob([buffer], { type: IMAGE_MIME_BY_FORMAT[format] });
      const bitmap = await createImageBitmap(blob);
      const dims = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dims;
    } catch {
      return { width: 0, height: 0 };
    }
  }

  return { width: 0, height: 0 };
}

async function processWithCanvasFallback(
  buffer: ArrayBuffer,
  options: ProcessImageOptions,
): Promise<ProcessImageResult> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('현재 실행 환경에서는 이미지 캔버스 인코딩을 지원하지 않습니다.');
  }

  options.onProgress?.(20);

  const sourceMime = IMAGE_MIME_BY_FORMAT[options.sourceFormat];
  const targetMime = IMAGE_MIME_BY_FORMAT[options.targetFormat];
  const inputBlob = new Blob([buffer], { type: sourceMime });
  const objectUrl = URL.createObjectURL(inputBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 디코딩하지 못했습니다.'));
      el.src = objectUrl;
    });

    const outWidth = Math.max(
      1,
      Math.round(options.width ?? (img.naturalWidth || 1)),
    );
    const outHeight = Math.max(
      1,
      Math.round(options.height ?? (img.naturalHeight || 1)),
    );

    options.onProgress?.(55);

    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D 컨텍스트를 생성하지 못했습니다.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (options.targetFormat === 'jpeg') {
      ctx.fillStyle = options.backgroundColor || '#FFFFFF';
      ctx.fillRect(0, 0, outWidth, outHeight);
    }
    ctx.drawImage(img, 0, 0, outWidth, outHeight);

    options.onProgress?.(85);

    const qualityVal =
      options.targetFormat === 'png'
        ? undefined
        : Math.max(0.01, Math.min(1, options.quality / 100));

    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('이미지 Blob 인코딩에 실패했습니다.'));
        },
        targetMime,
        qualityVal,
      );
    });

    const outBuffer = await outBlob.arrayBuffer();
    const actualMime = outBlob.type || targetMime;
    const fallbackUsed =
      actualMime.toLowerCase() !== targetMime.toLowerCase();

    options.onProgress?.(100);

    return {
      buffer: outBuffer,
      blob: outBlob,
      actualMime,
      width: outWidth,
      height: outHeight,
      fallbackUsed,
      fallbackWarning: buildFallbackWarning(
        options.targetFormat,
        actualMime,
        fallbackUsed,
      ),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Web Worker + Transferable ArrayBuffer를 우선 사용해 브라우저 로컬에서 이미지를 처리합니다.
 */
export async function processImageLocally(
  buffer: ArrayBuffer,
  options: ProcessImageOptions,
): Promise<ProcessImageResult> {
  if (!canUseModuleWorker()) {
    return processWithCanvasFallback(buffer, options);
  }

  const worker = ensureWorker();
  const id = `img-job-${++jobSeq}`;
  const transferableCopy = buffer.slice(0);

  return new Promise<ProcessImageResult>((resolve, reject) => {
    pendingJobs.set(id, { resolve, reject, options });

    const req: WorkerImageRequest = {
      id,
      buffer: transferableCopy,
      sourceFormat: options.sourceFormat,
      targetFormat: options.targetFormat,
      quality: options.quality,
      width: options.width,
      height: options.height,
      backgroundColor: options.backgroundColor,
    };

    try {
      worker.postMessage(req, [transferableCopy]);
    } catch (err) {
      pendingJobs.delete(id);
      reject(
        err instanceof Error
          ? err
          : new Error('Web Worker에 이미지 작업을 전달하지 못했습니다.'),
      );
    }
  });
}
