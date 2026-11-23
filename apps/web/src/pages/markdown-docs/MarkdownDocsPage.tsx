import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import './styles/markdown-docs.css';

const DocumentLibraryView = lazy(() => import('./views/DocumentLibraryView'));
const MarkdownEditorView = lazy(() => import('./views/MarkdownEditorView'));
const MarkdownDetailView = lazy(() => import('./views/MarkdownDetailView'));

const SubViewFallback: React.FC = () => (
  <div
    className="flex-1 flex items-center justify-center p-12 text-label-sm font-label-sm text-outline"
    role="status"
    aria-label="문서 뷰 로딩 중"
  >
    <span className="material-symbols-outlined text-xl animate-spin mr-2">
      progress_activity
    </span>
    <span>워크스페이스를 불러오는 중입니다...</span>
  </div>
);

const MarkdownIndexEntry: React.FC = () => {
  const [searchParams] = useSearchParams();

  if (searchParams.get('action') === 'new') {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('action');
    const folder = nextParams.get('folder') || nextParams.get('folderId');
    if (folder && !nextParams.has('folderId')) {
      nextParams.set('folderId', folder);
    }
    const search = nextParams.toString();
    return <Navigate to={search ? `new?${search}` : 'new'} replace />;
  }

  const noteId = searchParams.get('noteId');
  const viewParam = searchParams.get('view');
  const modalParam = searchParams.get('modal');
  if (
    noteId &&
    (viewParam === 'editor' ||
      viewParam === 'split' ||
      viewParam === 'preview' ||
      modalParam === 'version-diff')
  ) {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('noteId');
    const search = nextParams.toString();
    return (
      <Navigate
        to={
          search
            ? `${encodeURIComponent(noteId)}/edit?${search}`
            : `${encodeURIComponent(noteId)}/edit`
        }
        replace
      />
    );
  }

  return <DocumentLibraryView />;
};

export const MarkdownDocsPage: React.FC = () => {
  return (
    <div className="markdown-docs-page-root flex-1 flex flex-col min-h-0 h-full w-full bg-background text-on-surface">
      <Suspense fallback={<SubViewFallback />}>
        <Routes>
          <Route index element={<MarkdownIndexEntry />} />
          <Route path="new" element={<MarkdownEditorView />} />
          <Route path=":id/edit" element={<MarkdownEditorView />} />
          <Route path=":id" element={<MarkdownDetailView />} />
        </Routes>
      </Suspense>
    </div>
  );
};

export default MarkdownDocsPage;
