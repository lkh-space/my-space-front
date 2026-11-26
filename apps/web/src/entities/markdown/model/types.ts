// ==========================================
// 1. Folder (계층형 폴더)
// ==========================================
export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
}

export interface FolderTreeNode extends FolderItem {
  createdAt?: string;
  updatedAt?: string;
  children: FolderTreeNode[];
}

export type FolderDto = FolderTreeNode;

export interface CreateFolderRequest {
  name: string;
  parentId?: string | null;
}

export interface UpdateFolderRequest {
  name?: string;
  parentId?: string | null;
}

// ==========================================
// 2. Tag (태그)
// ==========================================
export interface TagItem {
  id: string;
  name: string;
  documentCount?: number;
}

// ==========================================
// 3. Document (문서)
// ==========================================
export interface DocumentSummary {
  id: string;
  title: string;
  folderId: string | null;
  folderName: string | null;
  currentVersion: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  snippet?: string;
}

export interface DocumentDetail {
  id: string;
  title: string;
  body?: string;
  content: string; // UI 하위 호환(body와 동일 원문 마크다운 본문)
  frontmatter: Record<string, unknown>;
  folderId: string | null;
  currentVersion: number;
  version?: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentListMeta {
  currentPage: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface DocumentListResponse {
  items: DocumentSummary[];
  meta: DocumentListMeta;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SaveDocumentResult {
  documentId: string;
  version: number;
}

export interface CreateDocumentRequest {
  folderId: string | null;
  title: string;
  body?: string;
  content?: string;
  tags: string[];
  assetIds?: string[];
}

export interface UpdateDocumentRequest {
  folderId: string | null;
  title: string;
  body?: string;
  content?: string;
  tags: string[];
  assetIds?: string[];
  expectedVersion: number;
}

export interface DocumentQuery {
  folderId?: string | null;
  tag?: string;
  page?: number;
  limit?: number;
}

// ==========================================
// 4. Revision (수정 이력)
// ==========================================
export interface RevisionSummary {
  id: string;
  documentId: string;
  version: number;
  title: string;
  createdAt: string;
}

export interface RevisionDetail {
  version: number;
  title: string;
  createdAt: string;
  body: string;
  content: string;
}

export interface RevisionCompareResponse {
  from: RevisionDetail;
  to: RevisionDetail;
  baseVersion: number;
  baseContent: string;
  targetVersion: number;
  targetContent: string;
  documentId?: string;
  v1?: {
    version: number;
    title?: string;
    content: string;
    createdAt?: string;
  };
  v2?: {
    version: number;
    title?: string;
    content: string;
    createdAt?: string;
  };
}

// ==========================================
// 5. Search (전문 검색)
// ==========================================
export interface SearchItem {
  documentId: string;
  id: string;
  title: string;
  snippet: string;
  revision: number;
  folderId?: string | null;
  tags?: string[];
  updatedAt?: string;
}

export interface SearchResponse {
  items: SearchItem[];
  total: number;
}

// ==========================================
// 6. Asset (이미지/첨부파일)
// ==========================================
export interface AssetUploadResponse {
  assetId: string;
  url: string;
  mimeType: string;
  size: number;
  filename?: string;
}
