import {
  AssetUploadResponse,
  CreateDocumentRequest,
  CreateFolderRequest,
  DocumentDetail,
  DocumentListMeta,
  DocumentListResponse,
  DocumentQuery,
  DocumentSummary,
  FolderItem,
  FolderTreeNode,
  RevisionCompareResponse,
  RevisionDetail,
  RevisionSummary,
  SaveDocumentResult,
  SearchItem,
  SearchResponse,
  TagItem,
  UpdateDocumentRequest,
  UpdateFolderRequest,
} from '../model/types';
import {
  createIdempotencyKey,
  deleteRequest,
  downloadGetBlob,
  getJson,
  patchJson,
  postFormData,
  postJson,
  putJson,
  triggerBlobDownload,
} from '../../../shared/api';

const BASE_URL = '/api/v1';

const ASSET_UUID_PATTERN =
  /\/api\/v1\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?=[?#)\s"']|$)/gi;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeTagNames(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of rawTags) {
    let name = '';
    if (typeof entry === 'string') {
      name = entry.trim();
    } else {
      const obj = asRecord(entry);
      if (obj && typeof obj.name === 'string') {
        name = obj.name.trim();
      }
    }
    if (name && !seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  return result;
}

/**
 * 평면 폴더 목록({items})을 parentId 기반 계층 트리로 조립합니다.
 */
export function buildFolderTree(items: readonly FolderItem[]): FolderTreeNode[] {
  const nodeMap = new Map<string, FolderTreeNode>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string') continue;
    nodeMap.set(item.id, {
      id: item.id,
      name: typeof item.name === 'string' ? item.name : '새 폴더',
      parentId: typeof item.parentId === 'string' ? item.parentId : null,
      children: [],
    });
  }

  const roots: FolderTreeNode[] = [];
  for (const node of nodeMap.values()) {
    if (
      node.parentId &&
      node.parentId !== node.id &&
      nodeMap.has(node.parentId)
    ) {
      nodeMap.get(node.parentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/**
 * 마크다운 본문에서 참조 중인 첨부 Asset UUID 목록을 중복 없이 추출합니다.
 */
export function extractAssetIdsFromBody(body: string): string[] {
  if (!body) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  ASSET_UUID_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = ASSET_UUID_PATTERN.exec(body);
  while (match !== null) {
    const assetId = match[1].toLowerCase();
    if (!seen.has(assetId)) {
      seen.add(assetId);
      result.push(assetId);
    }
    match = ASSET_UUID_PATTERN.exec(body);
  }
  return result;
}

function normalizeFolderItem(raw: unknown): FolderItem | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string') {
    return null;
  }
  return {
    id: obj.id,
    name: typeof obj.name === 'string' ? obj.name : '새 폴더',
    parentId: typeof obj.parentId === 'string' ? obj.parentId : null,
  };
}

// ==========================================
// 1. Folders
// ==========================================

export async function fetchFolders(init?: RequestInit): Promise<FolderTreeNode[]> {
  const raw = await getJson<unknown>(`${BASE_URL}/folders`, init);
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];
  const items = rawItems
    .map(normalizeFolderItem)
    .filter((item): item is FolderItem => item !== null);
  return buildFolderTree(items);
}

export async function createFolder(
  req: CreateFolderRequest,
): Promise<FolderTreeNode> {
  const raw = await postJson<unknown>(`${BASE_URL}/folders`, {
    name: req.name,
    parentId: req.parentId ?? null,
  });
  const item = normalizeFolderItem(raw);
  if (!item) {
    throw new Error('서버에서 반환된 폴더 형식을 해석할 수 없습니다.');
  }
  return { ...item, children: [] };
}

export async function updateFolder(
  id: string,
  req: UpdateFolderRequest,
): Promise<FolderTreeNode> {
  const patch: Record<string, unknown> = {};
  if (req.name !== undefined) {
    patch.name = req.name;
  }
  if (req.parentId !== undefined) {
    patch.parentId = req.parentId;
  }

  const raw = await patchJson<unknown>(
    `${BASE_URL}/folders/${encodeURIComponent(id)}`,
    patch,
  );
  const item = normalizeFolderItem(raw);
  if (!item) {
    throw new Error('서버에서 반환된 폴더 수정 응답을 해석할 수 없습니다.');
  }
  return { ...item, children: [] };
}

export async function deleteFolder(id: string): Promise<void> {
  return deleteRequest(`${BASE_URL}/folders/${encodeURIComponent(id)}`);
}

// ==========================================
// 2. Tags
// ==========================================

export async function fetchTags(init?: RequestInit): Promise<TagItem[]> {
  const raw = await getJson<unknown>(`${BASE_URL}/tags`, init);
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  return rawItems
    .map((entry) => asRecord(entry))
    .filter(
      (entry): entry is Record<string, unknown> =>
        entry !== null &&
        typeof entry.id === 'string' &&
        typeof entry.name === 'string',
    )
    .map((entry) => ({
      id: String(entry.id),
      name: String(entry.name),
      ...(typeof entry.documentCount === 'number'
        ? { documentCount: entry.documentCount }
        : {}),
    }));
}

// ==========================================
// 3. Documents
// ==========================================

function normalizeDocumentSummary(raw: unknown): DocumentSummary | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string') {
    return null;
  }
  const updatedAt =
    typeof obj.updatedAt === 'string'
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    id: obj.id,
    title: typeof obj.title === 'string' ? obj.title : '제목 없음',
    folderId: typeof obj.folderId === 'string' ? obj.folderId : null,
    folderName: typeof obj.folderName === 'string' ? obj.folderName : null,
    currentVersion:
      typeof obj.currentVersion === 'number' && obj.currentVersion >= 1
        ? Math.floor(obj.currentVersion)
        : 1,
    tags: normalizeTagNames(obj.tags),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : updatedAt,
    updatedAt,
  };
}

function normalizeDocumentDetail(raw: unknown): DocumentDetail {
  const obj = asRecord(raw) ?? {};
  const body =
    typeof obj.body === 'string'
      ? obj.body
      : typeof obj.content === 'string'
        ? obj.content
        : '';
  const updatedAt =
    typeof obj.updatedAt === 'string'
      ? obj.updatedAt
      : new Date().toISOString();
  const currentVersion =
    typeof obj.currentVersion === 'number' && obj.currentVersion >= 1
      ? Math.floor(obj.currentVersion)
      : typeof obj.version === 'number' && obj.version >= 1
        ? Math.floor(obj.version)
        : 1;

  return {
    id: typeof obj.id === 'string' ? obj.id : '',
    title: typeof obj.title === 'string' ? obj.title : 'Untitled',
    body,
    content: body,
    frontmatter: asRecord(obj.frontmatter) ?? {},
    folderId: typeof obj.folderId === 'string' ? obj.folderId : null,
    currentVersion,
    version: currentVersion,
    tags: normalizeTagNames(obj.tags),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : updatedAt,
    updatedAt,
  };
}

function normalizeDocumentMeta(
  rawMeta: unknown,
  fallbackObj: Record<string, unknown> | null,
  itemCount: number,
): DocumentListMeta {
  const metaObj = asRecord(rawMeta);
  const currentPage =
    typeof metaObj?.currentPage === 'number'
      ? metaObj.currentPage
      : typeof fallbackObj?.page === 'number'
        ? fallbackObj.page
        : 1;
  const limit =
    typeof metaObj?.limit === 'number'
      ? metaObj.limit
      : typeof fallbackObj?.limit === 'number'
        ? fallbackObj.limit
        : 20;
  const totalCount =
    typeof metaObj?.totalCount === 'number'
      ? metaObj.totalCount
      : typeof fallbackObj?.total === 'number'
        ? fallbackObj.total
        : itemCount;
  const totalPages =
    typeof metaObj?.totalPages === 'number'
      ? metaObj.totalPages
      : typeof fallbackObj?.totalPages === 'number'
        ? fallbackObj.totalPages
        : totalCount > 0
          ? 1
          : 0;

  return { currentPage, limit, totalCount, totalPages };
}

export async function fetchDocuments(
  query: DocumentQuery = {},
  init?: RequestInit,
): Promise<DocumentListResponse> {
  const params = new URLSearchParams();
  if (query.folderId !== undefined && query.folderId !== null && query.folderId !== '') {
    params.set('folderId', query.folderId);
  }
  if (query.tag && query.tag !== '__untagged__') {
    params.set('tag', query.tag);
  }
  if (query.page !== undefined) {
    params.set('page', String(query.page));
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }

  const queryStr = params.toString();
  const url = `${BASE_URL}/documents${queryStr ? `?${queryStr}` : ''}`;
  const raw = await getJson<unknown>(url, init);
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items) ? obj.items : [];
  const items = rawItems
    .map(normalizeDocumentSummary)
    .filter((item): item is DocumentSummary => item !== null);
  const meta = normalizeDocumentMeta(obj?.meta, obj, items.length);

  return {
    items,
    meta,
    total: meta.totalCount,
    page: meta.currentPage,
    limit: meta.limit,
    totalPages: meta.totalPages,
  };
}

export async function fetchDocument(
  id: string,
  init?: RequestInit,
): Promise<DocumentDetail> {
  const raw = await getJson<unknown>(
    `${BASE_URL}/documents/${encodeURIComponent(id)}`,
    init,
  );
  return normalizeDocumentDetail(raw);
}

export interface IdempotentWriteOptions {
  idempotencyKey?: string;
}

export async function createDocument(
  req: CreateDocumentRequest,
  options: IdempotentWriteOptions = {},
): Promise<SaveDocumentResult> {
  const body = req.body ?? req.content ?? '';
  const tags = Array.from(
    new Set(req.tags.map((t) => t.trim()).filter(Boolean)),
  );
  const assetIds = Array.from(
    new Set(req.assetIds ?? extractAssetIdsFromBody(body)),
  );

  const payload = {
    folderId: req.folderId ?? null,
    title: req.title.trim() || 'Untitled',
    body,
    tags,
    assetIds,
  };

  return postJson<SaveDocumentResult>(`${BASE_URL}/documents`, payload, {
    headers: {
      'Idempotency-Key': options.idempotencyKey ?? createIdempotencyKey(),
    },
  });
}

export async function updateDocument(
  id: string,
  req: UpdateDocumentRequest,
  options: IdempotentWriteOptions = {},
): Promise<SaveDocumentResult> {
  const body = req.body ?? req.content ?? '';
  const tags = Array.from(
    new Set(req.tags.map((t) => t.trim()).filter(Boolean)),
  );
  const assetIds = Array.from(
    new Set(req.assetIds ?? extractAssetIdsFromBody(body)),
  );

  const payload = {
    folderId: req.folderId ?? null,
    title: req.title.trim() || 'Untitled',
    body,
    tags,
    assetIds,
    expectedVersion: req.expectedVersion,
  };

  return putJson<SaveDocumentResult>(
    `${BASE_URL}/documents/${encodeURIComponent(id)}`,
    payload,
    {
      headers: {
        'Idempotency-Key': options.idempotencyKey ?? createIdempotencyKey(),
      },
    },
  );
}

export async function deleteDocument(
  id: string,
  expectedVersion: number,
): Promise<void> {
  const params = new URLSearchParams({
    expectedVersion: String(expectedVersion),
  });
  return deleteRequest(
    `${BASE_URL}/documents/${encodeURIComponent(id)}?${params.toString()}`,
  );
}

function parseImportedMarkdownMeta(rawText: string, filename: string): {
  title: string;
  tags: string[];
} {
  let title = '';
  const tags: string[] = [];
  const trimmed = rawText.trimStart();
  const fmMatch = trimmed.match(/^---\r?\n([\s\S]*?)\r?\n---/);

  if (fmMatch) {
    let inListTags = false;
    for (const rawLine of fmMatch[1].split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.startsWith('title:')) {
        inListTags = false;
        title = line.slice(6).trim().replace(/^['"]|['"]$/g, '');
      } else if (line.startsWith('tags:')) {
        const afterColon = line.slice(5).trim();
        if (afterColon.startsWith('[') && afterColon.endsWith(']')) {
          afterColon
            .slice(1, -1)
            .split(',')
            .map((t) => t.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, ''))
            .filter(Boolean)
            .forEach((t) => tags.push(t));
        } else if (!afterColon) {
          inListTags = true;
        } else {
          afterColon
            .split(',')
            .map((t) => t.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, ''))
            .filter(Boolean)
            .forEach((t) => tags.push(t));
        }
      } else if (inListTags && line.startsWith('-')) {
        const tag = line.slice(1).trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '');
        if (tag) tags.push(tag);
      } else if (line) {
        inListTags = false;
      }
    }
  }

  if (!title) {
    const bodyWithoutFm = fmMatch ? trimmed.slice(fmMatch[0].length) : trimmed;
    const headingMatch = bodyWithoutFm.match(/^#\s+(.+)$/m);
    if (headingMatch?.[1]) {
      title = headingMatch[1].trim();
    }
  }

  if (!title) {
    title = filename.replace(/\.(md|markdown)$/i, '').trim() || '가져온 문서';
  }

  return { title, tags: Array.from(new Set(tags)) };
}

/**
 * 로컬 .md 파일을 읽어 새 노트로 저장합니다 (`POST /api/v1/documents`).
 */
export async function importDocument(
  file: File,
  folderId?: string | null,
): Promise<SaveDocumentResult> {
  const body = await file.text();
  const { title, tags } = parseImportedMarkdownMeta(body, file.name);
  return createDocument({
    folderId: folderId ?? null,
    title,
    body,
    tags,
    assetIds: extractAssetIdsFromBody(body),
  });
}

export function getExportMdUrl(id: string): string {
  return `${BASE_URL}/documents/${encodeURIComponent(id)}/export?format=md`;
}

export function getExportPdfUrl(id: string): string {
  return `${BASE_URL}/documents/${encodeURIComponent(id)}/export?format=pdf`;
}

/**
 * 저장된 노트를 서버에서 지정한 형식(md | pdf)으로 내려받습니다 (`GET /api/v1/documents/{id}/export?format=...`).
 */
export async function exportDocument(
  id: string,
  format: 'md' | 'pdf',
  customFilename?: string,
): Promise<void> {
  const url =
    format === 'md' ? getExportMdUrl(id) : getExportPdfUrl(id);
  const fallbackName =
    customFilename || (format === 'md' ? 'document.md' : 'document.pdf');
  const result = await downloadGetBlob(url, fallbackName, {
    headers: {
      Accept: format === 'md' ? 'text/markdown' : 'application/pdf',
    },
  });
  triggerBlobDownload(result.blob, customFilename || result.filename);
}

/**
 * 저장된 마크다운 문서를 PDF 파일로 직접 다운로드합니다 (`GET /api/v1/documents/{id}/export?format=pdf`).
 */
export async function exportDocumentPdf(
  id: string,
  customFilename?: string,
): Promise<void> {
  return exportDocument(id, 'pdf', customFilename);
}

export async function exportPdf(id: string): Promise<void> {
  return exportDocument(id, 'pdf');
}

export function downloadMarkdown(doc: { title: string; content: string }): void {
  const blob = new Blob([doc.content], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${doc.title || 'document'}.md`);
}

// ==========================================
// 4. Revisions
// ==========================================

export async function fetchRevisions(
  documentId: string,
): Promise<RevisionSummary[]> {
  const raw = await getJson<unknown>(
    `${BASE_URL}/documents/${encodeURIComponent(documentId)}/revisions`,
  );
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  return rawItems
    .map((entry) => asRecord(entry))
    .filter(
      (entry): entry is Record<string, unknown> =>
        entry !== null && typeof entry.version === 'number',
    )
    .map((entry) => {
      const version = Math.floor(entry.version as number);
      return {
        id:
          typeof entry.id === 'string'
            ? entry.id
            : `${documentId}-v${version}`,
        documentId:
          typeof entry.documentId === 'string' ? entry.documentId : documentId,
        version,
        title: typeof entry.title === 'string' ? entry.title : `v${version}`,
        createdAt:
          typeof entry.createdAt === 'string'
            ? entry.createdAt
            : new Date().toISOString(),
      };
    });
}

function normalizeRevisionDetail(raw: unknown): RevisionDetail {
  const obj = asRecord(raw) ?? {};
  const body =
    typeof obj.body === 'string'
      ? obj.body
      : typeof obj.content === 'string'
        ? obj.content
        : '';
  const version =
    typeof obj.version === 'number' && obj.version >= 1
      ? Math.floor(obj.version)
      : 1;

  return {
    version,
    title: typeof obj.title === 'string' ? obj.title : `v${version}`,
    createdAt:
      typeof obj.createdAt === 'string'
        ? obj.createdAt
        : new Date().toISOString(),
    body,
    content: body,
  };
}

export async function fetchRevision(
  documentId: string,
  version: number,
): Promise<RevisionDetail> {
  const raw = await getJson<unknown>(
    `${BASE_URL}/documents/${encodeURIComponent(documentId)}/revisions/${version}`,
  );
  return normalizeRevisionDetail(raw);
}

export async function compareRevisions(
  documentId: string,
  fromVersion: number,
  toVersion: number,
): Promise<RevisionCompareResponse> {
  const params = new URLSearchParams({
    fromVersion: String(fromVersion),
    toVersion: String(toVersion),
  });
  const raw = await getJson<unknown>(
    `${BASE_URL}/documents/${encodeURIComponent(documentId)}/revisions/compare?${params.toString()}`,
  );
  const obj = asRecord(raw) ?? {};
  const from = normalizeRevisionDetail(obj.from);
  const to = normalizeRevisionDetail(obj.to);

  return {
    from,
    to,
    documentId,
    baseVersion: to.version,
    baseContent: to.body,
    targetVersion: from.version,
    targetContent: from.body,
    v1: {
      version: from.version,
      title: from.title,
      content: from.body,
      createdAt: from.createdAt,
    },
    v2: {
      version: to.version,
      title: to.title,
      content: to.body,
      createdAt: to.createdAt,
    },
  };
}

export async function restoreRevision(
  documentId: string,
  version: number,
  expectedVersion: number,
  options: IdempotentWriteOptions = {},
): Promise<SaveDocumentResult> {
  return postJson<SaveDocumentResult>(
    `${BASE_URL}/documents/${encodeURIComponent(documentId)}/revisions/${version}/restore`,
    { expectedVersion },
    {
      headers: {
        'Idempotency-Key': options.idempotencyKey ?? createIdempotencyKey(),
      },
    },
  );
}

// ==========================================
// 5. Search
// ==========================================

export async function searchDocuments(
  q: string,
  limit = 20,
  init?: RequestInit,
): Promise<SearchResponse> {
  const params = new URLSearchParams({
    q,
    limit: String(limit),
  });
  const raw = await getJson<unknown>(
    `${BASE_URL}/notes/search?${params.toString()}`,
    init,
  );
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items) ? obj.items : [];
  const items: SearchItem[] = rawItems
    .map((entry) => asRecord(entry))
    .filter(
      (entry): entry is Record<string, unknown> =>
        entry !== null &&
        (typeof entry.documentId === 'string' || typeof entry.id === 'string'),
    )
    .map((entry) => {
      const documentId =
        typeof entry.documentId === 'string'
          ? entry.documentId
          : String(entry.id);
      return {
        documentId,
        id: documentId,
        title: typeof entry.title === 'string' ? entry.title : '제목 없음',
        snippet: typeof entry.snippet === 'string' ? entry.snippet : '',
        revision:
          typeof entry.revision === 'number' ? Math.floor(entry.revision) : 1,
        folderId: typeof entry.folderId === 'string' ? entry.folderId : null,
        tags: normalizeTagNames(entry.tags),
        updatedAt:
          typeof entry.updatedAt === 'string' ? entry.updatedAt : undefined,
      };
    });

  return {
    items,
    total: items.length,
  };
}

// ==========================================
// 6. Assets
// ==========================================

export async function uploadAsset(
  file: File,
  documentId?: string,
): Promise<AssetUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (documentId) {
    formData.append('documentId', documentId);
  }
  const raw = await postFormData<unknown>(`${BASE_URL}/assets`, formData);
  const obj = asRecord(raw) ?? {};
  return {
    assetId: typeof obj.assetId === 'string' ? obj.assetId : '',
    url: typeof obj.url === 'string' ? obj.url : '',
    mimeType:
      typeof obj.mimeType === 'string'
        ? obj.mimeType
        : file.type || 'image/png',
    size: typeof obj.size === 'number' ? obj.size : file.size,
    filename: file.name,
  };
}

// ==========================================
// 7. Unified API Client
// ==========================================

export const markdownApi = {
  buildFolderTree,
  extractAssetIdsFromBody,
  fetchFolders,
  getFolders: fetchFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  fetchTags,
  getTags: fetchTags,
  fetchDocuments,
  getDocuments: fetchDocuments,
  fetchDocument,
  getDocument: fetchDocument,
  createDocument,
  updateDocument,
  deleteDocument,
  downloadMarkdown,
  exportDocument,
  exportDocumentPdf,
  exportPdf,
  importDocument,
  fetchRevisions,
  fetchRevision,
  compareRevisions,
  restoreRevision,
  searchDocuments,
  uploadAsset,
};
