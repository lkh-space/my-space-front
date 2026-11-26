import React, { useCallback, useMemo } from 'react';
import CodeMirror, { EditorView, ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { useAssetUpload } from './useAssetUpload';

interface MarkdownCodeEditorProps {
  value: string;
  onChange: (val: string) => void;
  documentId?: string;
  className?: string;
  readOnly?: boolean;
}

export const MarkdownCodeEditor: React.FC<MarkdownCodeEditorProps> = ({
  value,
  onChange,
  documentId,
  className = '',
  readOnly = false,
}) => {
  const editorRef = React.useRef<ReactCodeMirrorRef>(null);

  // 커서 위치 또는 텍스트 끝에 텍스트 삽입
  const handleInsertText = useCallback(
    (textToInsert: string) => {
      const view = editorRef.current?.view;
      if (view) {
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: textToInsert },
          selection: { anchor: from + textToInsert.length },
        });
        view.focus();
      } else {
        onChange(value + textToInsert);
      }
    },
    [onChange, value],
  );

  const { isUploading, uploadError, handlePaste, handleDrop } = useAssetUpload({
    documentId,
    onInsertMarkdown: handleInsertText,
  });

  // CodeMirror Clean Light Mode 테마 (DESIGN.md 토큰 기준)
  const customTheme = useMemo(
    () =>
      EditorView.theme(
        {
          '&': {
            backgroundColor: 'var(--color-surface-panel, #FFFFFF)',
            color: 'var(--color-text-primary, #20242C)',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
            height: '100%',
          },
          '.cm-content': {
            caretColor: 'var(--color-action-primary, #2457D6)',
            padding: '12px 16px',
            lineHeight: '20px',
          },
          '.cm-cursor': {
            borderLeftColor: 'var(--color-action-primary, #2457D6)',
            borderLeftWidth: '2px',
          },
          '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
            {
              backgroundColor: 'var(--color-surface-active, #EEF2FF) !important',
            },
          '.cm-gutters': {
            backgroundColor: 'var(--color-surface-canvas, #F7F8FA)',
            color: 'var(--color-text-secondary, #596273)',
            borderRight: '1px solid var(--color-border-subtle, #DDE2EA)',
            paddingRight: '8px',
          },
          '.cm-lineNumbers .cm-gutterElement': {
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            minWidth: '28px',
            textAlign: 'right',
            paddingRight: '8px',
          },
          '.cm-activeLine': {
            backgroundColor: 'var(--color-surface-hover, #F8FAFC)',
          },
          '.cm-activeLineGutter': {
            backgroundColor: 'var(--color-surface-active, #EEF2FF)',
            color: 'var(--color-action-primary, #2457D6)',
          },
        },
        { dark: false },
      ),
    [],
  );

  return (
    <div
      className={`markdown-code-editor-wrap relative h-full flex flex-col ${className}`}
      onPaste={handlePaste}
      onDrop={handleDrop}
    >
      {/* Uploading Status Overlay */}
      {isUploading && (
        <div className="absolute top-2 right-4 z-20 px-3 py-1.5 rounded-lg bg-surface border border-outline-variant text-xs text-primary flex items-center gap-2 shadow-sm animate-pulse">
          <span className="material-symbols-outlined text-sm animate-spin">
            progress_activity
          </span>
          <span>이미지 업로드 중...</span>
        </div>
      )}

      {/* Upload Error Banner */}
      {uploadError && (
        <div
          role="alert"
          className="px-4 py-2 border-b text-xs flex items-center justify-between"
          style={{
            backgroundColor: 'var(--color-status-danger-bg)',
            borderColor: 'var(--color-status-danger)',
            color: 'var(--color-status-danger)',
          }}
        >
          <span>{uploadError}</span>
        </div>
      )}

      <CodeMirror
        ref={editorRef}
        value={value}
        height="100%"
        theme={customTheme}
        extensions={[markdown(), EditorView.lineWrapping]}
        onChange={onChange}
        readOnly={readOnly}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: true,
          highlightActiveLine: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: true,
          foldGutter: false,
        }}
      />
    </div>
  );
};
