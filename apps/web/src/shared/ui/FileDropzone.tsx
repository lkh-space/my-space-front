import React, { useRef, useState } from 'react';
import { Button } from './Button';
import { InlineCallout } from './InlineCallout';
import { StatusBadge } from './StatusBadge';
import './file-tools-ui.css';

export interface FileDropzoneProps {
  accept?: string;
  multiple?: boolean;
  maxFileSizeMb?: number;
  processingScopeLabel?: string;
  title?: string;
  description?: string;
  buttonLabel?: string;
  errorMessage?: string;
  disabled?: boolean;
  onFilesSelected: (files: File[]) => void;
  className?: string;
}

/**
 * DESIGN.md(DSN-006-09) 파일 드롭존 컴포넌트
 * - 테두리 2px dashed #737D8C, 드래그/호버 시 #2457D6 + #EEF2FF
 * - 로컬/서버 처리 범위 배지 및 최대 파일 크기 명시
 */
export const FileDropzone: React.FC<FileDropzoneProps> = ({
  accept,
  multiple = true,
  maxFileSizeMb = 50,
  processingScopeLabel = '로컬 브라우저 단독 처리',
  title = '여기에 파일을 끌어다 놓거나 버튼을 눌러 선택하세요',
  description,
  buttonLabel = '파일 선택',
  errorMessage,
  disabled = false,
  onFilesSelected,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleOpenPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      onFilesSelected(Array.from(fileList));
    }
    event.target.value = '';
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (disabled) return;

    const droppedFiles = Array.from(event.dataTransfer.files || []);
    if (droppedFiles.length > 0) {
      onFilesSelected(multiple ? droppedFiles : [droppedFiles[0]]);
    }
  };

  const sizeDescription =
    description ?? `파일당 최대 ${maxFileSizeMb}MB까지 지원합니다.`;

  return (
    <div
      className={`ui-dropzone ${isDragOver ? 'is-dragover' : ''} ${
        errorMessage ? 'has-error' : ''
      } ${disabled ? 'is-disabled' : ''} ${className}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
        aria-label={buttonLabel}
      />

      <div className="ui-dropzone-icon-box" aria-hidden="true">
        <span className="material-symbols-outlined">upload_file</span>
      </div>

      <p className="ui-dropzone-title">{title}</p>
      <p className="ui-dropzone-desc">{sizeDescription}</p>

      <div className="ui-dropzone-actions">
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={handleOpenPicker}
          leftIcon={<span className="material-symbols-outlined">add</span>}
        >
          {buttonLabel}
        </Button>

        {processingScopeLabel && (
          <StatusBadge variant="info" icon="shield_lock">
            {processingScopeLabel}
          </StatusBadge>
        )}
      </div>

      {errorMessage && (
        <div className="ui-dropzone-error">
          <InlineCallout variant="danger">{errorMessage}</InlineCallout>
        </div>
      )}
    </div>
  );
};

export default FileDropzone;
