import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { useOptionalCurrentUser } from '../../../entities/auth';
import {
  DocumentDetail,
  FolderDto,
  deleteDocument,
  downloadMarkdown,
  exportDocumentPdf,
  markdownApi,
} from '../../../entities/markdown';
import { fetchSpaceSample, useGuestSandbox } from '../../../entities/sandbox';
import { MarkdownPreview, TocItem } from '../../../features/markdown/renderer/MarkdownPreview';
import { RevisionHistoryModal } from '../../../features/markdown/revision/RevisionHistoryModal';
import { Button, InlineCallout, ModalDialog, useOptionalToast } from '../../../shared/ui';
import { StickyToc } from '../components/StickyToc';
import {
  buildSandboxFolderTree,
  resolveNotesBasePath,
  toDocumentDetail,
} from '../utils/notesSandboxAdapter';

const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

interface MarkdownDetailViewProps {
  documentId?: string;
  onNavigateBack?: () => void;
  onNavigateEdit?: (id: string) => void;
}

export const MarkdownDetailView: React.FC<MarkdownDetailViewProps> = ({
  documentId: propDocumentId,
  onNavigateBack: propOnNavigateBack,
  onNavigateEdit: propOnNavigateEdit,
}) => {
  const { id: paramId } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const basePath = resolveNotesBasePath(location.pathname);

  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const sessionGeneration = auth?.sessionGeneration ?? 0;
  const registerSessionCleanup = auth?.registerSessionCleanup;
  const sandbox = useGuestSandbox();
  const toast = useOptionalToast();
  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;

  useEffect(() => {
    return registerSessionCleanup?.(() => {
      setDoc(null);
      setFolders([]);
      setActionError(null);
      setIsDeleteConfirmOpen(false);
    });
  }, [registerSessionCleanup]);

  const documentId = propDocumentId || paramId || '';
  const onNavigateBack = useCallback(() => {
    if (propOnNavigateBack) {
      propOnNavigateBack();
    } else {
      navigate(basePath);
    }
  }, [propOnNavigateBack, navigate, basePath]);

  const onNavigateEdit = useCallback(
    (id: string) => {
      if (propOnNavigateEdit) {
        propOnNavigateEdit(id);
      } else {
        navigate(`${basePath}/${id}/edit`);
      }
    },
    [propOnNavigateEdit, navigate, basePath]
  );

  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingDoc, setIsDeletingDoc] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [headings, setHeadings] = useState<TocItem[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRevisionModalOpen = Boolean(
    !isGuest && searchParams.get('modal') === 'version-diff',
  );
  const parsedVersionParam = Number.parseInt(
    searchParams.get('versionId') ?? '',
    10,
  );
  const historyInitialVersion = Number.isFinite(parsedVersionParam)
    ? parsedVersionParam
    : null;

  const openRevisionModal = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('modal', 'version-diff');
      return next;
    });
  }, [setSearchParams]);

  const closeRevisionModal = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('modal');
        next.delete('versionId');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 토스트 메시지 헬퍼
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2500);
  }, []);

  // 문서 및 폴더 데이터 로드
  const guestSampleHydratedRef = useRef(false);

  const loadDocumentData = useCallback(async () => {
    const capturedGen = sessionGenRef.current;
    if (isGuest) {
      if (!sandbox.isHydratedFromServer && !guestSampleHydratedRef.current) {
        guestSampleHydratedRef.current = true;
        try {
          const payload = await fetchSpaceSample('notes');
          if (sessionGenRef.current === capturedGen) {
            sandbox.store.applyServerSample('notes', payload);
          }
        } catch {
          // 번들 시드 유지
        }
      }
      if (sessionGenRef.current === capturedGen) {
        setLoading(false);
      }
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const [docRes, foldersRes] = await Promise.all([
        markdownApi.getDocument(documentId),
        markdownApi.getFolders(),
      ]);
      if (sessionGenRef.current !== capturedGen) return;
      setDoc(docRes);
      setFolders(foldersRes);
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) return;
      setError(err instanceof Error ? err.message : '문서를 불러오지 못했습니다.');
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setLoading(false);
      }
    }
  }, [documentId, isGuest, sandbox.isHydratedFromServer, sandbox.store]);

  useEffect(() => {
    void loadDocumentData();
  }, [loadDocumentData, sessionGeneration]);

  // GUEST 모드 시 샌드박스 스토어에서 실시간 파생
  useEffect(() => {
    if (!isGuest) {
      return;
    }
    const found = sandbox.notes.find((n) => n.id === documentId);
    if (found) {
      setDoc(toDocumentDetail(found));
      setFolders(buildSandboxFolderTree(sandbox.folders));
      setError(null);
    } else {
      setDoc(null);
      setError('체험 샌드박스에서 해당 노트를 찾을 수 없습니다.');
    }
  }, [isGuest, documentId, sandbox.notes, sandbox.folders]);

  // 폴더 이름 찾기 (중첩 트리 재귀 탐색)
  const currentFolderName = useMemo(() => {
    if (!doc?.folderId) return 'Documents / Root';
    const findName = (nodes: FolderDto[], targetId: string): string | null => {
      for (const node of nodes) {
        if (node.id === targetId) return node.name;
        if (node.children?.length) {
          const found = findName(node.children, targetId);
          if (found) return found;
        }
      }
      return null;
    };
    const folderName = findName(folders, doc.folderId);
    return folderName ? `Documents / ${folderName}` : 'Documents / Root';
  }, [doc, folders]);

  // 단어 수, 글자 수 및 읽기 시간 계산
  const { wordCount, charCount, readTimeDisplay } = useMemo(() => {
    if (!doc?.content) {
      return { wordCount: 0, charCount: 0, readTimeDisplay: '0 min read' };
    }
    const trimmed = doc.content.trim();
    const chars = trimmed.replace(/\s+/g, '').length;
    const words = trimmed.split(/\s+/).filter(Boolean).length;

    // 읽기 시간: 영문 200 wpm, 한글 450 cpm 기준 복합 계산
    const estimatedMinutes = Math.max(words / 200, chars / 450);

    let display = '';
    if (words === 0 || chars === 0) {
      display = '0 min read';
    } else if (words < 50 || estimatedMinutes < 0.8) {
      display = '< 1 min read (1분 미만)';
    } else {
      const minutes = Math.ceil(estimatedMinutes);
      display = `${minutes} min read (약 ${minutes}분)`;
    }

    return { wordCount: words, charCount: chars, readTimeDisplay: display };
  }, [doc?.content]);

  // 헤딩 변경 시 Intersection Observer 설정
  useEffect(() => {
    if (headings.length === 0) return;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveHeadingId(entry.target.id);
          }
        });
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
    );

    headings.forEach((h) => {
      const el = document.getElementById(h.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [headings]);

  // 마크다운 원본 클립보드 복사
  const handleCopyMarkdown = async () => {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(doc.content);
      showToast('마크다운 원본이 클립보드에 복사되었습니다.');
    } catch {
      showToast('클립보드 복사에 실패했습니다.');
    }
  };

  // PDF 파일 직접 다운로드 (window.print 배제, 렌더링된 다이어그램 및 수식 그래픽 포함)
  const handleExportPdf = async () => {
    if (!doc) return;
    if (isGuest) {
      downloadMarkdown({ title: doc.title, content: doc.content });
      toast?.showToast({
        variant: 'info',
        message: '체험 모드에서는 서버 PDF 생성 대신 .md 원본 파일을 내려받습니다.',
      });
      return;
    }
    const capturedGen = sessionGenRef.current;
    try {
      setActionError(null);
      setIsExportingPdf(true);
      await exportDocumentPdf(doc.id, `${doc.title || 'document'}.pdf`);
      if (sessionGenRef.current !== capturedGen) return;
      showToast('PDF 파일이 성공적으로 다운로드되었습니다.');
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      const msg = err instanceof Error ? err.message : 'PDF 다운로드에 실패했습니다.';
      setActionError(msg);
      toast?.showToast({ variant: 'danger', message: msg });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsExportingPdf(false);
      }
    }
  };

  // 문서 삭제 요청 (모달 확인 오픈)
  const handleDeleteDoc = async () => {
    if (!doc) return;
    if (isGuest) {
      sandbox.deleteNote(doc.id);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      onNavigateBack();
      return;
    }
    setActionError(null);
    setIsDeleteConfirmOpen(true);
  };

  const confirmDeleteDoc = async () => {
    if (!doc) return;
    const capturedGen = sessionGenRef.current;
    try {
      setIsDeletingDoc(true);
      await deleteDocument(doc.id, doc.currentVersion);
      if (sessionGenRef.current !== capturedGen) return;
      setIsDeleteConfirmOpen(false);
      toast?.showToast({
        variant: 'success',
        message: '문서가 삭제되었습니다.',
      });
      onNavigateBack();
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      const msg = err instanceof Error ? err.message : '문서 삭제 실패';
      setIsDeleteConfirmOpen(false);
      setActionError(msg);
      toast?.showToast({ variant: 'danger', message: msg });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsDeletingDoc(false);
      }
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-label-sm font-label-sm text-outline">
        <span className="material-symbols-outlined text-xl animate-spin mr-2">
          progress_activity
        </span>
        <p>문서를 불러오는 중입니다...</p>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-outline">
        <div className="w-12 h-12 rounded-full bg-error/10 border border-error/30 flex items-center justify-center text-error mb-4">
          <span className="material-symbols-outlined text-2xl">error</span>
        </div>
        <h3 className="text-headline-md font-headline-md font-semibold text-on-surface mb-2">
          문서를 찾을 수 없습니다
        </h3>
        <p className="text-body-sm font-body-sm text-outline mb-6">
          {error || '삭제되었거나 접근할 수 없는 문서입니다.'}
        </p>
        <button
          type="button"
          onClick={onNavigateBack}
          className="h-8 px-4 bg-surface-container-highest hover:bg-surface-bright text-on-surface text-label-md font-label-md rounded border border-outline-variant transition-colors"
        >
          문서 라이브러리로 돌아가기
        </button>
      </div>
    );
  }

  return (
    <div className="detail-view-container flex-1 flex flex-col min-h-screen bg-background text-on-surface">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 bg-surface-container-highest border border-outline-variant rounded shadow-2xl text-label-sm font-label-sm text-primary flex items-center gap-2 animate-fade-in">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          {toastMessage}
        </div>
      )}

      {/* ========================================================================= */}
      {/* GLOBAL SUB-NAVBAR: Breadcrumb & Meta (Stitch Exact Match h-12)             */}
      {/* ========================================================================= */}
      <header className="sticky top-0 w-full z-40 border-b border-outline-variant flex items-center justify-between h-12 px-6 bg-surface shrink-0">
        {/* Left: Breadcrumbs & Document Meta */}
        <div className="flex items-center gap-3 overflow-hidden">
          <button
            type="button"
            onClick={onNavigateBack}
            className="p-1 rounded text-outline hover:text-on-surface hover:bg-surface-container transition-colors"
            title="라이브러리로 돌아가기"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          </button>

          <div className="flex items-center gap-1.5 text-label-sm font-label-sm text-outline">
            <span>my-space</span>
            <span className="text-outline-variant">/</span>
            <span>마크다운 문서</span>
            <span className="text-outline-variant">/</span>
            <span className="text-on-surface font-medium truncate max-w-xs">{doc.title}</span>
          </div>

          <span className="px-2 py-0.5 rounded bg-surface-container-high text-label-sm font-label-sm text-secondary flex items-center gap-1 border border-outline-variant">
            <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
            {isGuest
              ? '체험 임시 저장 (서버 미저장)'
              : `v${doc.currentVersion} (서버 저장됨)`}
          </span>
        </div>

        {/* Right: Trailing Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNavigateBack}
            className="text-label-sm font-label-sm px-2.5 py-1 rounded border border-outline-variant text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            Docs
          </button>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* DOCUMENT MAIN CONTENT WITH STICKY TOC (Stitch Exact Match)                */}
      {/* ========================================================================= */}
      <main className="flex-1 overflow-y-auto relative">
        {actionError && (
          <div className="max-w-7xl mx-auto px-6 pt-4">
            <InlineCallout
              variant="danger"
              title="문서 작업 오류"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActionError(null)}
                >
                  닫기
                </Button>
              }
            >
              {actionError}
            </InlineCallout>
          </div>
        )}
        {isGuest && (
          <div className="max-w-7xl mx-auto px-6 pt-4">
            <InlineCallout variant="info" title="방문자 체험 모드 — 인메모리 노트">
              현재 문서는 브라우저 메모리 샌드박스에서 열람 중이며 수정·삭제 내용은 서버 DB에 저장되지 않습니다.
            </InlineCallout>
          </div>
        )}
        <div className="max-w-7xl mx-auto px-6 py-8 flex gap-8">
          {/* Primary Article Container */}
          <article ref={previewRef} className="flex-1 max-w-4xl mx-auto space-y-8">
            {/* Post Header Section */}
            <div className="space-y-4 border-b border-outline-variant pb-6">
              {/* Folder Path Badge */}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-high border border-outline-variant text-primary font-label-sm text-label-sm">
                <span className="material-symbols-outlined text-[13px]">folder</span>
                <span>{currentFolderName}</span>
              </div>

              {/* Headline */}
              <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
                {doc.title}
              </h1>

              {/* Metadata Multi-line Section */}
              <div className="rounded-xl bg-surface-container-low/60 border border-outline-variant/60 p-4 space-y-3">
                {/* 1행: 작성자, 작성일, 최종 수정일, 버전 뱃지 */}
                <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-4 text-label-sm font-label-sm">
                  <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-outline">
                    <div className="flex items-center gap-1.5 font-medium text-on-surface">
                      <span className="material-symbols-outlined text-[16px] text-primary">account_circle</span>
                      <span>dev@my-space.local</span>
                    </div>
                    <span className="text-outline-variant/60">|</span>
                    <div className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">calendar_today</span>
                      <span>Created {new Date(doc.createdAt).toLocaleDateString()}</span>
                    </div>
                    <span className="text-outline-variant/60">•</span>
                    <div className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">update</span>
                      <span>Updated {new Date(doc.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-secondary/10 border border-secondary/30 text-secondary font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-pulse" />
                      v{doc.currentVersion} (Verified)
                    </span>
                  </div>
                </div>

                {/* 구분선 */}
                <div className="h-px bg-outline-variant/40" />

                {/* 2행: 분량 통계 (읽기 소요 시간, 단어 수, 글자 수) 및 태그 목록 */}
                <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-4 text-label-sm font-label-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-outline">
                    <div className="flex items-center gap-1.5 font-medium text-on-surface-variant">
                      <span className="material-symbols-outlined text-[15px] text-primary">schedule</span>
                      <span>{readTimeDisplay}</span>
                    </div>
                    <span className="text-outline-variant/60">•</span>
                    <div className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">article</span>
                      <span>{wordCount.toLocaleString()} words ({charCount.toLocaleString()} chars)</span>
                    </div>
                  </div>

                  {/* Tag Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {doc.tags.map((t) => (
                      <span
                        key={t}
                        className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                      >
                        #{t.replace(/^#/, '')}
                      </span>
                    ))}
                    {doc.tags.length === 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high/60 border border-outline-variant/50 text-outline text-label-sm font-label-sm">
                        <span className="material-symbols-outlined text-[11px] text-outline">label_off</span>
                        <span>{t('markdownDocs.common.untagged')}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Reading Control Toolbar (Stitch Exact Match) */}
              <div className="sticky top-0 z-30 pt-2 backdrop-blur-md bg-background/85 flex items-center justify-between gap-2 border-t border-outline-variant/60">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateEdit(doc.id)}
                    className="h-8 px-3 rounded bg-on-background text-surface font-headline-sm text-headline-sm font-medium hover:bg-surface-bright hover:text-on-surface transition-colors flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[16px]">edit_note</span>
                    <span>수정하기</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={handleExportPdf}
                    className="h-8 px-2.5 rounded bg-transparent border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    title="KaTeX 수식 및 Mermaid 다이어그램이 온전히 렌더링된 고품질 PDF 다운로드"
                  >
                    <span className="material-symbols-outlined text-[16px] text-error">
                      {isExportingPdf ? 'progress_activity' : 'picture_as_pdf'}
                    </span>
                    <span>{isExportingPdf ? 'PDF 생성 중...' : 'PDF 내보내기'}</span>
                  </button>

                  {!isGuest && (
                    <button
                      type="button"
                      onClick={openRevisionModal}
                      className="h-8 px-2.5 rounded bg-transparent border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container transition-colors flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[16px]">history</span>
                      <span>v{doc.currentVersion} 이력</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="h-8 px-2.5 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container text-label-sm font-label-sm flex items-center gap-1"
                    title="Copy Raw Markdown"
                  >
                    <span className="material-symbols-outlined text-[15px]">content_copy</span>
                    <span>복사 (Copy Raw)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteDoc}
                    className="h-8 px-2 rounded text-error/80 hover:text-error hover:bg-surface-container text-label-sm font-label-sm flex items-center gap-1"
                    title="문서 삭제"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Rendered Markdown Body */}
            <div ref={previewRef} className="markdown-body-wrapper pb-16">
              <MarkdownPreview
                content={doc.content}
                onHeadingsExtracted={setHeadings}
              />
            </div>
          </article>

          {/* Floating Sticky TOC */}
          <aside className="w-64 flex-shrink-0 hidden xl:block sticky top-24 self-start">
            <StickyToc
              headings={headings}
              activeId={activeHeadingId}
              onHeadingClick={(id: string) => {
                const el = document.getElementById(id);
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
            />
          </aside>
        </div>
      </main>

      {/* Revision History Modal */}
      {!isGuest && (
        <RevisionHistoryModal
          documentId={doc.id}
          currentVersion={doc.currentVersion}
          isOpen={isRevisionModalOpen}
          initialVersion={historyInitialVersion}
          onClose={closeRevisionModal}
          onRestoreSuccess={() => {
            void loadDocumentData();
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ModalDialog
        isOpen={isDeleteConfirmOpen}
        onClose={() => {
          if (!isDeletingDoc) {
            setIsDeleteConfirmOpen(false);
          }
        }}
        size="sm"
        title="문서 삭제 확인"
        description="삭제된 문서는 라이브러리에서 제거되며 복구할 수 없습니다."
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={isDeletingDoc}
              onClick={() => setIsDeleteConfirmOpen(false)}
            >
              취소
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isDeletingDoc}
              onClick={() => void confirmDeleteDoc()}
            >
              삭제
            </Button>
          </div>
        }
      >
        <p className="text-body-sm text-on-surface-variant">
          '{doc.title}' 문서를 삭제하시겠습니까?
        </p>
      </ModalDialog>
    </div>
  );
};

export default MarkdownDetailView;
