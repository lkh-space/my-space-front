/**
 * @fileoverview 브라우저 Web Worker 스레드 내부에서 OffscreenCanvas + createImageBitmap으로
 * 이미지를 압축·리사이즈·포맷 변환하는 워커 엔트리입니다.
 */

import {
  IMAGE_MIME_BY_FORMAT,
  type SupportedImageFormat,
} from './imageValidation';

export interface WorkerImageRequest {
  id: string;
  buffer: ArrayBuffer;
  sourceFormat: SupportedImageFormat;
  targetFormat: SupportedImageFormat;
  quality: number;
  width?: number;
  height?: number;
  backgroundColor?: string;
}

export type WorkerImageResponse =
  | {
      type: 'progress';
      id: string;
      percent: number;
    }
  | {
      type: 'result';
      id: string;
      buffer: ArrayBuffer;
      actualMime: string;
      width: number;
      height: number;
      fallbackUsed: boolean;
    }
  | {
      type: 'error';
      id: string;
      message: string;
    };

interface WorkerScopeAdapter {
  onmessage: ((event: MessageEvent<WorkerImageRequest>) => void) | null;
  postMessage: (message: WorkerImageResponse, transfer?: Transferable[]) => void;
}

const workerScope = globalThis as unknown as WorkerScopeAdapter;

workerScope.onmessage = async (event: MessageEvent<WorkerImageRequest>) => {
  const req = event.data;

  const postProgress = (percent: number) => {
    workerScope.postMessage({
      type: 'progress',
      id: req.id,
      percent,
    });
  };

  try {
    postProgress(15);

    const sourceMime = IMAGE_MIME_BY_FORMAT[req.sourceFormat];
    const targetMime = IMAGE_MIME_BY_FORMAT[req.targetFormat];
    const inputBlob = new Blob([req.buffer], { type: sourceMime });

    const bitmap = await createImageBitmap(inputBlob);
    const outWidth = Math.max(1, Math.round(req.width ?? bitmap.width));
    const outHeight = Math.max(1, Math.round(req.height ?? bitmap.height));

    postProgress(45);

    const canvas = new OffscreenCanvas(outWidth, outHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('Web Worker 2D 그래픽 컨텍스트를 초기화하지 못했습니다.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (req.targetFormat === 'jpeg') {
      ctx.fillStyle = req.backgroundColor || '#FFFFFF';
      ctx.fillRect(0, 0, outWidth, outHeight);
    }

    ctx.drawImage(bitmap, 0, 0, outWidth, outHeight);
    bitmap.close();

    postProgress(75);

    const clampedQuality = Math.max(0.01, Math.min(1, req.quality / 100));
    const blobOptions: ImageEncodeOptions =
      req.targetFormat === 'png'
        ? { type: targetMime }
        : { type: targetMime, quality: clampedQuality };

    const outBlob = await canvas.convertToBlob(blobOptions);
    const outBuffer = await outBlob.arrayBuffer();
    const fallbackUsed =
      Boolean(outBlob.type) &&
      outBlob.type.toLowerCase() !== targetMime.toLowerCase();

    postProgress(100);

    workerScope.postMessage(
      {
        type: 'result',
        id: req.id,
        buffer: outBuffer,
        actualMime: outBlob.type || targetMime,
        width: outWidth,
        height: outHeight,
        fallbackUsed,
      },
      [outBuffer],
    );
  } catch (err) {
    workerScope.postMessage({
      type: 'error',
      id: req.id,
      message:
        err instanceof Error
          ? err.message
          : '이미지 처리 중 예기치 않은 오류가 발생했습니다.',
    });
  }
};
