import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as api from './markdownApi';

describe('markdownApi (v2)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fetchFolders는 GET /api/v1/folders 평면 목록을 parentId 기반 계층 트리로 변환해야 한다', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { id: 'f1', name: 'Docs', parentId: null },
          { id: 'f2', name: 'Architecture', parentId: 'f1' },
        ],
      }),
    } as unknown as Response);

    const res = await api.fetchFolders();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/folders',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
    expect(res).toEqual([
      {
        id: 'f1',
        name: 'Docs',
        parentId: null,
        children: [
          {
            id: 'f2',
            name: 'Architecture',
            parentId: 'f1',
            children: [],
          },
        ],
      },
    ]);
  });

  it('fetchDocuments는 GET /api/v1/documents 페이지 목록({items, meta})과 태그 객체 배열을 정규화해야 한다', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            id: 'd1',
            folderId: 'f1',
            title: '설계 문서',
            tags: [{ id: 't1', name: 'arch' }],
            currentVersion: 3,
            updatedAt: '2026-11-26T10:00:00Z',
          },
        ],
        meta: {
          currentPage: 2,
          limit: 20,
          totalCount: 25,
          totalPages: 2,
        },
      }),
    } as unknown as Response);

    const res = await api.fetchDocuments({
      folderId: 'f1',
      tag: 'arch',
      page: 2,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/documents?folderId=f1&tag=arch&page=2',
      expect.anything(),
    );
    expect(res.total).toBe(25);
    expect(res.page).toBe(2);
    expect(res.totalPages).toBe(2);
    expect(res.items[0]).toMatchObject({
      id: 'd1',
      title: '설계 문서',
      tags: ['arch'],
      currentVersion: 3,
    });
  });

  it('createDocument와 updateDocument는 Idempotency-Key 헤더와 v2 DocumentWrite/Update 스키마를 전송해야 한다', async () => {
    const assetUuid = '11111111-2222-4333-8444-555555555555';
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ documentId: 'doc-1', version: 1 }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ documentId: 'doc-1', version: 2 }),
      } as unknown as Response);

    const created = await api.createDocument(
      {
        folderId: null,
        title: 'New Doc',
        body: `# Hello\n![img](/api/v1/assets/${assetUuid})`,
        tags: ['notes', 'notes'],
      },
      { idempotencyKey: 'key-create-1' },
    );

    expect(created).toEqual({ documentId: 'doc-1', version: 1 });
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      '/api/v1/documents',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': 'key-create-1',
        }),
        body: JSON.stringify({
          folderId: null,
          title: 'New Doc',
          body: `# Hello\n![img](/api/v1/assets/${assetUuid})`,
          tags: ['notes'],
          assetIds: [assetUuid],
        }),
      }),
    );

    const updated = await api.updateDocument(
      'doc-1',
      {
        folderId: 'f1',
        title: 'Updated Doc',
        body: 'Updated body',
        tags: [],
        assetIds: [],
        expectedVersion: 1,
      },
      { idempotencyKey: 'key-update-1' },
    );

    expect(updated).toEqual({ documentId: 'doc-1', version: 2 });
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      '/api/v1/documents/doc-1',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({
          'Idempotency-Key': 'key-update-1',
        }),
        body: JSON.stringify({
          folderId: 'f1',
          title: 'Updated Doc',
          body: 'Updated body',
          tags: [],
          assetIds: [],
          expectedVersion: 1,
        }),
      }),
    );
  });

  it('deleteDocument는 expectedVersion 쿼리를 전달하고, restoreRevision은 Idempotency-Key 및 expectedVersion 본문을 전송해야 한다', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ documentId: 'doc-1', version: 4 }),
      } as unknown as Response);

    await api.deleteDocument('doc-1', 3);
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      '/api/v1/documents/doc-1?expectedVersion=3',
      expect.objectContaining({ method: 'DELETE' }),
    );

    const restored = await api.restoreRevision('doc-1', 1, 3, {
      idempotencyKey: 'key-restore-1',
    });
    expect(restored).toEqual({ documentId: 'doc-1', version: 4 });
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      '/api/v1/documents/doc-1/revisions/1/restore',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': 'key-restore-1',
        }),
        body: JSON.stringify({ expectedVersion: 3 }),
      }),
    );
  });

  it('compareRevisions는 fromVersion과 toVersion을 전달하고 from/to body를 매핑해야 한다', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        from: {
          version: 1,
          title: 'v1',
          createdAt: '2026-11-26T00:00:00Z',
          body: 'A',
        },
        to: {
          version: 2,
          title: 'v2',
          createdAt: '2026-11-26T01:00:00Z',
          body: 'B',
        },
      }),
    } as unknown as Response);

    const res = await api.compareRevisions('d1', 1, 2);
    expect(res.from.body).toBe('A');
    expect(res.to.body).toBe('B');
    expect(res.v1?.content).toBe('A');
    expect(res.v2?.content).toBe('B');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/documents/d1/revisions/compare?fromVersion=1&toVersion=2',
      expect.anything(),
    );
  });

  it('searchDocuments는 GET /api/v1/notes/search?q=...&limit=...를 호출해야 한다', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            documentId: 'doc-1',
            title: '테스트 노트',
            snippet: '<mark>test</mark> snippet',
            revision: 2,
          },
        ],
      }),
    } as unknown as Response);

    const res = await api.searchDocuments('test query', 15);
    expect(res.items[0]).toMatchObject({
      documentId: 'doc-1',
      id: 'doc-1',
      title: '테스트 노트',
      revision: 2,
    });
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/notes/search?q=test+query&limit=15',
      expect.anything(),
    );
  });

  it('exportDocumentPdf는 GET /api/v1/documents/{id}/export?format=pdf로 다운로드해야 한다', async () => {
    const mockBlob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({
        'content-disposition': 'attachment; filename="doc.pdf"',
      }),
      blob: async () => mockBlob,
    } as unknown as Response);

    const mockClick = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const elem = origCreateElement(tag);
      if (tag === 'a') {
        elem.click = mockClick;
      }
      return elem;
    });

    await api.exportDocumentPdf('d1', 'custom.pdf');

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/documents/d1/export?format=pdf',
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
      }),
    );
    expect(mockClick).toHaveBeenCalled();
  });

  it('uploadAsset은 POST /api/v1/assets로 file과 선택 documentId를 전송해야 한다', async () => {
    const assetUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        assetId: assetUuid,
        url: `/api/v1/assets/${assetUuid}`,
        mimeType: 'image/png',
        size: 1234,
      }),
    } as unknown as Response);

    const file = new File(['png'], 'shot.png', { type: 'image/png' });
    const res = await api.uploadAsset(file, 'doc-1');

    expect(res).toEqual({
      assetId: assetUuid,
      url: `/api/v1/assets/${assetUuid}`,
      mimeType: 'image/png',
      size: 1234,
      filename: 'shot.png',
    });
    const fetchArgs = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(fetchArgs?.[0]).toBe('/api/v1/assets');
    const form = fetchArgs?.[1]?.body as FormData;
    expect(form.get('file')).toBe(file);
    expect(form.get('documentId')).toBe('doc-1');
  });
});
