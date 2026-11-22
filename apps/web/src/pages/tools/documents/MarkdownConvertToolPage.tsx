import React, { useEffect, useMemo, useState } from 'react';
import 'katex/dist/katex.min.css';
import {
  DEFAULT_MARKDOWN_SAMPLE,
  exportMarkdownAsHtml,
  injectMermaidSvgsIntoHtml,
  printMarkdownAsPdf,
  renderMarkdownToHtml,
  renderMermaidBlocksLight,
} from '../../../features/markdown-converter';
import {
  Button,
  FileDropzone,
  FixedResultPanel,
  SegmentedControl,
  StateView,
  StatusBadge,
  Textarea,
  useToast,
} from '../../../shared/ui';
import './markdown-convert.css';

type ViewMode = 'editor' | 'split' | 'preview';

const MAX_MD_FILE_SIZE_BYTES = 10 * 1024 * 1024;

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(reader.error ?? new Error('파일 내용을 읽지 못했습니다.'));
    reader.readAsText(file, 'utf-8');
  });
}

function stripMarkdownExtension(filename: string): string {
  return filename.replace(/\.(md|markdown|txt)$/i, '').trim() || 'markdown-document';
}

export const MarkdownConvertToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [markdown, setMarkdown] = useState(DEFAULT_MARKDOWN_SAMPLE);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [outputFilename, setOutputFilename] = useState('일회성 마크다운 변환 가이드');
  const [fileError, setFileError] = useState<string | undefined>(undefined);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [mermaidSvgs, setMermaidSvgs] = useState<Record<string, string>>({});

  const renderResult = useMemo(
    () => renderMarkdownToHtml(markdown),
    [markdown],
  );

  useEffect(() => {
    let cancelled = false;

    if (renderResult.mermaidBlocks.length === 0) {
      setMermaidSvgs({});
      return;
    }

    void renderMermaidBlocksLight(renderResult.mermaidBlocks).then((svgs) => {
      if (!cancelled) {
        setMermaidSvgs(svgs);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [renderResult.mermaidBlocks]);

  const previewHtml = useMemo(
    () => injectMermaidSvgsIntoHtml(renderResult.html, mermaidSvgs),
    [renderResult.html, mermaidSvgs],
  );

  const hasContent = markdown.trim().length > 0;

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    if (file.size > MAX_MD_FILE_SIZE_BYTES) {
      setFileError('마크다운 파일은 최대 10MB까지 불러올 수 있습니다.');
      return;
    }

    const validExt = /\.(md|markdown|txt)$/i.test(file.name);
    const validMime =
      !file.type ||
      file.type.startsWith('text/') ||
      file.type === 'application/octet-stream';
    if (!validExt && !validMime) {
      setFileError('.md, .markdown, .txt 형식의 텍스트 파일만 불러올 수 있습니다.');
      return;
    }

    try {
      const content = await readFileAsText(file);
      setFileError(undefined);
      setMarkdown(content);
      setLoadedFileName(file.name);
      setOutputFilename(stripMarkdownExtension(file.name));
      showToast({
        message: `"${file.name}" 파일을 불러왔습니다.`,
        variant: 'success',
      });
    } catch {
      setFileError('선택한 파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  const handleLoadSample = () => {
    setFileError(undefined);
    setLoadedFileName(null);
    setMarkdown(DEFAULT_MARKDOWN_SAMPLE);
    setOutputFilename('일회성 마크다운 변환 가이드');
    showToast({
      message: '기본 마크다운 예시를 불러왔습니다.',
      variant: 'info',
    });
  };

  const handleClearContent = () => {
    setFileError(undefined);
    setLoadedFileName(null);
    setMarkdown('');
    setOutputFilename('markdown-document');
  };

  const handleDownloadHtml = () => {
    if (!hasContent) return;
    const savedName = exportMarkdownAsHtml({
      filename: outputFilename || renderResult.title,
      title: renderResult.title,
      html: renderResult.html,
      mermaidSvgs,
    });
    showToast({
      message: `${savedName} 파일 다운로드를 시작했습니다.`,
      variant: 'success',
    });
  };

  const handlePrintPdf = () => {
    if (!hasContent) return;
    printMarkdownAsPdf({
      title: renderResult.title,
      html: renderResult.html,
      mermaidSvgs,
    });
    showToast({
      message: '인쇄 미리보기에서 "PDF로 저장"을 선택해 내보낼 수 있습니다.',
      variant: 'info',
    });
  };

  return (
    <div className="md-convert-page">
      <header className="md-convert-header">
        <div className="md-convert-heading">
          <div className="md-convert-title-row">
            <h1 className="md-convert-title">마크다운 변환</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 서버 미저장
            </StatusBadge>
          </div>
          <p className="md-convert-subtitle">
            노트 공간에 문서를 저장하지 않고 `.md` 파일이나 텍스트를 즉시 미리보고 독립 HTML 또는 PDF로 변환합니다.
          </p>
        </div>

        <div className="md-convert-actions">
          <SegmentedControl
            ariaLabel="편집 및 미리보기 화면 모드"
            size="sm"
            value={viewMode}
            onChange={(val) => setViewMode(val as ViewMode)}
            options={[
              { value: 'editor', label: '편집만' },
              { value: 'split', label: '나란히 보기' },
              { value: 'preview', label: '미리보기' },
            ]}
          />
          <Button variant="secondary" size="sm" onClick={handleLoadSample}>
            예시 불러오기
          </Button>
          <Button variant="ghost" size="sm" onClick={handleClearContent}>
            내용 비우기
          </Button>
        </div>
      </header>

      <FileDropzone
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        multiple={false}
        maxFileSizeMb={10}
        processingScopeLabel="100% 브라우저 로컬 · DB 미저장"
        title="변환할 .md / .markdown 파일을 끌어다 놓거나 선택하세요"
        description={
          loadedFileName
            ? `현재 불러온 파일: ${loadedFileName} (다시 선택하면 원문이 교체됩니다)`
            : '파일을 선택하지 않고 아래 에디터에 바로 붙여넣어도 됩니다. (최대 10MB)'
        }
        buttonLabel=".md 파일 열기"
        errorMessage={fileError}
        onFilesSelected={(selected) => {
          void handleFilesSelected(selected);
        }}
      />

      <div
        className={`md-convert-workspace ${
          viewMode !== 'split' ? 'is-single' : ''
        }`}
      >
        {(viewMode === 'editor' || viewMode === 'split') && (
          <section className="md-convert-panel" aria-label="마크다운 원문 편집">
            <div className="md-convert-panel-header">
              <h2 className="md-convert-panel-title">마크다운 원문</h2>
              <span className="md-convert-meta">
                {renderResult.lineCount.toLocaleString('ko-KR')}줄 ·{' '}
                {renderResult.wordCount.toLocaleString('ko-KR')}단어 ·{' '}
                {renderResult.charCount.toLocaleString('ko-KR')}자
              </span>
            </div>

            <Textarea
              aria-label="마크다운 원문 입력"
              monospace
              showCharCount
              rows={18}
              className="md-editor-textarea-wrap"
              style={{ minHeight: '420px' }}
              placeholder="# 제목을 입력하거나 마크다운 문서를 붙여넣으세요..."
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
            />
          </section>
        )}

        {(viewMode === 'preview' || viewMode === 'split') && (
          <section className="md-convert-panel" aria-label="문서 미리보기">
            <div className="md-convert-panel-header">
              <h2 className="md-convert-panel-title">변환 미리보기</h2>
              <StatusBadge variant="neutral">
                GFM · KaTeX · Mermaid 지원
              </StatusBadge>
            </div>

            {!hasContent ? (
              <StateView
                kind="empty"
                title="변환할 마크다운 내용을 입력해주세요"
                description="원문을 입력하거나 상단에서 .md 파일을 선택하면 실시간 HTML/PDF 미리보기가 생성됩니다."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleLoadSample}
                  >
                    예시 불러오기
                  </Button>
                }
              />
            ) : (
              <div
                className="md-preview-surface"
                aria-label="렌더링된 마크다운 결과"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            )}
          </section>
        )}
      </div>

      <FixedResultPanel
        visible
        summaryTitle="일회성 문서 내보내기"
        summaryMeta={
          hasContent
            ? `제목: ${renderResult.title} (${renderResult.charCount.toLocaleString('ko-KR')}자)`
            : '변환할 마크다운 본문을 입력하면 다운로드 버튼이 활성화됩니다.'
        }
        outputFilename={outputFilename}
        outputExtension=".html"
        outputFilenameLabel="HTML 출력 파일명"
        onOutputFilenameChange={setOutputFilename}
        secondaryAction={
          <Button
            variant="secondary"
            disabled={!hasContent}
            onClick={handlePrintPdf}
          >
            PDF 인쇄·저장
          </Button>
        }
        primaryAction={
          <Button
            variant="primary"
            disabled={!hasContent}
            onClick={handleDownloadHtml}
          >
            HTML 다운로드
          </Button>
        }
      />
    </div>
  );
};

export default MarkdownConvertToolPage;
