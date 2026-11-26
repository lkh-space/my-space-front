import { useState, useCallback } from 'react';
import { uploadAsset } from '../../../entities/markdown';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
];

interface UseAssetUploadOptions {
  documentId?: string;
  onInsertMarkdown: (markdownText: string) => void;
}

export function useAssetUpload({
  documentId,
  onInsertMarkdown,
}: UseAssetUploadOptions) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const processAndUploadFile = useCallback(
    async (file: File) => {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setUploadError('지원하지 않는 이미지 형식입니다. (PNG, JPEG, WebP 지원)');
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setUploadError('이미지 크기는 최대 10MB까지 가능합니다.');
        return;
      }

      setIsUploading(true);
      setUploadError(null);

      try {
        const result = await uploadAsset(file, documentId);
        const imageMarkdown = `\n![${result.filename || file.name || 'image'}](${result.url})\n`;
        onInsertMarkdown(imageMarkdown);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.';
        setUploadError(msg);
      } finally {
        setIsUploading(false);
      }
    },
    [documentId, onInsertMarkdown],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent | ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            void processAndUploadFile(file);
            break;
          }
        }
      }
    },
    [processAndUploadFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent | DragEvent) => {
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;

      for (let i = 0; i < files.length; i++) {
        if (files[i].type.startsWith('image/')) {
          e.preventDefault();
          void processAndUploadFile(files[i]);
          break;
        }
      }
    },
    [processAndUploadFile],
  );

  return {
    isUploading,
    uploadError,
    handlePaste,
    handleDrop,
    processAndUploadFile,
  };
}
