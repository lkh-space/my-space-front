import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { useOptionalCurrentUser } from '../../../entities/auth';
import {
  DocumentDetail,
  DocumentSummary,
  FolderTreeNode,
  TagItem,
  deleteDocument,
  deleteFolder,
  downloadMarkdown,
  exportDocumentPdf,
  fetchDocument,
  fetchDocuments,
  fetchFolders,
  fetchTags,
  importDocument,
  searchDocuments,
} from '../../../entities/markdown';
import { fetchSpaceSample, useGuestSandbox } from '../../../entities/sandbox';
import { FolderFormModal } from '../../../features/markdown/folder/FolderFormModal';
import { ApiError } from '../../../shared/api';
import { Button, InlineCallout, ModalDialog, useOptionalToast } from '../../../shared/ui';
import { DocumentInspector } from '../components/DocumentInspector';
import { LibrarySidebar } from '../components/LibrarySidebar';
import { DocumentCardItem } from '../components/DocumentCardItem';
import {
  buildSandboxFolderTree,
  buildSandboxTagItems,
  resolveNotesBasePath,
  toDocumentDetail,
  toDocumentSummary,
} from '../utils/notesSandboxAdapter';

const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

type SortField = 'updatedAt' | 'createdAt' | 'title';
const VALID_SORT_FIELDS: readonly SortField[] = ['updatedAt', 'createdAt', 'title'];

function isSortField(value: string): value is SortField {
  return (VALID_SORT_FIELDS as readonly string[]).includes(value);
}

export const DocumentLibraryView: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const basePath = resolveNotesBasePath(location.pathname);

  const folderFromUrl = searchParams.get('folder') || searchParams.get('folderId');
  const noteIdFromUrl = searchParams.get('noteId');

  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const sessionGeneration = auth?.sessionGeneration ?? 0;
  const registerSessionCleanup = auth?.registerSessionCleanup;
  const sandbox = useGuestSandbox();
  const {
    folders: sandboxFolders,
    notes: sandboxNotes,
    searchNotes: sandboxSearchNotes,
    deleteNote: sandboxDeleteNote,
    deleteFolder: sandboxDeleteFolder,
  } = sandbox;
  const toast = useOptionalToast();
  const guestSampleAttemptedRef = useRef(false);
  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const reloadDocsSeqRef = useRef(0);

  // 1. Data States
  const [folders, setFolders] = useState<FolderTreeNode[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [untaggedCount, setUntaggedCount] = useState<number>(0);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    () => noteIdFromUrl || null,
  );
  const [selectedDocDetail, setSelectedDocDetail] = useState<DocumentDetail | null>(null);

  // 2. Filter & Query States
  const [selectedFolderId, setSelectedFolderId] = useState<string | null | undefined>(
    () => folderFromUrl || null,
  );
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('updatedAt');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [filterTab, setFilterTab] = useState<'all' | 'recent' | 'starred'>('all');

  // 3. UI States
  const [isLoading, setIsLoading] = useState(false);
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [targetFolderForEdit, setTargetFolderForEdit] = useState<FolderTreeNode | null>(null);
  const [createFolderParentId, setCreateFolderParentId] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'doc' | 'folder';
    id: string;
    expectedVersion?: number;
  } | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const prevFolderQueryRef = useRef<string | null>(folderFromUrl);
  const prevNoteIdQueryRef = useRef<string | null>(noteIdFromUrl);

  useEffect(() => {
    return registerSessionCleanup?.(() => {
      reloadDocsSeqRef.current += 1;
      setActionError(null);
      setPendingDelete(null);
      setSelectedDocDetail(null);
    });
  }, [registerSessionCleanup]);

  useEffect(() => {
    if (folderFromUrl === prevFolderQueryRef.current) return;
    prevFolderQueryRef.current = folderFromUrl;
    setSelectedFolderId(folderFromUrl || null);
  }, [folderFromUrl]);

  useEffect(() => {
    if (noteIdFromUrl === prevNoteIdQueryRef.current) return;
    prevNoteIdQueryRef.current = noteIdFromUrl;
    if (noteIdFromUrl) {
      setSelectedDocId(noteIdFromUrl);
    }
  }, [noteIdFromUrl]);

  const handleSelectFolder = useCallback(
    (fId: string | null | undefined) => {
      setSelectedFolderId(fId);
      setSelectedTag(null); // 폴더 탐색 시 태그 필터 해제하여 전체 문서 접근 보장
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('folderId');
          if (fId) {
            next.set('folder', fId);
          } else {
            next.delete('folder');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleSelectDoc = useCallback(
    (docId: string | null) => {
      setSelectedDocId(docId);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (docId) {
            next.set('noteId', docId);
          } else {
            next.delete('noteId');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  // 검색어 입력 디바운스 (빈 문자열은 즉시 반영, 입력 중에는 250ms 디바운스)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedSearchQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // GUEST 초기 서버 샘플 1회 하이드레이션
  useEffect(() => {
    if (!isGuest || guestSampleAttemptedRef.current) {
      return;
    }
    if (sandbox.isHydratedFromServer) {
      return;
    }
    guestSampleAttemptedRef.current = true;
    const capturedGen = sessionGenRef.current;
    void fetchSpaceSample('notes')
      .then((payload) => {
        if (sessionGenRef.current !== capturedGen) return;
        sandbox.store.applyServerSample('notes', payload);
      })
      .catch(() => {
        // 번들 시드 유지
      });
  }, [isGuest, sandbox.isHydratedFromServer, sandbox.store]);

  // 폴더 & 태그 불러오기
  const reloadFoldersAndTags = useCallback(async () => {
    if (isGuest) {
      return;
    }
    const capturedGen = sessionGenRef.current;
    try {
      const [foldersRes, tagsRes] = await Promise.all([
        fetchFolders().catch(() => []),
        fetchTags().catch(() => []),
      ]);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setFolders(foldersRes);
      setTags(tagsRes);
    } catch {
      // 무시
    }
  }, [isGuest]);

  useEffect(() => {
    void reloadFoldersAndTags();
  }, [reloadFoldersAndTags, sessionGeneration]);

  // 문서 목록 조회 (selectedDocId 의존성 제거로 중복 API 호출 차단)
  const reloadDocuments = useCallback(async () => {
    if (isGuest) {
      return;
    }
    const capturedGen = sessionGenRef.current;
    const reqSeq = ++reloadDocsSeqRef.current;
    const isStale = () =>
      sessionGenRef.current !== capturedGen || reloadDocsSeqRef.current !== reqSeq;

    setIsLoading(true);
    try {
      if (debouncedSearchQuery) {
        const searchRes = await searchDocuments(debouncedSearchQuery);
        if (isStale()) return;
        const mapped: DocumentSummary[] = searchRes.items.map((item) => ({
          id: item.documentId || item.id,
          title: item.title,
          folderId: item.folderId ?? null,
          folderName: null,
          currentVersion: item.revision,
          tags: item.tags ?? [],
          createdAt: item.updatedAt ?? new Date().toISOString(),
          updatedAt: item.updatedAt ?? new Date().toISOString(),
          snippet: item.snippet,
        }));
        setDocuments(mapped);
        setSelectedDocId((prevId) =>
          prevId && mapped.some((d) => d.id === prevId)
            ? prevId
            : mapped[0]?.id ?? null,
        );
      } else {
        const docsRes = await fetchDocuments({
          folderId: selectedFolderId,
          tag:
            selectedTag && selectedTag !== '__untagged__'
              ? selectedTag
              : undefined,
          limit: 50,
        });
        if (isStale()) return;

        if (!selectedTag && !selectedFolderId) {
          setUntaggedCount(
            docsRes.items.filter((doc) => doc.tags.length === 0).length,
          );
        }

        const filteredItems =
          selectedTag === '__untagged__'
            ? docsRes.items.filter((doc) => doc.tags.length === 0)
            : docsRes.items;

        const sortedItems = [...filteredItems].sort((a, b) => {
          if (sortBy === 'title') {
            return a.title.localeCompare(b.title);
          }
          if (sortBy === 'createdAt') {
            return Date.parse(b.createdAt) - Date.parse(a.createdAt);
          }
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
        });

        setDocuments(sortedItems);
        setSelectedDocId((prevId) =>
          prevId && sortedItems.some((d) => d.id === prevId)
            ? prevId
            : sortedItems[0]?.id ?? null,
        );
      }
    } catch {
      if (!isStale()) {
        setDocuments([]);
      }
    } finally {
      if (!isStale()) {
        setIsLoading(false);
      }
    }
  }, [isGuest, selectedFolderId, selectedTag, sortBy, debouncedSearchQuery]);

  useEffect(() => {
    void reloadDocuments();
  }, [reloadDocuments, sessionGeneration]);

  // 선택된 문서의 상세 정보 로드 (Inspector용)
  useEffect(() => {
    if (isGuest) {
      return;
    }
    if (!selectedDocId) {
      setSelectedDocDetail(null);
      return;
    }
    let isMounted = true;
    const capturedGen = sessionGenRef.current;
    fetchDocument(selectedDocId)
      .then((detail) => {
        if (isMounted && sessionGenRef.current === capturedGen) {
          setSelectedDocDetail(detail);
        }
      })
      .catch(() => {
        if (isMounted && sessionGenRef.current === capturedGen) {
          setSelectedDocDetail(null);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isGuest, selectedDocId, sessionGeneration]);

  // GUEST 모드 시 샌드박스 상태 동기화
  useEffect(() => {
    if (!isGuest) {
      return;
    }
    const folderNameMap = new Map<string, string>();
    for (const f of sandboxFolders) {
      folderNameMap.set(f.id, f.name);
    }

    setFolders(buildSandboxFolderTree(sandboxFolders));
    setTags(buildSandboxTagItems(sandboxNotes));
    setUntaggedCount(
      sandboxNotes.filter((note) => note.tags.length === 0).length,
    );

    const baseNotes = debouncedSearchQuery
      ? sandboxSearchNotes(debouncedSearchQuery)
      : sandboxNotes;

    const filtered = baseNotes.filter((note) => {
      if (selectedFolderId && note.folderId !== selectedFolderId) {
        return false;
      }
      if (selectedTag === '__untagged__') {
        return note.tags.length === 0;
      }
      if (selectedTag) {
        return note.tags.some(
          (tagName) =>
            tagName.toLowerCase() === selectedTag.toLowerCase(),
        );
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });

    const mappedSummaries = sorted.map((n) =>
      toDocumentSummary(n, folderNameMap),
    );
    setDocuments(mappedSummaries);
    setSelectedDocId((prev) =>
      prev && mappedSummaries.some((d) => d.id === prev)
        ? prev
        : mappedSummaries[0]?.id ?? null,
    );
  }, [
    isGuest,
    sandboxFolders,
    sandboxNotes,
    sandboxSearchNotes,
    debouncedSearchQuery,
    selectedFolderId,
    selectedTag,
    sortBy,
  ]);

  useEffect(() => {
    if (!isGuest) {
      return;
    }
    if (!selectedDocId) {
      setSelectedDocDetail(null);
      return;
    }
    const found = sandboxNotes.find((n) => n.id === selectedDocId);
    setSelectedDocDetail(found ? toDocumentDetail(found) : null);
  }, [isGuest, selectedDocId, sandboxNotes]);

  // 탭(all / recent / starred) 필터 적용 목록
  const displayedDocuments = useMemo(() => {
    if (filterTab === 'recent') {
      return [...documents]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 10);
    }
    return documents;
  }, [documents, filterTab]);

  // .md 파일 가져오기
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setActionError(null);
    setIsImporting(true);
    const capturedGen = sessionGenRef.current;
    try {
      if (isGuest) {
        const rawText = await file.text();
        if (sessionGenRef.current !== capturedGen) return;
        const titleFromFilename =
          file.name.replace(/\.(md|markdown)$/i, '').trim() || '가져온 노트';
        const headingMatch = rawText.match(/^#\s+(.+)$/m);
        const created = sandbox.createNote({
          title: headingMatch?.[1]?.trim() || titleFromFilename,
          content: rawText,
          folderId: selectedFolderId ?? null,
          tags: ['가져오기'],
        });
        setSelectedDocId(created.id);
        toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      } else {
        const created = await importDocument(file, selectedFolderId);
        if (sessionGenRef.current !== capturedGen) return;
        await Promise.all([reloadFoldersAndTags(), reloadDocuments()]);
        if (sessionGenRef.current !== capturedGen) return;
        setSelectedDocId(created.documentId);
      }
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      const msg =
        err instanceof Error
          ? err.message
          : t('markdownDocs.library.importFailed');
      setActionError(msg);
      toast?.showToast({ variant: 'danger', message: msg });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsImporting(false);
      }
      e.target.value = '';
    }
  };

  // 문서 삭제
  const handleDeleteDoc = useCallback(
    async (id: string) => {
      if (isGuest) {
        sandboxDeleteNote(id);
        setSelectedDocId((prev) => (prev === id ? null : prev));
        toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
        return;
      }
      setActionError(null);
      const targetVersion =
        selectedDocDetail?.id === id
          ? selectedDocDetail.currentVersion
          : documents.find((d) => d.id === id)?.currentVersion ?? 1;
      setPendingDelete({
        type: 'doc',
        id,
        expectedVersion: targetVersion,
      });
    },
    [documents, isGuest, sandboxDeleteNote, selectedDocDetail, toast],
  );

  // 폴더 삭제
  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      if (isGuest) {
        sandboxDeleteFolder(folderId);
        setSelectedFolderId((prev) => (prev === folderId ? null : prev));
        toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
        return;
      }
      setActionError(null);
      setPendingDelete({ type: 'folder', id: folderId });
    },
    [isGuest, sandboxDeleteFolder, toast],
  );

  const confirmPendingDelete = useCallback(async () => {
    if (!pendingDelete) return;
    const capturedGen = sessionGenRef.current;
    setIsConfirmingDelete(true);
    try {
      if (pendingDelete.type === 'doc') {
        await deleteDocument(
          pendingDelete.id,
          pendingDelete.expectedVersion ?? 1,
        );
        if (sessionGenRef.current !== capturedGen) return;
        setSelectedDocId((prev) => (prev === pendingDelete.id ? null : prev));
        setPendingDelete(null);
        toast?.showToast({
          variant: 'success',
          message: '문서가 삭제되었습니다.',
        });
        await Promise.all([reloadFoldersAndTags(), reloadDocuments()]);
      } else {
        await deleteFolder(pendingDelete.id);
        if (sessionGenRef.current !== capturedGen) return;
        setSelectedFolderId((prev) => (prev === pendingDelete.id ? null : prev));
        setPendingDelete(null);
        toast?.showToast({
          variant: 'success',
          message: '폴더가 삭제되었습니다.',
        });
        await reloadFoldersAndTags();
        if (sessionGenRef.current !== capturedGen) return;
        await reloadDocuments();
      }
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      const fallbackMsg =
        pendingDelete.type === 'doc'
          ? t('markdownDocs.library.deleteDocFailed')
          : t('markdownDocs.library.deleteFolderFailed');
      const msg = err instanceof Error ? err.message : fallbackMsg;
      setPendingDelete(null);
      setActionError(msg);
      toast?.showToast({ variant: 'danger', message: msg });
      if (
        err instanceof ApiError &&
        (err.statusCode === 404 || err.statusCode === 409)
      ) {
        await Promise.all([reloadFoldersAndTags(), reloadDocuments()]);
      }
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsConfirmingDelete(false);
      }
    }
  }, [pendingDelete, reloadDocuments, reloadFoldersAndTags, t, toast]);

  const handleOpenCreateFolderModal = useCallback((parentId?: string | null) => {
    setTargetFolderForEdit(null);
    setCreateFolderParentId(parentId ?? null);
    setIsFolderModalOpen(true);
  }, []);

  const handleOpenEditFolderModal = useCallback((folder: FolderTreeNode) => {
    setTargetFolderForEdit(folder);
    setIsFolderModalOpen(true);
  }, []);

  return (
    <div className="flex-1 flex overflow-hidden bg-background">
      {/* PANE 1: Sub-sidebar / Folder & Tag Navigation Panel */}
      <LibrarySidebar
        folders={folders}
        tags={tags}
        selectedFolderId={selectedFolderId}
        selectedTag={selectedTag}
        documentCount={documents.length}
        untaggedCount={untaggedCount}
        onSelectFolder={handleSelectFolder}
        onSelectTag={(tagName) => {
          setSelectedTag(tagName);
          if (tagName) {
            handleSelectFolder(null); // 태그 필터 활성화 시 폴더 제한 해제 및 URL 파라미터 정리
            setFilterTab('all'); // 특정 탭(starred 등)으로 인한 문서 숨김 방지
          }
        }}
        onOpenCreateFolderModal={handleOpenCreateFolderModal}
        onOpenEditFolderModal={handleOpenEditFolderModal}
        onDeleteFolder={handleDeleteFolder}
      />

      {/* PANE 2: Main Document Library & List Area */}
      <section className="flex-1 flex flex-col min-w-0 bg-background overflow-hidden">
        {actionError && (
          <div className="p-3 pb-0">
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
          <div className="p-3 pb-0">
            <InlineCallout
              variant="info"
              title="방문자 체험 모드 — 인메모리 노트 샌드박스"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    sandbox.resetToInitialSeed();
                    toast?.showToast({
                      variant: 'info',
                      message: '체험 노트를 초기 샘플로 복원했습니다.',
                    });
                  }}
                >
                  체험 데이터 초기화
                </Button>
              }
            >
              작성·수정·삭제한 노트와 폴더는 브라우저 메모리에만 임시 유지되며 서버 DB에 저장되지 않습니다.
            </InlineCallout>
          </div>
        )}
        {/* Top Action Bar */}
        <div className="p-3 border-b border-outline-variant bg-surface flex flex-col gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5">
            {/* Search Bar */}
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, markdown body (#header), or tags..."
                className="w-full h-8 pl-8 pr-16 bg-surface-container-lowest border border-outline-variant rounded text-on-surface placeholder:text-outline text-body-sm font-body-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                <span className="px-1.5 py-0.5 rounded bg-surface-container-high border border-outline-variant text-[10px] text-outline font-mono">
                  ⌘F
                </span>
              </div>
            </div>

            {/* Markdown Import Button */}
            <label className="h-8 px-2.5 flex items-center gap-1.5 bg-transparent border border-outline-variant text-on-surface hover:bg-surface-container rounded text-label-md font-label-md cursor-pointer transition-colors">
              <span className="material-symbols-outlined text-[16px]">
                file_upload
              </span>
              <span>
                {isImporting
                  ? t('markdownDocs.library.importing')
                  : t('markdownDocs.library.importMd')}
              </span>
              <input
                type="file"
                accept=".md,.markdown"
                className="hidden"
                disabled={isImporting}
                onChange={handleImportFile}
              />
            </label>

            {/* Primary CTA: 새 문서 작성 */}
            <button
              type="button"
              onClick={() => {
                const targetUrl = selectedFolderId
                  ? `${basePath}/new?folderId=${selectedFolderId}`
                  : `${basePath}/new`;
                navigate(targetUrl);
              }}
              className="h-8 px-3 flex items-center gap-1.5 bg-on-background text-surface font-medium hover:bg-surface-bright hover:text-on-surface rounded text-label-md font-label-md transition-colors shadow-none"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>{t('markdownDocs.library.newDocument')}</span>
            </button>
          </div>

          {/* Filter Chips & Sort Controls */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="text-label-sm font-label-sm text-outline mr-1">Filter:</span>
              <button
                type="button"
                onClick={() => {
                  setFilterTab('all');
                  setSelectedFolderId(null);
                  setSelectedTag(null);
                  setSearchQuery('');
                }}
                className={`px-2 py-0.5 rounded text-label-sm font-label-sm transition-colors ${
                  filterTab === 'all' && !selectedFolderId && !selectedTag && !searchQuery
                    ? 'bg-surface-container-highest text-on-surface border border-outline-variant'
                    : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                }`}
              >
                All ({documents.length})
              </button>

              <button
                type="button"
                onClick={() => setFilterTab('recent')}
                className={`px-2 py-0.5 rounded text-label-sm font-label-sm transition-colors ${
                  filterTab === 'recent'
                    ? 'bg-surface-container-highest text-on-surface border border-outline-variant'
                    : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                }`}
              >
                Recent
              </button>

              <button
                type="button"
                onClick={() => setFilterTab('starred')}
                className={`px-2 py-0.5 rounded text-label-sm font-label-sm transition-colors flex items-center gap-1 ${
                  filterTab === 'starred'
                    ? 'bg-surface-container-highest text-on-surface border border-outline-variant'
                    : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                }`}
              >
                <span className="material-symbols-outlined text-[13px] text-tertiary">
                  star
                </span>
                <span>Starred</span>
              </button>

              {selectedTag && (
                <>
                  <div className="h-3 w-[1px] bg-outline-variant mx-1" />
                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 border border-primary/30 text-primary text-label-sm font-label-sm">
                    {selectedTag === '__untagged__' ? (
                      <span className="inline-flex items-center gap-1">
                        <span className="material-symbols-outlined text-[11px]">label_off</span>
                        <span>{t('markdownDocs.common.untagged')}</span>
                      </span>
                    ) : (
                      <span>Tag: #{selectedTag}</span>
                    )}
                    <button
                      type="button"
                      aria-label="태그 필터 해제"
                      className="p-0 border-0 bg-transparent text-inherit cursor-pointer hover:text-on-surface flex items-center"
                      onClick={() => setSelectedTag(null)}
                    >
                      <span className="material-symbols-outlined text-[12px]">
                        close
                      </span>
                    </button>
                  </div>
                </>
              )}

              {searchQuery && (
                <>
                  <div className="h-3 w-[1px] bg-outline-variant mx-1" />
                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 border border-primary/30 text-primary text-label-sm font-label-sm">
                    <span>Match: "{searchQuery}"</span>
                    <button
                      type="button"
                      aria-label="검색어 초기화"
                      className="p-0 border-0 bg-transparent text-inherit cursor-pointer hover:text-on-surface flex items-center"
                      onClick={() => setSearchQuery('')}
                    >
                      <span className="material-symbols-outlined text-[12px]">
                        close
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Sort & View Controls */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-label-sm font-label-sm text-outline">
                <span>Sort:</span>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    if (isSortField(e.target.value)) {
                      setSortBy(e.target.value);
                    }
                  }}
                  className="bg-transparent border-0 text-on-surface font-medium focus:outline-none cursor-pointer"
                >
                  <option value="updatedAt">Last Updated</option>
                  <option value="createdAt">Created</option>
                  <option value="title">Title</option>
                </select>
              </div>

              <div className="flex items-center border border-outline-variant rounded p-0.5 bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1 rounded transition-colors ${
                    viewMode === 'list'
                      ? 'bg-surface-container text-on-surface'
                      : 'text-outline hover:text-on-surface'
                  }`}
                  title="List View"
                >
                  <span className="material-symbols-outlined text-[15px]">list</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1 rounded transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-surface-container text-on-surface'
                      : 'text-outline hover:text-on-surface'
                  }`}
                  title="Grid View"
                >
                  <span className="material-symbols-outlined text-[15px]">grid_view</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Document List Body */}
        <div
          className={`flex-1 overflow-y-auto p-space-md ${
            viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 gap-3 content-start' : 'space-y-2'
          }`}
        >
          {isLoading && (
            <div className="p-8 text-center text-label-sm font-label-sm text-outline col-span-full">
              {t('markdownDocs.library.loadingList')}
            </div>
          )}

          {!isLoading && displayedDocuments.length === 0 && (
            <div className="py-16 flex flex-col items-center justify-center text-center col-span-full">
              <span className="material-symbols-outlined text-4xl text-outline mb-2">
                description
              </span>
              <p className="text-body-md font-body-md text-on-surface-variant mb-3">
                {t('markdownDocs.library.emptyList')}
              </p>
              <button
                type="button"
                onClick={() => {
                  const targetUrl = selectedFolderId
                    ? `${basePath}/new?folderId=${selectedFolderId}`
                    : `${basePath}/new`;
                  navigate(targetUrl);
                }}
                className="h-8 px-3 rounded bg-surface-container-highest hover:bg-surface-bright text-on-surface text-label-md font-label-md border border-outline-variant transition-colors"
              >
                {t('markdownDocs.library.createFirstDoc')}
              </button>
            </div>
          )}

          {displayedDocuments.map((doc) => {
            const isSelected = selectedDocId === doc.id;
            const isDetailLoaded = doc.id === selectedDocId && selectedDocDetail;
            const snippet = doc.snippet
              ? doc.snippet.replace(/<\/?mark>/gi, '')
              : isDetailLoaded
                ? selectedDocDetail.content.replace(/^#+[^\r\n]*/gm, '').trim().slice(0, 140)
                : t('markdownDocs.library.defaultSnippet');
            const wordCountLabel = isDetailLoaded
              ? `${(selectedDocDetail.content.trim() ? selectedDocDetail.content.trim().split(/\s+/).length : 0).toLocaleString()} words`
              : '1,420 words';

            return (
              <DocumentCardItem
                key={doc.id}
                doc={doc}
                isSelected={isSelected}
                snippet={snippet}
                wordCountLabel={wordCountLabel}
                onSelect={handleSelectDoc}
              />
            );
          })}
        </div>

        {/* Bottom Status Bar */}
        <div className="h-7 border-t border-outline-variant bg-surface-container-lowest px-3 flex items-center justify-between text-label-sm font-label-sm text-outline font-mono shrink-0">
          <div>
            {t('markdownDocs.library.selectedPrefix')}
            {selectedDocDetail
              ? selectedDocDetail.title
              : t('markdownDocs.library.noneSelected')}
          </div>
          <div>
            {t('markdownDocs.library.totalDocsCount', {
              count: displayedDocuments.length,
            })}
          </div>
        </div>
      </section>

      {/* PANE 3: Quick Details Preview Pane & Inspector */}
      <DocumentInspector
        document={selectedDocDetail}
        onEdit={(id) => navigate(`${basePath}/${id}/edit`)}
        onRead={(id) => navigate(`${basePath}/${id}`)}
        onExportPdf={async (id) => {
          if (isGuest && selectedDocDetail) {
            downloadMarkdown({
              title: selectedDocDetail.title,
              content: selectedDocDetail.content,
            });
            toast?.showToast({
              variant: 'info',
              message: '체험 모드에서는 서버 PDF 대신 .md 원본 파일을 내려받습니다.',
            });
            return;
          }
          const capturedGen = sessionGenRef.current;
          try {
            setActionError(null);
            await exportDocumentPdf(id, `${selectedDocDetail?.title || 'document'}.pdf`);
          } catch (err: unknown) {
            if (sessionGenRef.current !== capturedGen) return;
            const msg = err instanceof Error ? err.message : 'PDF 다운로드에 실패했습니다.';
            setActionError(msg);
            toast?.showToast({ variant: 'danger', message: msg });
          }
        }}
        onDelete={handleDeleteDoc}
      />

      {/* Folder Create/Edit Modal */}
      <FolderFormModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onSuccess={() => {
          void reloadFoldersAndTags();
          void reloadDocuments();
        }}
        folders={folders}
        targetFolder={targetFolderForEdit}
        initialParentId={createFolderParentId}
        onSubmitOverride={
          isGuest
            ? ({ id, name, parentId }) => {
                if (id) {
                  sandbox.updateFolder(id, { name, parentId });
                } else {
                  sandbox.createFolder(name, parentId);
                }
                toast?.showToast({
                  variant: 'info',
                  message: GUEST_TOAST_MESSAGE,
                });
              }
            : undefined
        }
      />

      {/* Delete Confirmation Modal */}
      <ModalDialog
        isOpen={pendingDelete !== null}
        onClose={() => {
          if (!isConfirmingDelete) {
            setPendingDelete(null);
          }
        }}
        size="sm"
        title={pendingDelete?.type === 'folder' ? '폴더 삭제 확인' : '문서 삭제 확인'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={isConfirmingDelete}
              onClick={() => setPendingDelete(null)}
            >
              취소
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isConfirmingDelete}
              onClick={() => void confirmPendingDelete()}
            >
              삭제
            </Button>
          </div>
        }
      >
        <p className="text-body-sm text-on-surface-variant">
          {pendingDelete?.type === 'folder'
            ? t('markdownDocs.library.confirmDeleteFolder')
            : t('markdownDocs.library.confirmDeleteDoc')}
        </p>
      </ModalDialog>
    </div>
  );
};

export default DocumentLibraryView;
