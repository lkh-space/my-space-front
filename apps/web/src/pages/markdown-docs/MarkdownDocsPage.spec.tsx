import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, CurrentUser, useCurrentUser } from '../../entities/auth';
import * as authApi from '../../entities/auth/api/authApi';
import { guestSandboxStore } from '../../entities/sandbox';
import { ToastProvider } from '../../shared/ui';
import { MarkdownDocsPage } from './MarkdownDocsPage';

const { mockFolders, mockTags, mockDocs, mockDocDetail } = vi.hoisted(() => {
  return {
    mockFolders: [
      { id: 'f-1', name: '아키텍처', parentId: null, createdAt: '', updatedAt: '', children: [] },
    ],
    mockTags: [
      { id: 't-1', name: 'architecture', documentCount: 3 },
    ],
    mockDocs: [
      {
        id: 'doc-1',
        title: '시스템 아키텍처 명세서',
        folderId: 'f-1',
        folderName: '아키텍처',
        tags: ['architecture'],
        currentVersion: 2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    mockDocDetail: {
      id: 'doc-1',
      title: '시스템 아키텍처 명세서',
      folderId: 'f-1',
      tags: ['architecture'],
      content: '# 시스템 아키텍처 명세서\n본문 내용입니다.',
      currentVersion: 2,
      frontmatter: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
});

// Mock markdown entity & api
vi.mock('../../entities/markdown', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../entities/markdown')>();
  const fetchFolders = vi.fn().mockResolvedValue(mockFolders);
  const fetchTags = vi.fn().mockResolvedValue(mockTags);
  const fetchDocuments = vi.fn().mockResolvedValue({ items: mockDocs, total: 1 });
  const fetchDocument = vi.fn().mockResolvedValue(mockDocDetail);
  const searchDocuments = vi.fn().mockResolvedValue({ items: [], total: 0 });
  const deleteDocument = vi.fn().mockResolvedValue(undefined);
  const createDocument = vi.fn().mockResolvedValue({ id: 'new-doc', title: '새 문서' });
  const updateDocument = vi.fn().mockResolvedValue({ id: 'doc-1', title: '시스템 아키텍처 명세서' });
  const exportPdf = vi.fn().mockResolvedValue(undefined);
  const downloadMarkdown = vi.fn();

  return {
    ...actual,
    fetchFolders,
    fetchTags,
    fetchDocuments,
    fetchDocument,
    searchDocuments,
    deleteDocument,
    createDocument,
    updateDocument,
    exportPdf,
    downloadMarkdown,
    markdownApi: {
      fetchFolders,
      getFolders: fetchFolders,
      fetchTags,
      getTags: fetchTags,
      fetchDocuments,
      getDocuments: fetchDocuments,
      fetchDocument,
      getDocument: fetchDocument,
      searchDocuments,
      deleteDocument,
      createDocument,
      updateDocument,
      exportPdf,
      downloadMarkdown,
    },
  };
});

const LocationTracker: React.FC = () => {
  const location = useLocation();
  return <div data-testid="notes-location">{location.pathname}</div>;
};

const guestUser: CurrentUser = {
  username: 'guest',
  displayName: 'Guest Reviewer',
  role: 'GUEST',
};

describe('MarkdownDocsPage Component & Sub-routing', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();

    if (typeof Range !== 'undefined') {
      Range.prototype.getClientRects = () =>
        ({
          item: () => null,
          length: 0,
          [Symbol.iterator]: () => [][Symbol.iterator](),
        } as unknown as DOMRectList);
      Range.prototype.getBoundingClientRect = () =>
        ({
          x: 0,
          y: 0,
          bottom: 0,
          height: 0,
          left: 0,
          right: 0,
          top: 0,
          width: 0,
          toJSON: () => ({ x: 0, y: 0 }),
        } as DOMRect);
    }
  });

  it('/docs 경로에서 DocumentLibraryView가 정상 마운트되어 문서 목록을 표출해야 한다', async () => {
    render(
      <MemoryRouter initialEntries={['/docs']}>
        <Routes>
          <Route path="docs/*" element={<MarkdownDocsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getByText('새 문서 작성')).toBeTruthy();
        expect(screen.getByText('Import .md')).toBeTruthy();
        expect(screen.getAllByText('시스템 아키텍처 명세서').length).toBeGreaterThan(0);
        expect(screen.getByText('아키텍처')).toBeTruthy();
      },
      { timeout: 10000 },
    );
  });

  it(
    '/docs/new 경로에서 MarkdownEditorView가 정상 마운트되어야 한다',
    async () => {
      render(
        <MemoryRouter initialEntries={['/docs/new']}>
          <Routes>
            <Route path="docs/*" element={<MarkdownDocsPage />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(
        () => {
          expect(screen.getByText('저장 (Save)')).toBeTruthy();
          expect(screen.getByText('Live Render Canvas')).toBeTruthy();
          expect(screen.getByText('GFM + KaTeX + Mermaid')).toBeTruthy();
        },
        { timeout: 10000 },
      );
    },
    15000
  );

  it('/docs/doc-1 경로에서 MarkdownDetailView(독서 모드)가 마운트되어야 한다', async () => {
    render(
      <MemoryRouter initialEntries={['/docs/doc-1']}>
        <Routes>
          <Route path="docs/*" element={<MarkdownDocsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getAllByText('시스템 아키텍처 명세서').length).toBeGreaterThan(0);
        expect(screen.getByText('수정하기')).toBeTruthy();
        expect(screen.getByText('v2 이력')).toBeTruthy();
        expect(screen.getByText('On This Page')).toBeTruthy();
      },
      { timeout: 10000 },
    );
  });

  describe('에디터 비즈니스 인터랙션 및 저장 흐름 (P1)', () => {
    it('/docs/new 에서 저장 버튼 클릭 시 createDocument가 호출되어야 한다', async () => {
      const markdown = await import('../../entities/markdown');
      const createSpy = vi.spyOn(markdown, 'createDocument').mockResolvedValueOnce({
        id: 'new-doc-123',
        title: '새 문서',
        folderId: null,
        tags: [],
        content: '',
        currentVersion: 1,
        frontmatter: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      render(
        <MemoryRouter initialEntries={['/docs/new']}>
          <Routes>
            <Route path="docs/*" element={<MarkdownDocsPage />} />
          </Routes>
        </MemoryRouter>
      );

      const saveBtn = await screen.findByRole(
        'button',
        { name: /저장 \(Save\)/i },
        { timeout: 10000 },
      );
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
      });
    }, 15000);

    it('/docs/doc-1/edit 에서 수정 후 저장 클릭 시 updateDocument가 호출되어야 한다', async () => {
      const markdown = await import('../../entities/markdown');
      const updateSpy = vi.spyOn(markdown, 'updateDocument').mockResolvedValueOnce({
        id: 'doc-1',
        title: '수정된 아키텍처 명세서',
        folderId: 'f-1',
        tags: ['architecture'],
        content: '수정된 내용',
        currentVersion: 3,
        frontmatter: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      render(
        <MemoryRouter initialEntries={['/docs/doc-1/edit']}>
          <Routes>
            <Route path="docs/*" element={<MarkdownDocsPage />} />
          </Routes>
        </MemoryRouter>
      );

      const saveBtn = await screen.findByRole(
        'button',
        { name: /저장 \(Save\)/i },
        { timeout: 10000 },
      );
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith('doc-1', expect.objectContaining({
          folderId: 'f-1',
        }));
      });
    });

    it('저장 실패 시 alert 호출 없이 지속 오류 배너를 표시하고 버튼이 다시 활성화되어야 한다', async () => {
      const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
      const markdown = await import('../../entities/markdown');
      vi.spyOn(markdown, 'createDocument').mockRejectedValueOnce(new Error('서버 저장 실패'));

      render(
        <MemoryRouter initialEntries={['/docs/new']}>
          <Routes>
            <Route path="docs/*" element={<MarkdownDocsPage />} />
          </Routes>
        </MemoryRouter>
      );

      const saveBtn = await screen.findByRole(
        'button',
        { name: /저장 \(Save\)/i },
        { timeout: 10000 },
      );
      fireEvent.click(saveBtn);

      await waitFor(
        () => {
          expect(screen.getByText('서버 저장 실패')).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(alertSpy).not.toHaveBeenCalled();
      expect(screen.getByText('저장 실패 · 편집 내용 유지')).toBeTruthy();
      expect(saveBtn.hasAttribute('disabled')).toBe(false);
    });

    it('v2 3종 뷰 모드(편집/분할/미리보기) 전환 및 /spaces/notes 베이스 경로 유지가 동작해야 한다', async () => {
      const markdown = await import('../../entities/markdown');
      vi.spyOn(markdown, 'createDocument').mockResolvedValueOnce({
        id: 'v2-doc-1',
        title: '새 문서',
        folderId: null,
        tags: [],
        content: '# 테스트',
        currentVersion: 1,
        frontmatter: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/spaces/notes/new']}>
          <LocationTracker />
          <Routes>
            <Route path="spaces/notes/*" element={<MarkdownDocsPage />} />
          </Routes>
        </MemoryRouter>,
      );

      // 초기 기본값: 분할 뷰(에디터 + 미리보기 동시 표시)
      expect(await screen.findByText('Live Render Canvas')).toBeTruthy();
      expect(container.querySelector('.editor-pane-left')).toBeTruthy();
      expect(container.querySelector('.editor-pane-right')).toBeTruthy();

      // 편집 단독
      fireEvent.click(screen.getByRole('tab', { name: '편집' }));
      expect(container.querySelector('.editor-pane-left')).toBeTruthy();
      expect(container.querySelector('.editor-pane-right')).toBeNull();

      // 미리보기 단독
      fireEvent.click(screen.getByRole('tab', { name: '미리보기' }));
      expect(container.querySelector('.editor-pane-left')).toBeNull();
      expect(container.querySelector('.editor-pane-right')).toBeTruthy();

      // 저장 시 /spaces/notes/v2-doc-1 로 이동
      fireEvent.click(screen.getByRole('button', { name: /저장 \(Save\)/i }));
      await waitFor(() => {
        expect(screen.getByTestId('notes-location').textContent).toBe(
          '/spaces/notes/v2-doc-1',
        );
      });
    });
  });

  describe('방문자(GUEST) 인메모리 노트 샌드박스 격리 (ADR-0007, FE-005)', () => {
    afterEach(() => {
      global.fetch = originalFetch;
      guestSandboxStore.setGuestMode(false);
      guestSandboxStore.resetToInitialSeed();
    });

    it('GUEST 모드에서 /spaces/notes 접속 시 개인 마크다운 API를 호출하지 않고 인메모리에서 조회·작성·저장한다', async () => {
      guestSandboxStore.setGuestMode(true);
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }) as unknown as typeof fetch;

      const markdown = await import('../../entities/markdown');
      const initialCount = guestSandboxStore.getSnapshot().notes.length;

      render(
        <MemoryRouter initialEntries={['/spaces/notes']}>
          <AuthProvider initialUser={guestUser} initialLoading={false}>
            <ToastProvider>
              <LocationTracker />
              <Routes>
                <Route path="spaces/notes/*" element={<MarkdownDocsPage />} />
              </Routes>
            </ToastProvider>
          </AuthProvider>
        </MemoryRouter>,
      );

      expect(
        await screen.findByText('방문자 체험 모드 — 인메모리 노트 샌드박스'),
      ).toBeTruthy();
      expect(
        screen.getAllByText('my-space 체험 워크스페이스 안내').length,
      ).toBeGreaterThanOrEqual(1);

      expect(markdown.fetchDocuments).not.toHaveBeenCalled();
      expect(markdown.fetchFolders).not.toHaveBeenCalled();
      expect(markdown.fetchTags).not.toHaveBeenCalled();

      // 새 문서 작성 -> 저장 -> GuestSandboxStore 반영 및 토스트 확인
      fireEvent.click(screen.getByRole('button', { name: /새 문서 작성/ }));
      expect(
        await screen.findByRole('button', { name: /저장 \(Save\)/i }),
      ).toBeTruthy();
      fireEvent.click(
        screen.getByRole('button', { name: /저장 \(Save\)/i }),
      );

      await waitFor(() => {
        expect(guestSandboxStore.getSnapshot().notes.length).toBe(
          initialCount + 1,
        );
      });
      expect(markdown.createDocument).not.toHaveBeenCalled();
      expect(
        await screen.findByText(
          '체험 데이터가 임시 반영되었습니다. (서버 미저장)',
        ),
      ).toBeTruthy();
      expect(screen.getByTestId('notes-location').textContent).toMatch(
        /^\/spaces\/notes\/sandbox-note-/,
      );
    }, 15000);
  });

  it('/spaces/notes?action=new&folder=work 진입 시 폴더 파라미터를 유지한 채 새 노트 편집 화면으로 리디렉션해야 한다', async () => {
    const FullLocationTracker = () => {
      const loc = useLocation();
      return (
        <div data-testid="notes-full-location">{`${loc.pathname}${loc.search}`}</div>
      );
    };

    render(
      <MemoryRouter initialEntries={['/spaces/notes?action=new&folder=work']}>
        <ToastProvider>
          <FullLocationTracker />
          <Routes>
            <Route path="spaces/notes/*" element={<MarkdownDocsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('button', { name: /저장 \(Save\)/i }),
    ).toBeTruthy();
    expect(screen.getByTestId('notes-full-location').textContent).toBe(
      '/spaces/notes/new?folder=work&folderId=work',
    );
  });

  it('/spaces/notes?view=preview, ?modal=version-diff&versionId=2, ?folder= 쿼리 파라미터를 연동해야 한다', async () => {
    const markdown = await import('../../entities/markdown');
    vi.spyOn(markdown, 'fetchRevisions').mockResolvedValueOnce([
      {
        id: 'rev-2',
        documentId: 'doc-1',
        version: 2,
        title: '2차 수정',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'rev-1',
        documentId: 'doc-1',
        version: 1,
        title: '초안',
        createdAt: new Date().toISOString(),
      },
    ]);
    vi.spyOn(markdown, 'compareRevisions').mockResolvedValueOnce({
      baseVersion: 2,
      baseContent: 'v2 content',
      targetVersion: 1,
      targetContent: 'v1 content',
      v1: { version: 1, content: 'v1 content' },
      v2: { version: 2, content: 'v2 content' },
    });

    const FullLocationTracker = () => {
      const loc = useLocation();
      return (
        <div data-testid="notes-query-location">{`${loc.pathname}${loc.search}`}</div>
      );
    };

    const { container, unmount } = render(
      <MemoryRouter initialEntries={['/spaces/notes/doc-1/edit?view=preview&modal=version-diff&versionId=2']}>
        <ToastProvider>
          <FullLocationTracker />
          <Routes>
            <Route path="spaces/notes/*" element={<MarkdownDocsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Revision History & Diff Viewer', undefined, {
        timeout: 10000,
      }),
    ).toBeTruthy();
    expect(container.querySelector('.editor-pane-left')).toBeNull();
    expect(container.querySelector('.editor-pane-right')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => {
      expect(screen.queryByText('Revision History & Diff Viewer')).toBeNull();
    });
    expect(screen.getByTestId('notes-query-location').textContent).toBe(
      '/spaces/notes/doc-1/edit?view=preview',
    );
    unmount();

    // 라이브러리 ?folder=&noteId= 연동 확인
    render(
      <MemoryRouter initialEntries={['/spaces/notes?folder=f-1&noteId=doc-1']}>
        <ToastProvider>
          <FullLocationTracker />
          <Routes>
            <Route path="spaces/notes/*" element={<MarkdownDocsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(
      (
        await screen.findAllByText('시스템 아키텍처 명세서', undefined, {
          timeout: 10000,
        })
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.getByTestId('notes-query-location').textContent).toContain(
      'folder=f-1',
    );
    expect(screen.getByTestId('notes-query-location').textContent).toContain(
      'noteId=doc-1',
    );
  }, 15000);

  it('세션 전환(sessionGeneration 증가) 이후 지연 도착한 fetchDocuments 응답은 현재 세션 화면을 덮어쓰지 않아야 한다', async () => {
    const markdown = await import('../../entities/markdown');
    let resolveStaleDocs: (
      value: Awaited<ReturnType<typeof markdown.fetchDocuments>>,
    ) => void = () => undefined;
    let listCallCount = 0;

    vi.spyOn(authApi, 'fetchCurrentUser')
      .mockResolvedValueOnce({
        username: 'owner-1',
        displayName: 'Owner 1',
        role: 'OWNER',
      })
      .mockResolvedValueOnce({
        username: 'owner-2',
        displayName: 'Owner 2',
        role: 'OWNER',
      });

    vi.spyOn(markdown, 'fetchDocuments').mockImplementation(async (params) => {
      if (params?.tag === '__untagged__') {
        return { items: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      listCallCount += 1;
      if (listCallCount === 1) {
        return new Promise((resolve) => {
          resolveStaleDocs = resolve;
        });
      }
      return {
        items: [
          {
            id: 'doc-new',
            title: '새 세션 문서',
            folderId: null,
            folderName: null,
            tags: [],
            currentVersion: 1,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 1,
        limit: 50,
        totalPages: 1,
      };
    });

    const SessionSwitchProbe = () => {
      const { refetch } = useCurrentUser();
      return (
        <button type="button" onClick={() => void refetch()}>
          세션 전환
        </button>
      );
    };

    render(
      <MemoryRouter initialEntries={['/docs']}>
        <AuthProvider>
          <ToastProvider>
            <SessionSwitchProbe />
            <Routes>
              <Route path="docs/*" element={<MarkdownDocsPage />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(listCallCount).toBe(1);
    });

    fireEvent.click(screen.getByRole('button', { name: '세션 전환' }));

    expect(
      (await screen.findAllByText('새 세션 문서')).length,
    ).toBeGreaterThan(0);

    resolveStaleDocs({
      items: [
        {
          id: 'doc-stale',
          title: '이전 세션 지연 문서',
          folderId: null,
          folderName: null,
          tags: [],
          currentVersion: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      total: 1,
      page: 1,
      limit: 50,
      totalPages: 1,
    });

    await waitFor(() => {
      expect(screen.getAllByText('새 세션 문서').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('이전 세션 지연 문서')).toBeNull();
  });
});

