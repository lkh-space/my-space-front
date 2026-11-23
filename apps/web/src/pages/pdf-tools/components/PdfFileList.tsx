import React from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { SortableFileList, type SortableFileItem } from '../../../shared/ui';
import { SelectedPdfFile } from '../types';

interface PdfFileListProps {
  files: SelectedPdfFile[];
  onRemoveFile: (id: string) => void;
  onClearFiles: () => void;
  onPasswordChange?: (id: string, password: string) => void;
  onReorderFiles?: (fromIndex: number, toIndex: number) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PdfFileList: React.FC<PdfFileListProps> = ({
  files,
  onRemoveFile,
  onClearFiles,
  onPasswordChange,
  onReorderFiles,
}) => {
  const { t } = useTranslation();
  if (files.length === 0) return null;

  const fileMap = new Map(files.map((file) => [file.id, file]));

  const sortableItems: SortableFileItem[] = files.map((file) => {
    const metaParts: string[] = [formatFileSize(file.size)];
    if (file.isInspecting) {
      metaParts.push(t('pdfTools.fileList.inspecting'));
    } else {
      if (file.pageCount !== undefined) {
        metaParts.push(t('pdfTools.fileList.pageCount', { count: file.pageCount }));
      }
      if (file.isEncrypted) {
        metaParts.push(t('pdfTools.fileList.encrypted'));
      }
    }

    return {
      id: file.id,
      name: file.name,
      meta: metaParts.join(' · '),
      status: file.error ? 'error' : 'idle',
      errorMessage: file.error,
    };
  });

  return (
    <div className="pdf-file-list-card">
      <div className="pdf-file-list-header">
        <h3>
          <span className="material-symbols-outlined">inventory_2</span>
          <span>
            {t('pdfTools.fileList.selectedCount', { count: files.length })}
          </span>
        </h3>
        <button
          type="button"
          className="header-action-btn"
          onClick={onClearFiles}
          title={t('pdfTools.fileList.clearAllTitle')}
        >
          <span className="material-symbols-outlined">delete_sweep</span>
          <span>{t('pdfTools.fileList.clearAllBtn')}</span>
        </button>
      </div>

      <SortableFileList
        items={sortableItems}
        onReorder={onReorderFiles ?? (() => undefined)}
        onRemove={onRemoveFile}
        ariaLabel="선택된 PDF 파일 목록"
        removeAriaLabel={(item) =>
          t('pdfTools.fileList.removeAria', { name: item.name })
        }
        renderItemFooter={(item) => {
          const original = fileMap.get(item.id);
          if (!original?.isEncrypted || !onPasswordChange) {
            return null;
          }
          return (
            <div className="pdf-password-field">
              <span className="material-symbols-outlined">lock</span>
              <input
                type="password"
                className="pdf-password-input"
                placeholder={t('pdfTools.fileList.passwordPlaceholder')}
                value={original.password || ''}
                onChange={(e) => onPasswordChange(original.id, e.target.value)}
                aria-label={t('pdfTools.fileList.passwordAria', {
                  name: original.name,
                })}
              />
            </div>
          );
        }}
      />
    </div>
  );
};

export default PdfFileList;
