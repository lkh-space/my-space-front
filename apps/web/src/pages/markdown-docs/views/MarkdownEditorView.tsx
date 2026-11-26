import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { useOptionalCurrentUser } from '../../../entities/auth';
import {
  createDocument,
  DocumentDetail,
  downloadMarkdown,
  exportDocumentPdf,
  extractAssetIdsFromBody,
  fetchDocument,
  fetchFolders,
  FolderTreeNode,
  updateDocument,
} from '../../../entities/markdown';
import { useGuestSandbox } from '../../../entities/sandbox';
import { MarkdownCodeEditor } from '../../../features/markdown/editor/MarkdownCodeEditor';
import { MarkdownPreview } from '../../../features/markdown/renderer/MarkdownPreview';
import { RevisionHistoryModal } from '../../../features/markdown/revision/RevisionHistoryModal';
import { ApiError, createIdempotencyKey } from '../../../shared/api';
import {
  Button,
  InlineCallout,
  SegmentedControl,
  StatusBadge,
  useOptionalToast,
} from '../../../shared/ui';
import {
  buildSandboxFolderTree,
  resolveNotesBasePath,
} from '../utils/notesSandboxAdapter';

type EditorViewMode = 'editor' | 'split' | 'preview';
const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

const DEFAULT_SAMPLE_MD = `---
tags: [architecture, notes]
author: dev@my-space.local
---

# 새 문서

마크다운 본문을 작성해 보세요. 실시간 프리뷰가 우측에 즉시 렌더링됩니다.

## 2. 수식 예시 (KaTeX)
블록 수식:
$$\\mathcal{H}_{entropy} = -\\sum p(x) \\log_2 p(x)$$

인라인 수식: $E = mc^2$

## 3. 다이어그램 예시 (Mermaid)
\`\`\`mermaid
graph TD
  Client[Browser Client] --> Parser[WASM AST Engine]
  Parser --> Preview[KaTeX & GFM Live Canvas]
\`\`\`

## 4. 체크리스트
- [x] GFM 지원
- [ ] 이미지 드래그 앤 드롭 업로드 테스트
`;

/**
 * 마크다운 본문에서 Frontmatter title 또는 첫 번째 헤딩(#) 텍스트를 추출합니다.
 */
export function extractTitleFromContent(md: string): string {
  if (!md) return '';
  // 1. Frontmatter의 title 속성 우선 추출
  const fmMatch = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    const lines = fmMatch[1].split(/\r?\n/);
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('title:')) {
        const val = trimmed.slice(6).trim().replace(/^['"]|['"]$/g, '');
        if (val) return val;
      }
    }
  }
  // 2. Frontmatter 외부 본문 첫 번째 # 헤딩 추출
  const bodyWithoutFm = fmMatch ? md.slice(fmMatch[0].length) : md;
  const lines = bodyWithoutFm.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('#') && !trimmed.startsWith('##')) {
      const heading = trimmed.replace(/^#+[ \t]*/, '').trim();
      if (heading) return heading;
    }
  }
  return '';
}

/**
 * 마크다운 본문에서 Frontmatter tags 목록을 추출합니다.
 */
export function extractTagsFromContent(md: string): string[] {
  if (!md) return [];
  const fmMatch = md.trimStart().match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return [];

  const lines = fmMatch[1].split(/\r?\n/);
  const tags: string[] = [];
  let inListTags = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('tags:')) {
      const afterColon = trimmed.slice(5).trim();
      if (afterColon.startsWith('[') && afterColon.endsWith(']')) {
        // 1. tags: [tag1, tag2]
        return afterColon
          .slice(1, -1)
          .split(',')
          .map((t) => t.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, ''))
          .filter(Boolean);
      }
      if (afterColon.length === 0) {
        // 2. tags: (다음 줄부터 리스트)
        inListTags = true;
        continue;
      }
      // 3. tags: tag1, tag2 (단일 줄)
      return afterColon
        .split(',')
        .map((t) => t.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, ''))
        .filter(Boolean);
    }

    if (inListTags) {
      if (trimmed.startsWith('-')) {
        const tag = trimmed.slice(1).trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '');
        if (tag) tags.push(tag);
      } else if (trimmed) {
        break; // 다른 속성 시작
      }
    }
  }

  return tags;
}

/**
 * 마크다운 본문의 Frontmatter 내 tags 항목을 안전하게 업데이트하거나 생성합니다.
 */
export function updateFrontmatterTagsInContent(content: string, newTags: string[]): string {
  const tagsStr = `tags: [${newTags.join(', ')}]`;
  const trimmedStart = content.trimStart();
  const leadingWhitespace = content.slice(0, content.length - trimmedStart.length);
  const fmMatch = trimmedStart.match(/^---\r?\n([\s\S]*?)\r?\n---/);

  if (fmMatch) {
    const fullFm = fmMatch[0];
    const innerFm = fmMatch[1];
    const lines = innerFm.split(/\r?\n/);
    const resultLines: string[] = [];
    let hasTags = false;
    let skippingList = false;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('tags:')) {
        hasTags = true;
        resultLines.push(tagsStr);
        if (trimmed.slice(5).trim() === '') {
          skippingList = true;
        }
        continue;
      }

      if (skippingList) {
        if (trimmed.startsWith('-')) {
          continue;
        }
        skippingList = false;
      }

      resultLines.push(rawLine);
    }

    if (!hasTags) {
      resultLines.unshift(tagsStr);
    }

    const newline = content.includes('\r\n') ? '\r\n' : '\n';
    const newInnerFm = resultLines.join(newline);
    const newFullFm = `---${newline}${newInnerFm.trim()}${newline}---`;
    return `${leadingWhitespace}${trimmedStart.replace(fullFm, newFullFm)}`;
  }

  // Frontmatter가 아예 없는 경우: 상단에 Frontmatter 블록 생성
  if (newTags.length === 0) return content;
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  return `---${newline}${tagsStr}${newline}---${newline}${newline}${content.trimStart()}`;
}

export const MarkdownEditorView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const folderIdFromQuery =
    searchParams.get('folderId') || searchParams.get('folder');
  const rawViewParam = searchParams.get('view');
  const initialViewMode: EditorViewMode =
    rawViewParam === 'editor' ||
    rawViewParam === 'split' ||
    rawViewParam === 'preview'
      ? rawViewParam
      : 'split';
  const navigate = useNavigate();
  const { t } = useTranslation();
  const basePath = resolveNotesBasePath(location.pathname);
  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const sessionGeneration = auth?.sessionGeneration ?? 0;
  const registerSessionCleanup = auth?.registerSessionCleanup;
  const sandbox = useGuestSandbox();
  const toast = useOptionalToast();
  const isEditMode = Boolean(id);
  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;

  // Document Fields
  const [title, setTitle] = useState('');
  const [isTitleManuallyEdited, setIsTitleManuallyEdited] = useState(false);
  const [content, setContent] = useState(DEFAULT_SAMPLE_MD);
  const [debouncedPreviewContent, setDebouncedPreviewContent] = useState(DEFAULT_SAMPLE_MD);
  const [folderId, setFolderId] = useState<string | null>(() => folderIdFromQuery || null);
  const [tags, setTags] = useState<string[]>(() =>
    isEditMode ? [] : extractTagsFromContent(DEFAULT_SAMPLE_MD),
  );
  const [newTagInput, setNewTagInput] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [currentVersion, setCurrentVersion] = useState(1);

  // 실시간 에디터 입력 시 무거운 KaTeX/Mermaid 렌더링 부하를 줄이면서도 빠른 반응성을 제공하는 100ms 디바운스
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedPreviewContent(content);
    }, 100);
    return () => clearTimeout(timer);
  }, [content]);

  // 새 문서 작성 시 사용자가 상단 제목을 직접 입력하지 않은 경우 본문 내용(헤딩 또는 Frontmatter)과 자동 연동
  useEffect(() => {
    if (isEditMode || isTitleManuallyEdited) return;
    const extracted = extractTitleFromContent(content);
    if (extracted && extracted !== title) {
      setTitle(extracted);
    }
  }, [content, isEditMode, isTitleManuallyEdited, title]);

  // 이전 추출된 Frontmatter tags 추적용 ref (일반 텍스트 타이핑 시 태그 리셋 방지)
  const lastExtractedTagsRef = useRef<string>(
    JSON.stringify(isEditMode ? [] : extractTagsFromContent(DEFAULT_SAMPLE_MD)),
  );

  // 본문 Frontmatter tags를 사용자가 에디터에서 직접 편집했을 때만 상단 태그 칩 상태와 동기화
  useEffect(() => {
    const extractedTags = extractTagsFromContent(content);
    const serialized = JSON.stringify(extractedTags);
    if (serialized !== lastExtractedTagsRef.current) {
      lastExtractedTagsRef.current = serialized;
      setTags(extractedTags);
    }
  }, [content]);

  // Auxiliary States
  const [folders, setFolders] = useState<FolderTreeNode[]>([]);

  // 계층형 폴더 트리를 들여쓰기 레벨을 포함하는 평탄한 목록으로 변환 (셀렉터용)
  const flatFolders = useMemo(() => {
    const list: Array<{ id: string; name: string; level: number }> = [];
    const traverse = (nodes: FolderTreeNode[], level: number) => {
      for (const n of nodes) {
        list.push({ id: n.id, name: n.name, level });
        if (n.children && n.children.length > 0) {
          traverse(n.children, level + 1);
        }
      }
    };
    traverse(folders, 0);
    return list;
  }, [folders]);

  // 현재 선택된 폴더 이름
  const currentFolderName = useMemo(() => {
    if (!folderId) return null;
    const found = flatFolders.find((f) => f.id === folderId);
    return found ? found.name : null;
  }, [folderId, flatFolders]);

  // URL 쿼리 파라미터(?folderId=...)로 진입 시 폴더 자동 지정
  useEffect(() => {
    if (!isEditMode && folderIdFromQuery && !folderId) {
      setFolderId(folderIdFromQuery);
    }
  }, [folderIdFromQuery, isEditMode, folderId]);

  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'saving' | 'error'>('idle');
  const [editorError, setEditorError] = useState<string | null>(null);
  const [conflictDoc, setConflictDoc] = useState<DocumentDetail | null>(null);
  const [viewMode, setViewModeState] = useState<EditorViewMode>(initialViewMode);
  const saveAttemptRef = useRef<{ payloadHash: string; key: string } | null>(null);
  const lastSavedSnapshotRef = useRef<string | null>(null);

  const isHistoryModalOpen = Boolean(
    id && !isGuest && searchParams.get('modal') === 'version-diff',
  );
  const parsedVersionParam = Number.parseInt(
    searchParams.get('versionId') ?? '',
    10,
  );
  const historyInitialVersion = Number.isFinite(parsedVersionParam)
    ? parsedVersionParam
    : null;

  useEffect(() => {
    if (
      rawViewParam === 'editor' ||
      rawViewParam === 'split' ||
      rawViewParam === 'preview'
    ) {
      setViewModeState(rawViewParam);
    }
  }, [rawViewParam]);

  const setViewMode = useCallback(
    (nextMode: EditorViewMode) => {
      setViewModeState(nextMode);
      if (searchParams.get('view') === nextMode) {
        return;
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('view', nextMode);
          return next;
        },
        { replace: true },
      );
    },
    [searchParams, setSearchParams],
  );

  const openHistoryModal = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('modal', 'version-diff');
      return next;
    });
  }, [setSearchParams]);

  const closeHistoryModal = useCallback(() => {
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

  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Split Pane Width (Percentage for Left Pane)
  const [leftWidthPercent, setLeftWidthPercent] = useState(50);
  const isDraggingRef = useRef(false);
  const saveStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDirty = useMemo(() => {
    if (!isEditMode || lastSavedSnapshotRef.current === null) {
      return false;
    }
    const currentSnapshot = JSON.stringify({
      title,
      content,
      folderId: folderId ?? null,
      tags,
    });
    return currentSnapshot !== lastSavedSnapshotRef.current;
  }, [content, folderId, isEditMode, tags, title]);

  const handleExportPdf = async () => {
    if (!id) return;
    if (isGuest) {
      downloadMarkdown({ title: title || 'document', content });
      toast?.showToast({
        variant: 'info',
        message: '체험 모드에서는 서버 PDF 생성 대신 .md 원본 파일을 내려받습니다.',
      });
      return;
    }
    if (isDirty) {
      toast?.showToast({
        variant: 'info',
        message:
          '서버에 마지막으로 저장된 버전을 기준으로 PDF를 내보냅니다. 편집 중인 내용은 저장 후 반영됩니다.',
      });
    }
    const capturedGen = sessionGenRef.current;
    try {
      setEditorError(null);
      setIsExportingPdf(true);
      await exportDocumentPdf(id, `${title || 'document'}.pdf`);
      if (sessionGenRef.current !== capturedGen) return;
      toast?.showToast({
        variant: 'success',
        message: 'PDF 파일이 성공적으로 다운로드되었습니다.',
      });
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      const message = err instanceof Error ? err.message : 'PDF 내보내기에 실패했습니다.';
      setEditorError(message);
      toast?.showToast({ variant: 'danger', message });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsExportingPdf(false);
      }
    }
  };

  const handleDownloadDraftMd = () => {
    downloadMarkdown({
      title: title.trim() || extractTitleFromContent(content) || 'draft',
      content,
    });
    toast?.showToast({
      variant: 'info',
      message: '현재 편집 중인 초안을 .md 파일로 내려받았습니다.',
    });
  };

  useEffect(() => {
    return registerSessionCleanup?.(() => {
      if (saveStatusTimerRef.current) {
        clearTimeout(saveStatusTimerRef.current);
        saveStatusTimerRef.current = null;
      }
      saveAttemptRef.current = null;
      lastSavedSnapshotRef.current = null;
      setConflictDoc(null);
      setEditorError(null);
      setSaveStatus('idle');
    });
  }, [registerSessionCleanup]);

  useEffect(() => {
    return () => {
      if (saveStatusTimerRef.current) {
        clearTimeout(saveStatusTimerRef.current);
      }
    };
  }, []);

  // 기존 문서 불러오기
  useEffect(() => {
    if (!id) return;

    if (isGuest) {
      const found = sandbox.notes.find((n) => n.id === id);
      if (found) {
        setTitle(found.title || 'Untitled');
        setIsTitleManuallyEdited(true);
        setContent(found.content);
        setDebouncedPreviewContent(found.content);
        setFolderId(found.folderId);
        setTags(found.tags || []);
        lastExtractedTagsRef.current = JSON.stringify(
          extractTagsFromContent(found.content),
        );
        setCurrentVersion(1);
      } else {
        navigate(basePath);
      }
      return;
    }

    let isMounted = true;
    const capturedGen = sessionGenRef.current;
    fetchDocument(id)
      .then((doc) => {
        if (!isMounted || sessionGenRef.current !== capturedGen) return;
        const resolvedTitle = doc.title || 'Untitled';
        const docTags = doc.tags || [];
        setTitle(resolvedTitle);
        setIsTitleManuallyEdited(true);
        setContent(doc.content);
        setDebouncedPreviewContent(doc.content);
        setFolderId(doc.folderId);
        setTags(docTags);
        lastExtractedTagsRef.current = JSON.stringify(extractTagsFromContent(doc.content));
        setCurrentVersion(doc.currentVersion);
        setConflictDoc(null);
        saveAttemptRef.current = null;
        lastSavedSnapshotRef.current = JSON.stringify({
          title: resolvedTitle,
          content: doc.content,
          folderId: doc.folderId ?? null,
          tags: docTags,
        });
      })
      .catch((err) => {
        if (!isMounted || sessionGenRef.current !== capturedGen) return;
        const message = err instanceof Error ? err.message : '문서를 불러오지 못했습니다.';
        setEditorError(message);
        toast?.showToast({ variant: 'danger', message });
      });

    return () => {
      isMounted = false;
    };
  }, [id, isGuest, sandbox.notes, navigate, basePath, toast, sessionGeneration]);

  // 폴더 목록 로드
  useEffect(() => {
    if (isGuest) {
      setFolders(buildSandboxFolderTree(sandbox.folders));
      return;
    }
    let isMounted = true;
    const capturedGen = sessionGenRef.current;
    fetchFolders()
      .then((data) => {
        if (isMounted && sessionGenRef.current === capturedGen) {
          setFolders(data);
        }
      })
      .catch((err) => {
        if (isMounted && sessionGenRef.current === capturedGen) {
          console.warn('폴더 목록 로드 실패:', err);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [isGuest, sandbox.folders, sessionGeneration]);

  // 태그 추가 (상단 칩 및 본문 Frontmatter 동시 갱신)
  const handleAddTag = () => {
    const trimmed = newTagInput.trim().replace(/^#/, '');
    if (trimmed && !tags.includes(trimmed)) {
      const nextTags = [...tags, trimmed];
      setTags(nextTags);
      lastExtractedTagsRef.current = JSON.stringify(nextTags);
      setContent((prev) => updateFrontmatterTagsInContent(prev, nextTags));
    }
    setNewTagInput('');
    setIsAddingTag(false);
  };

  // 태그 삭제 (상단 칩 및 본문 Frontmatter 동시 갱신)
  const handleRemoveTag = (targetTag: string) => {
    const nextTags = tags.filter((t) => t !== targetTag);
    setTags(nextTags);
    lastExtractedTagsRef.current = JSON.stringify(nextTags);
    setContent((prev) => updateFrontmatterTagsInContent(prev, nextTags));
  };

  // 문서 저장 (Idempotency-Key 재사용 + 409 버전 충돌 복구)
  const handleSave = async (overrideExpectedVersion?: number) => {
    setEditorError(null);
    setIsSaving(true);
    setSaveStatus('saving');

    const effectiveTitle =
      title.trim() || extractTitleFromContent(content) || 'Untitled';

    // 입력 중이던 태그와 본문 Frontmatter 태그를 모두 통합
    const pendingTag = newTagInput.trim().replace(/^#/, '');
    const contentTags = extractTagsFromContent(content);
    const combinedTags = Array.from(
      new Set([...tags, ...(pendingTag ? [pendingTag] : []), ...contentTags]),
    ).filter(Boolean);

    if (pendingTag) {
      setNewTagInput('');
      setIsAddingTag(false);
    }

    // 본문 Frontmatter에도 최종 combinedTags 반영
    const effectiveContent = updateFrontmatterTagsInContent(content, combinedTags);
    const assetIds = extractAssetIdsFromBody(effectiveContent);
    const effectiveFolderId = folderId ?? null;
    const expectedVersion =
      isEditMode && id ? (overrideExpectedVersion ?? currentVersion) : undefined;

    setTags(combinedTags);
    lastExtractedTagsRef.current = JSON.stringify(combinedTags);
    setContent(effectiveContent);

    const capturedGen = sessionGenRef.current;
    try {
      if (isGuest) {
        if (isEditMode && id) {
          sandbox.updateNote(id, {
            title: effectiveTitle,
            content: effectiveContent,
            folderId: effectiveFolderId,
            tags: combinedTags,
          });
          setSaveStatus('saved');
          toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
        } else {
          const created = sandbox.createNote({
            title: effectiveTitle,
            content: effectiveContent,
            folderId: effectiveFolderId,
            tags: combinedTags,
          });
          toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
          navigate(`${basePath}/${created.id}`);
          return;
        }
      } else {
        const payloadHash = JSON.stringify({
          id: id ?? null,
          folderId: effectiveFolderId,
          title: effectiveTitle,
          body: effectiveContent,
          tags: combinedTags,
          assetIds,
          expectedVersion,
        });
        const idempotencyKey =
          saveAttemptRef.current?.payloadHash === payloadHash
            ? saveAttemptRef.current.key
            : createIdempotencyKey();
        saveAttemptRef.current = { payloadHash, key: idempotencyKey };

        if (isEditMode && id) {
          const updated = await updateDocument(
            id,
            {
              folderId: effectiveFolderId,
              title: effectiveTitle,
              body: effectiveContent,
              tags: combinedTags,
              assetIds,
              expectedVersion: expectedVersion ?? currentVersion,
            },
            { idempotencyKey },
          );
          if (sessionGenRef.current !== capturedGen) return;
          saveAttemptRef.current = null;
          setConflictDoc(null);
          setCurrentVersion(updated.version);
          lastSavedSnapshotRef.current = JSON.stringify({
            title: effectiveTitle,
            content: effectiveContent,
            folderId: effectiveFolderId,
            tags: combinedTags,
          });
        } else {
          const created = await createDocument(
            {
              folderId: effectiveFolderId,
              title: effectiveTitle,
              body: effectiveContent,
              tags: combinedTags,
              assetIds,
            },
            { idempotencyKey },
          );
          if (sessionGenRef.current !== capturedGen) return;
          saveAttemptRef.current = null;
          setCurrentVersion(created.version);
          lastSavedSnapshotRef.current = JSON.stringify({
            title: effectiveTitle,
            content: effectiveContent,
            folderId: effectiveFolderId,
            tags: combinedTags,
          });
          navigate(`${basePath}/${created.documentId}`);
          return;
        }
      }
      if (sessionGenRef.current !== capturedGen) return;
      setSaveStatus('saved');
      if (saveStatusTimerRef.current) {
        clearTimeout(saveStatusTimerRef.current);
      }
      saveStatusTimerRef.current = setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (err: unknown) {
      if (sessionGenRef.current !== capturedGen) return;
      setSaveStatus('error');

      if (err instanceof ApiError) {
        if (err.code === 'ERR_IDEMPOTENCY_MISMATCH') {
          saveAttemptRef.current = null;
        } else if (
          isEditMode &&
          id &&
          (err.code === 'ERR_NOTE_VERSION_CONFLICT' ||
            (err.statusCode === 409 &&
              err.code !== 'ERR_REQUEST_IN_PROGRESS' &&
              !err.code?.includes('DUPLICATE')))
        ) {
          saveAttemptRef.current = null;
          try {
            const latestDoc = await fetchDocument(id);
            if (sessionGenRef.current !== capturedGen) return;
            setConflictDoc(latestDoc);
          } catch {
            // 최신본 조회 실패 시에도 사용자 초안은 보존
          }
          const conflictMsg =
            '다른 곳에서 문서가 먼저 수정되어 버전이 충돌했습니다. 작성 중인 초안은 유지되며 서버 최신본과 비교한 뒤 다시 저장할 수 있습니다.';
          setEditorError(conflictMsg);
          toast?.showToast({ variant: 'danger', message: conflictMsg });
          return;
        }
      }

      const msg = err instanceof Error ? err.message : '저장에 실패했습니다.';
      setEditorError(msg);
      toast?.showToast({ variant: 'danger', message: msg });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsSaving(false);
      }
    }
  };

  const handleApplyServerConflictDoc = () => {
    if (!conflictDoc) return;
    const resolvedTitle = conflictDoc.title || 'Untitled';
    const docTags = conflictDoc.tags || [];
    setTitle(resolvedTitle);
    setIsTitleManuallyEdited(true);
    setContent(conflictDoc.content);
    setDebouncedPreviewContent(conflictDoc.content);
    setFolderId(conflictDoc.folderId);
    setTags(docTags);
    lastExtractedTagsRef.current = JSON.stringify(
      extractTagsFromContent(conflictDoc.content),
    );
    setCurrentVersion(conflictDoc.currentVersion);
    lastSavedSnapshotRef.current = JSON.stringify({
      title: resolvedTitle,
      content: conflictDoc.content,
      folderId: conflictDoc.folderId ?? null,
      tags: docTags,
    });
    saveAttemptRef.current = null;
    setConflictDoc(null);
    setEditorError(null);
    setSaveStatus('idle');
    toast?.showToast({
      variant: 'info',
      message: `서버 최신본(v${conflictDoc.currentVersion})을 불러왔습니다.`,
    });
  };

  // 단축키 지원: Ctrl/Cmd+S 저장, Alt+1(편집)/Alt+2(분할)/Alt+3(미리보기)
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveRef.current();
        return;
      }
      if (event.altKey && event.key === '1') {
        event.preventDefault();
        setViewMode('editor');
      } else if (event.altKey && event.key === '2') {
        event.preventDefault();
        setViewMode('split');
      } else if (event.altKey && event.key === '3') {
        event.preventDefault();
        setViewMode('preview');
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [setViewMode]);

  // 마우스 드래그 리사이즈 핸들러
  const handleMouseDown = () => {
    isDraggingRef.current = true;
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current) return;
    const newPercent = (e.clientX / window.innerWidth) * 100;
    if (newPercent > 20 && newPercent < 80) {
      setLeftWidthPercent(newPercent);
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-background overflow-hidden">
      {/* ========================================================================= */}
      {/* TOP PAGE HEADER & ACTION BAR (Stitch Exact Match h-14)                     */}
      {/* ========================================================================= */}
      <div className="editor-header-bar h-14 px-4 border-b border-outline-variant bg-surface-container-lowest flex items-center justify-between gap-4 shrink-0">
        {/* Left Subheader: Back Button & Document Title */}
        <div className="flex items-center gap-3 min-w-0 flex-1 max-w-xl">
          <button
            type="button"
            onClick={() => navigate(basePath)}
            className="p-1 rounded text-outline hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
            title="문서 목록으로 이동"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          </button>

          {/* Editable Document Title */}
          <div className="flex items-center gap-1.5 group flex-1 min-w-0">
            <span className="material-symbols-outlined text-outline group-hover:text-primary cursor-pointer text-base shrink-0">
              edit
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setIsTitleManuallyEdited(true);
              }}
              placeholder="문서 제목 입력..."
              className="bg-transparent border-0 font-headline-sm text-headline-sm font-medium text-on-surface focus:ring-1 focus:ring-primary rounded px-1.5 py-0.5 w-full min-w-0"
            />
          </div>
        </div>

        {/* Right Subheader: Folder, Tags, History, PDF Export, Save */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Folder Selector Badge */}
          <div className="flex items-center gap-1 bg-surface-container border border-outline-variant rounded px-2 py-1 text-label-sm font-label-sm text-on-surface-variant">
            <span className="material-symbols-outlined text-tertiary text-sm">
              folder
            </span>
            <select
              value={folderId ?? ''}
              onChange={(e) => setFolderId(e.target.value || null)}
              className="bg-transparent border-0 text-on-surface-variant font-mono text-label-sm focus:outline-none cursor-pointer max-w-[150px] truncate"
            >
              <option value="">(최상위 / 미분류)</option>
              {flatFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.level > 0 ? `${'\u00A0\u00A0'.repeat(f.level)}└ ${f.name}` : f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Tag Chips */}
          <div className="hidden md:flex items-center gap-1.5 flex-wrap">
            {tags.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-label-sm font-label-sm text-on-surface-variant flex items-center gap-1"
              >
                <span>#{t}</span>
                <button
                  type="button"
                  aria-label={`태그 #${t} 삭제`}
                  className="p-0 border-0 bg-transparent text-inherit cursor-pointer hover:text-error flex items-center"
                  onClick={() => handleRemoveTag(t)}
                >
                  <span className="material-symbols-outlined text-[11px]">
                    close
                  </span>
                </button>
              </span>
            ))}

            {tags.length === 0 && !isAddingTag && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-container border border-outline-variant text-outline text-label-sm font-label-sm">
                <span className="material-symbols-outlined text-[11px] text-outline">label_off</span>
                <span>{t('markdownDocs.common.untagged')}</span>
              </span>
            )}

            {isAddingTag ? (
              <input
                type="text"
                ref={(el) => el?.focus()}
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddTag();
                  if (e.key === 'Escape') setIsAddingTag(false);
                }}
                onBlur={handleAddTag}
                placeholder="태그 후 Enter"
                className="h-6 px-2 rounded bg-surface-container border border-outline-variant text-label-sm text-on-surface w-24 focus:outline-none focus:border-primary"
              />
            ) : (
              <button
                type="button"
                onClick={() => setIsAddingTag(true)}
                className="px-1.5 py-0.5 rounded hover:bg-surface-container text-label-sm font-label-sm text-outline hover:text-on-surface transition-colors flex items-center gap-0.5"
              >
                <span className="material-symbols-outlined text-xs">add</span>
                <span>Add tag</span>
              </button>
            )}
          </div>

          <SegmentedControl<EditorViewMode>
            ariaLabel="에디터 뷰 모드"
            size="sm"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'editor', label: '편집' },
              { value: 'split', label: '분할' },
              { value: 'preview', label: '미리보기' },
            ]}
          />

          <StatusBadge
            variant={
              isGuest
                ? 'info'
                : saveStatus === 'error'
                  ? 'danger'
                  : saveStatus === 'saving'
                    ? 'warning'
                    : saveStatus === 'saved' || isEditMode
                      ? 'success'
                      : 'neutral'
            }
            icon={
              isGuest
                ? 'visibility'
                : saveStatus === 'error'
                  ? 'error'
                  : saveStatus === 'saving'
                    ? 'sync'
                    : 'cloud_done'
            }
          >
            {isGuest
              ? '체험 임시 저장 (서버 미저장)'
              : saveStatus === 'saving'
                ? '저장 중...'
                : saveStatus === 'error'
                  ? '저장 실패 · 편집 내용 유지'
                  : saveStatus === 'saved' || isEditMode
                    ? '서버 저장됨'
                    : '새 초안'}
          </StatusBadge>

          <button
            type="button"
            onClick={handleDownloadDraftMd}
            className="px-2.5 py-1 text-label-sm font-label-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded border border-outline-variant transition-colors flex items-center gap-1"
            title="현재 편집 중인 초안을 .md 파일로 로컬 다운로드"
          >
            <span className="material-symbols-outlined text-xs">download</span>
            <span>초안 .md</span>
          </button>

          {id && !isGuest && (
            <>
              <div className="h-4 w-px bg-outline-variant mx-1" />

              <button
                type="button"
                onClick={openHistoryModal}
                className="px-2.5 py-1 text-label-sm font-label-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded border border-outline-variant transition-colors flex items-center gap-1"
                title="수정 이력 및 비교"
              >
                <span className="material-symbols-outlined text-xs">history</span>
                <span>버전 이력 (History v{currentVersion})</span>
              </button>

              <button
                type="button"
                disabled={isExportingPdf}
                onClick={handleExportPdf}
                className="px-2.5 py-1 text-label-sm font-label-sm text-on-surface bg-surface-container-highest hover:bg-surface-bright rounded border border-outline-variant transition-colors flex items-center gap-1 disabled:opacity-50"
                title={
                  isDirty
                    ? '저장된 서버 버전 기준으로 PDF 다운로드 (미저장 초안 제외)'
                    : '저장된 마크다운 문서를 PDF로 다운로드'
                }
              >
                <span className="material-symbols-outlined text-xs text-error">
                  {isExportingPdf ? 'progress_activity' : 'picture_as_pdf'}
                </span>
                <span>
                  {isExportingPdf
                    ? 'PDF 생성 중...'
                    : isDirty
                      ? '저장본 PDF'
                      : 'PDF 내보내기'}
                </span>
              </button>
            </>
          )}

          {/* Primary Save Action Button */}
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="px-3.5 py-1 text-label-sm font-label-sm bg-on-surface text-surface hover:bg-surface-bright hover:text-on-surface rounded font-medium transition-colors flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-xs">
              {isSaving ? 'progress_activity' : 'save'}
            </span>
            <span>{isSaving ? '저장 중...' : saveStatus === 'saved' ? '저장 완료!' : '저장 (Save)'}</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VERSION CONFLICT RESOLUTION BANNER (409 ERR_NOTE_VERSION_CONFLICT)         */}
      {/* ========================================================================= */}
      {conflictDoc && (
        <div className="px-4 py-2 border-b border-outline-variant bg-surface shrink-0">
          <InlineCallout
            variant="warning"
            title={`버전 충돌 감지 (서버 최신 v${conflictDoc.currentVersion} / 편집 기준 v${currentVersion})`}
            action={
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleApplyServerConflictDoc}
                  disabled={isSaving}
                >
                  서버 최신본 불러오기
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleSave(conflictDoc.currentVersion)}
                  disabled={isSaving}
                >
                  내 초안으로 다시 저장 (v{conflictDoc.currentVersion} 기준)
                </Button>
              </div>
            }
          >
            <div className="space-y-1.5">
              <p>
                서버에 저장된 최신 제목: <strong>{conflictDoc.title}</strong> (수정 시각:{' '}
                {new Date(conflictDoc.updatedAt).toLocaleString()})
              </p>
              <pre className="max-h-24 overflow-auto p-2 rounded bg-surface-container border border-outline-variant text-[11px] font-mono whitespace-pre-wrap">
                {conflictDoc.content.slice(0, 400)}
              </pre>
            </div>
          </InlineCallout>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ERROR BANNER (지속 오류 안내, 편집 내용 보존)                              */}
      {/* ========================================================================= */}
      {editorError && !conflictDoc && (
        <div className="px-4 py-2 border-b border-outline-variant bg-surface shrink-0">
          <InlineCallout
            variant="danger"
            title="저장 및 작업 오류"
            action={
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSave()}
                  disabled={isSaving}
                >
                  다시 시도
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditorError(null)}
                >
                  닫기
                </Button>
              </div>
            }
          >
            {editorError}
          </InlineCallout>
        </div>
      )}

      {/* ========================================================================= */}
      {/* WORKSPACE SPLIT VIEW: 50% Editor / 50% Live Preview                        */}
      {/* ========================================================================= */}
      <div className="editor-split-container flex-1 flex min-h-0 relative overflow-hidden">
        {/* LEFT PANE: Markdown Code Editor (VS Code / JetBrains look & feel) */}
        {viewMode !== 'preview' && (
          <section
            style={{ width: viewMode === 'editor' ? '100%' : `${leftWidthPercent}%` }}
            className="editor-pane-left flex flex-col border-r border-outline-variant bg-surface-container-lowest"
          >
            {/* Editor Subtoolbar */}
            <div className="h-8 px-3 border-b border-outline-variant bg-surface-container-low flex items-center justify-between text-label-sm font-label-sm text-outline">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 text-on-surface font-medium">
                  <span className="material-symbols-outlined text-xs text-primary">code</span>
                  <span>editor.md</span>
                </span>
                <span className="text-outline-variant">|</span>
                <span className="text-secondary flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                  WASM Engine Ready
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-outline font-mono">
                  Ctrl/Cmd+S · Alt+1/2/3
                </span>
              </div>
            </div>

            {/* CodeMirror Canvas */}
            <div className="flex-1 min-h-0 overflow-hidden">
              <MarkdownCodeEditor
                value={content}
                documentId={id}
                onChange={(val) => setContent(val)}
              />
            </div>
          </section>
        )}

        {/* Resizer Splitter Bar */}
        {viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="좌우 크기 조절"
            onMouseDown={handleMouseDown}
            className="editor-splitter-divider"
            title="좌우 크기 조절"
          />
        )}

        {/* RIGHT PANE: Live Render Canvas (GFM + KaTeX + Mermaid) */}
        {viewMode !== 'editor' && (
          <section className="editor-pane-right flex-1 flex flex-col bg-surface overflow-y-auto">
          {/* Preview Subtoolbar */}
          <div className="editor-preview-subtoolbar h-8 px-3 border-b border-outline-variant bg-surface-container-low flex items-center justify-between text-label-sm font-label-sm text-outline shrink-0">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-xs text-secondary">
                visibility
              </span>
              <span className="font-medium text-on-surface">Live Render Canvas</span>
              <span className="text-outline-variant">|</span>
              <span className="text-outline font-mono text-[10px]">GFM + KaTeX + Mermaid</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-outline font-mono">Zoom: 100%</span>
              <div className="h-3 w-px bg-outline-variant" />
              <button
                type="button"
                className="hover:text-on-surface p-0.5 rounded transition-colors"
                title="동기화 스크롤"
              >
                <span className="material-symbols-outlined text-xs">sync_alt</span>
              </button>
            </div>
          </div>

          {/* Preview Content Area */}
          <div ref={previewContainerRef} className="p-6 max-w-4xl w-full mx-auto">
            {/* Bento Manifest Card (Stitch Exact Match) */}
            <div className="p-4 rounded border border-outline-variant bg-surface-container mb-6 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-label-sm font-label-sm text-primary">
                  <span className="material-symbols-outlined text-[13px]">folder</span>
                  <span>{currentFolderName ? `Folder: ${currentFolderName}` : 'Root / Uncategorized'}</span>
                </span>
                <span className="text-label-sm font-label-sm text-secondary flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                  Live Syncing
                </span>
              </div>
              <h2 className="text-headline-lg font-headline-lg font-bold text-on-surface tracking-tight mt-1">
                {title || 'Untitled Document'}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="text-label-sm font-label-sm px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant"
                  >
                    #{t}
                  </span>
                ))}
                {tags.length === 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-outline text-label-sm font-label-sm">
                    <span className="material-symbols-outlined text-[11px] text-outline">label_off</span>
                    <span>{t('markdownDocs.common.untagged')}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Rendered Markdown Output */}
            <MarkdownPreview content={debouncedPreviewContent} />
          </div>
          </section>
        )}
      </div>

      {/* Revision History Modal */}
      {id && !isGuest && (
        <RevisionHistoryModal
          documentId={id}
          currentVersion={currentVersion}
          isOpen={isHistoryModalOpen}
          initialVersion={historyInitialVersion}
          onClose={closeHistoryModal}
          onRestoreSuccess={() => {
            const capturedGen = sessionGenRef.current;
            void fetchDocument(id)
              .then((doc) => {
                if (sessionGenRef.current !== capturedGen) return;
                const resolvedTitle = doc.title || 'Untitled';
                const docTags = doc.tags || [];
                setTitle(resolvedTitle);
                setContent(doc.content);
                setDebouncedPreviewContent(doc.content);
                setFolderId(doc.folderId);
                setTags(docTags);
                lastExtractedTagsRef.current = JSON.stringify(
                  extractTagsFromContent(doc.content),
                );
                setCurrentVersion(doc.currentVersion);
                setConflictDoc(null);
                saveAttemptRef.current = null;
                lastSavedSnapshotRef.current = JSON.stringify({
                  title: resolvedTitle,
                  content: doc.content,
                  folderId: doc.folderId ?? null,
                  tags: docTags,
                });
              })
              .catch((err) => {
                if (sessionGenRef.current !== capturedGen) return;
                console.error('Failed to reload document after restore:', err);
              });
          }}
        />
      )}
    </div>
  );
};

export default MarkdownEditorView;
