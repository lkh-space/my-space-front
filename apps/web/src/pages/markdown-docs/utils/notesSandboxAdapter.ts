import type {
  DocumentDetail,
  DocumentSummary,
  FolderTreeNode,
  TagItem,
} from '../../../entities/markdown';
import type {
  SandboxFolderEntity,
  SandboxNoteEntity,
} from '../../../entities/sandbox';

/**
 * 현재 URL 경로에 맞춰 v2(`/spaces/notes`) 또는 v1 호환(`/docs`) 베이스 경로를 반환합니다.
 */
export function resolveNotesBasePath(
  pathname: string,
): '/spaces/notes' | '/docs' {
  if (pathname.startsWith('/spaces/notes')) {
    return '/spaces/notes';
  }
  return '/docs';
}

/**
 * 평면 폴더 배열을 계층형 FolderTreeNode 트리로 변환합니다.
 */
export function buildSandboxFolderTree(
  folders: SandboxFolderEntity[],
): FolderTreeNode[] {
  const now = new Date().toISOString();
  const nodeMap = new Map<string, FolderTreeNode>();

  for (const folder of folders) {
    nodeMap.set(folder.id, {
      id: folder.id,
      name: folder.name,
      parentId: folder.parentId,
      createdAt: now,
      updatedAt: now,
      children: [],
    });
  }

  const roots: FolderTreeNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parentId && nodeMap.has(node.parentId) && node.parentId !== node.id) {
      nodeMap.get(node.parentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/**
 * 노트 목록으로부터 태그별 문서 수 목록을 산출합니다.
 */
export function buildSandboxTagItems(notes: SandboxNoteEntity[]): TagItem[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    for (const rawTag of note.tags) {
      const normalized = rawTag.trim().replace(/^#/, '');
      if (!normalized) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, documentCount]) => ({
      id: `sandbox-tag-${name}`,
      name,
      documentCount,
    }));
}

export function toDocumentSummary(
  note: SandboxNoteEntity,
  folderNameMap: Map<string, string>,
): DocumentSummary {
  return {
    id: note.id,
    title: note.title,
    folderId: note.folderId,
    folderName: note.folderId ? folderNameMap.get(note.folderId) ?? null : null,
    currentVersion: 1,
    tags: [...note.tags],
    createdAt: note.updatedAt,
    updatedAt: note.updatedAt,
  };
}

export function toDocumentDetail(note: SandboxNoteEntity): DocumentDetail {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    frontmatter: {},
    folderId: note.folderId,
    currentVersion: 1,
    tags: [...note.tags],
    createdAt: note.updatedAt,
    updatedAt: note.updatedAt,
  };
}
