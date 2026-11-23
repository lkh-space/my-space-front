import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { useInRouterContext, useSearchParams } from 'react-router-dom';
import { useOptionalCurrentUser } from '../../entities/auth';
import { triggerBlobDownload } from '../../shared/api/download';
import { DEFAULT_DBML_SCHEMA } from './model/defaultSchema';
import { parseDbml } from './model/dbmlParser';
import {
  DEFAULT_NOSQL_SAMPLE,
  formatNosqlDocument,
  generateNosqlSchemaCode,
  NOSQL_STORAGE_KEY,
  NosqlParsedSchema,
  parseNosqlDocumentInput,
} from './model/nosqlSchemaParser';
import { calculateConnectors, calculateErdLayout } from './model/erdLayout';
import { exportErdImage, ExportImageFormat, ExportImageScale } from './model/erdImageExporter';
import { exportDbmlToSql, formatDbmlCode } from './api/dbmlApi';
import { NosqlExportTarget, SchemaToolMode, SqlDialect } from './model/types';
import { DbmlHeader } from './ui/DbmlHeader';
import { DbmlSubHeader } from './ui/DbmlSubHeader';
import { DbmlEditorPanel } from './ui/DbmlEditorPanel';
import { ErdCanvas } from './ui/ErdCanvas';
import { SqlPreviewModal } from './ui/SqlPreviewModal';
import { ExportImageModal } from './ui/ExportImageModal';
import { ImportSchemaModal } from './ui/ImportSchemaModal';
import { MobileFloatingControls } from './ui/MobileFloatingControls';
import './dbml-tools.css';

export const DBML_STORAGE_KEY = 'my-space:dbml-schema';

function loadStoredString(key: string, fallback: string): string {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved !== null) {
        return saved;
      }
    } catch {
      // localStorage 접근 실패 시 기본 스키마 반환
    }
  }
  return fallback;
}

interface DbmlToolsPageContentProps {
  schemaMode: SchemaToolMode;
  onSchemaModeChange: (mode: SchemaToolMode) => void;
}

const DbmlToolsPageContent: React.FC<DbmlToolsPageContentProps> = ({
  schemaMode,
  onSchemaModeChange,
}) => {
  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const registerSessionCleanup = auth?.registerSessionCleanup;

  // GUEST는 localStorage를 사용하지 않고 기본 샘플로 시작한다 (ADR-0007, FE-005)
  const [dbmlCode, setDbmlCode] = useState<string>(() =>
    isGuest
      ? DEFAULT_DBML_SCHEMA
      : loadStoredString(DBML_STORAGE_KEY, DEFAULT_DBML_SCHEMA),
  );
  const [nosqlCode, setNosqlCode] = useState<string>(() =>
    isGuest
      ? DEFAULT_NOSQL_SAMPLE
      : loadStoredString(NOSQL_STORAGE_KEY, DEFAULT_NOSQL_SAMPLE),
  );
  const [lastValidNosqlSchema, setLastValidNosqlSchema] =
    useState<NosqlParsedSchema>(() => {
      const initial = parseNosqlDocumentInput(
        isGuest
          ? DEFAULT_NOSQL_SAMPLE
          : loadStoredString(NOSQL_STORAGE_KEY, DEFAULT_NOSQL_SAMPLE),
      );
      return initial.isValid
        ? initial
        : parseNosqlDocumentInput(DEFAULT_NOSQL_SAMPLE);
    });

  const [dialect, setDialect] = useState<SqlDialect>('postgres');
  const [nosqlExportTarget, setNosqlExportTarget] =
    useState<NosqlExportTarget>('typescript');
  const [layoutType, setLayoutType] = useState<'hierarchical' | 'grid'>('hierarchical');
  const [customPositions, setCustomPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileTab, setMobileTab] = useState<'erd' | 'editor'>('erd');

  // 방문자 모드 진입·세션 정리·샌드박스 초기화 시 편집 초안을 기본 샘플로 즉시 복원한다.
  useEffect(() => {
    if (!isGuest) return;
    const resetGuestDrafts = () => {
      setDbmlCode(DEFAULT_DBML_SCHEMA);
      setNosqlCode(DEFAULT_NOSQL_SAMPLE);
      setLastValidNosqlSchema(parseNosqlDocumentInput(DEFAULT_NOSQL_SAMPLE));
    };

    resetGuestDrafts();
    const unregisterCleanup = registerSessionCleanup?.(resetGuestDrafts);
    window.addEventListener('my-space:guest-sandbox-reset', resetGuestDrafts);
    return () => {
      unregisterCleanup?.();
      window.removeEventListener('my-space:guest-sandbox-reset', resetGuestDrafts);
    };
  }, [isGuest, registerSessionCleanup]);

  // OWNER 전용: 변경된 코드를 localStorage에 자동 보관 (GUEST는 브라우저 영속 저장 차단)
  useEffect(() => {
    if (isGuest) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(DBML_STORAGE_KEY, dbmlCode);
      } catch {
        // quota exceeded 등 예외 무시
      }
    }
  }, [dbmlCode, isGuest]);

  useEffect(() => {
    if (isGuest) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(NOSQL_STORAGE_KEY, nosqlCode);
      } catch {
        // quota exceeded 등 예외 무시
      }
    }
  }, [nosqlCode, isGuest]);

  // 코드 변환 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [generatedSql, setGeneratedSql] = useState('');
  const [isFromFallback, setIsFromFallback] = useState(false);
  const [customModalMeta, setCustomModalMeta] = useState<{
    title: string;
    filename: string;
  } | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Toast 알림 상태 (브라우저 블로킹 alert 대체)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  // 실시간 클라이언트 파싱 (성능 지연 없이 0~10ms 처리)
  const parsedDbmlSchema = useMemo(() => {
    return parseDbml(dbmlCode);
  }, [dbmlCode]);

  const parsedNosqlSchema = useMemo(() => {
    return parseNosqlDocumentInput(nosqlCode);
  }, [nosqlCode]);

  const handleNosqlCodeChange = useCallback((nextVal: string) => {
    setNosqlCode(nextVal);
    const parsed = parseNosqlDocumentInput(nextVal);
    if (parsed.isValid) {
      setLastValidNosqlSchema(parsed);
    }
  }, []);

  const activeEditorSchema =
    schemaMode === 'nosql' ? parsedNosqlSchema : parsedDbmlSchema;

  // 문법 오류가 있어도 캔버스에는 직전 유효 스키마 유지
  const activeCanvasSchema =
    schemaMode === 'nosql'
      ? parsedNosqlSchema.isValid
        ? parsedNosqlSchema
        : lastValidNosqlSchema
      : parsedDbmlSchema;

  // ERD 카드 및 관계선 레이아웃 계산
  const { tables: layoutedTables, connectors } = useMemo(() => {
    return calculateErdLayout(
      activeCanvasSchema.tables,
      activeCanvasSchema.relationships,
      layoutType,
    );
  }, [activeCanvasSchema.tables, activeCanvasSchema.relationships, layoutType]);

  const handleModeSwitch = useCallback(
    (nextMode: SchemaToolMode) => {
      if (nextMode === schemaMode) return;
      setCustomPositions({});
      setSearchQuery('');
      onSchemaModeChange(nextMode);
    },
    [schemaMode, onSchemaModeChange],
  );

  // 핸들러들
  const handleLoadExample = () => {
    setCustomPositions({});
    if (schemaMode === 'nosql') {
      handleNosqlCodeChange(DEFAULT_NOSQL_SAMPLE);
      showToast('success', 'NoSQL 예제 문서를 불러왔습니다.');
      return;
    }
    setDbmlCode(DEFAULT_DBML_SCHEMA);
    showToast('success', '기본 예제 스키마를 불러왔습니다.');
  };

  const handleImportSchema = useCallback(
    (importedDbml: string, filename?: string) => {
      setDbmlCode(importedDbml);
      setCustomPositions({});
      onSchemaModeChange('rdb');
      const sourceLabel = filename ? `'${filename}'` : '스키마';
      showToast('success', `${sourceLabel}를 성공적으로 가져왔습니다.`);
    },
    [onSchemaModeChange, showToast],
  );

  const handleTableMove = useCallback((tableName: string, x: number, y: number) => {
    setCustomPositions((prev) => ({
      ...prev,
      [tableName]: { x, y },
    }));
  }, []);

  const handleLayoutChange = useCallback((type: 'hierarchical' | 'grid') => {
    setCustomPositions({});
    setLayoutType(type);
  }, []);

  const activeEditorCode = schemaMode === 'nosql' ? nosqlCode : dbmlCode;

  const handleCopySchema = async () => {
    try {
      await navigator.clipboard.writeText(activeEditorCode);
      showToast(
        'success',
        schemaMode === 'nosql'
          ? 'NoSQL 문서가 클립보드에 복사되었습니다.'
          : 'DBML 스키마가 클립보드에 복사되었습니다.',
      );
    } catch {
      showToast('error', '클립보드 복사에 실패했습니다.');
    }
  };

  // Ctrl+S / Cmd+S 단축키 핸들러
  const handleSaveDbml = useCallback(() => {
    if (isGuest) {
      showToast(
        'success',
        schemaMode === 'nosql'
          ? 'nosql-sample.json 임시 상태가 메모리에 반영되었습니다. (저장소 미기록)'
          : 'schema.dbml 임시 상태가 메모리에 반영되었습니다. (저장소 미기록)',
      );
      return;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        if (schemaMode === 'nosql') {
          window.localStorage.setItem(NOSQL_STORAGE_KEY, nosqlCode);
          showToast('success', 'nosql-sample.json이 저장되었습니다.');
        } else {
          window.localStorage.setItem(DBML_STORAGE_KEY, dbmlCode);
          showToast('success', 'schema.dbml이 저장되었습니다.');
        }
      } catch {
        showToast('error', '스키마 저장에 실패했습니다.');
      }
      return;
    }
    showToast(
      'success',
      schemaMode === 'nosql'
        ? 'nosql-sample.json이 저장되었습니다.'
        : 'schema.dbml이 저장되었습니다.',
    );
  }, [dbmlCode, isGuest, nosqlCode, schemaMode, showToast]);

  // 물리적인 파일 다운로드
  const handleDownloadDbmlFile = useCallback(() => {
    if (schemaMode === 'nosql') {
      const blob = new Blob([nosqlCode], {
        type: 'application/json;charset=utf-8',
      });
      triggerBlobDownload(blob, 'nosql-sample.json');
      showToast('success', 'nosql-sample.json 파일 다운로드가 시작되었습니다.');
      return;
    }
    const blob = new Blob([dbmlCode], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, 'schema.dbml');
    showToast('success', 'schema.dbml 파일 다운로드가 시작되었습니다.');
  }, [dbmlCode, nosqlCode, schemaMode, showToast]);

  // Ctrl+S / Cmd+S 단축키로 작업 내용 로컬 저장
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveDbml();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleSaveDbml]);

  const handleFormatCode = async () => {
    if (schemaMode === 'nosql') {
      const formatted = formatNosqlDocument(nosqlCode);
      if (formatted.error) {
        showToast('error', formatted.error);
        return;
      }
      handleNosqlCodeChange(formatted.formatted);
      return;
    }
    const formatted = await formatDbmlCode(dbmlCode);
    setDbmlCode(formatted);
  };

  const handleExecuteConvert = async () => {
    if (schemaMode === 'nosql') {
      const generated = generateNosqlSchemaCode(
        activeCanvasSchema,
        nosqlExportTarget,
      );
      setGeneratedSql(generated.code);
      setIsFromFallback(true);
      setCustomModalMeta({
        title: generated.title,
        filename: generated.filename,
      });
      setIsModalOpen(true);
      return;
    }

    setIsConverting(true);
    try {
      const res = await exportDbmlToSql(dbmlCode, dialect);
      setGeneratedSql(res.sql);
      setIsFromFallback(Boolean(res.fromFallback));
      setCustomModalMeta(null);
      setIsModalOpen(true);
    } catch {
      showToast('error', 'SQL 변환 중 오류가 발생했습니다.');
    } finally {
      setIsConverting(false);
    }
  };

  const handleOpenExportModal = useCallback(() => {
    if (layoutedTables.length === 0) {
      showToast('error', '내보낼 테이블이 스키마에 존재하지 않습니다.');
      return;
    }
    setIsExportModalOpen(true);
  }, [layoutedTables.length, showToast]);

  const handleExportImageConfirm = useCallback(
    async (format: ExportImageFormat, scale: ExportImageScale) => {
      if (layoutedTables.length === 0) {
        showToast('error', '내보낼 테이블이 스키마에 존재하지 않습니다.');
        return;
      }

      // 사용자 수동 위치 및 최신 커넥터 반영
      const effectiveTables = layoutedTables.map((t) => {
        const pos = customPositions[t.name];
        return pos ? { ...t, x: pos.x, y: pos.y } : t;
      });

      const effectiveConnectors =
        Object.keys(customPositions).length > 0
          ? calculateConnectors(effectiveTables, connectors)
          : connectors;

      try {
        const result = await exportErdImage({
          tables: effectiveTables,
          connectors: effectiveConnectors,
          format,
          scale,
        });
        showToast('success', `${result.filename} 파일 다운로드가 시작되었습니다.`);
      } catch {
        showToast('error', '이미지 내보내기 중 오류가 발생했습니다.');
      }
    },
    [layoutedTables, connectors, customPositions, showToast]
  );

  return (
    <div className="dbml-tools-page">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`dbml-toast-banner ${toast.type}`}
          aria-live="polite"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
            {toast.type === 'success' ? 'check_circle' : 'error'}
          </span>
          <span>{toast.message}</span>
        </div>
      )}
      {/* 1. Sub-Toolbar with Breadcrumbs & Actions */}
      <DbmlHeader
        dialect={dialect}
        onDialectChange={setDialect}
        schemaMode={schemaMode}
        nosqlExportTarget={nosqlExportTarget}
        onNosqlExportTargetChange={setNosqlExportTarget}
        onLoadExample={handleLoadExample}
        onImportSchema={() => setIsImportModalOpen(true)}
        onCopySchema={handleCopySchema}
        onSaveDbml={handleSaveDbml}
        onExportDbml={handleDownloadDbmlFile}
        onExportImage={handleOpenExportModal}
        onExportSvg={handleOpenExportModal}
        onFormatCode={handleFormatCode}
        onExecuteConvert={handleExecuteConvert}
        isConverting={isConverting}
      />

      {/* 2. Sub-Header with Title, Mode Switcher & Synced Pill */}
      <DbmlSubHeader
        schemaMode={schemaMode}
        onSchemaModeChange={handleModeSwitch}
      />

      {/* 3. Mobile Viewport Switcher */}
      <MobileFloatingControls
        activeTab={mobileTab}
        onTabChange={setMobileTab}
        tableCount={activeCanvasSchema.tables.length}
        isValid={activeEditorSchema.isValid}
        onExecuteConvert={handleExecuteConvert}
      />

      {/* 4. Split View Area (40% Code Editor : 60% ERD Canvas) */}
      <div className="dbml-split-view">
        {/* Left Column: Code Editor */}
        <DbmlEditorPanel
          value={activeEditorCode}
          onChange={schemaMode === 'nosql' ? handleNosqlCodeChange : setDbmlCode}
          parsedSchema={activeEditorSchema}
          isNosqlMode={schemaMode === 'nosql'}
          onSave={handleSaveDbml}
        />

        {/* Right Column: ERD Diagram Canvas */}
        <ErdCanvas
          key={schemaMode}
          tables={layoutedTables}
          connectors={connectors}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          layoutType={layoutType}
          onLayoutChange={handleLayoutChange}
          onTableMove={handleTableMove}
        />
      </div>

      {/* 5. SQL / Schema Code Preview Modal */}
      <SqlPreviewModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        sqlContent={generatedSql}
        dialect={dialect}
        fromFallback={isFromFallback}
        customTitle={customModalMeta?.title}
        customFilename={customModalMeta?.filename}
        copyButtonLabel={customModalMeta ? 'Copy Code' : undefined}
        downloadButtonLabel={
          customModalMeta ? `Download ${customModalMeta.filename}` : undefined
        }
      />

      {/* 6. Export Diagram Image Modal (SVG, PNG, JPG with Scale & Transparent Nu-ggi) */}
      <ExportImageModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        onExport={handleExportImageConfirm}
        tableCount={layoutedTables.length}
        connectorCount={connectors.length}
      />

      {/* 7. Import Schema Modal (DBML / SQL) */}
      <ImportSchemaModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleImportSchema}
      />
    </div>
  );
};

const DbmlToolsPageWithRouter: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: SchemaToolMode =
    searchParams.get('type') === 'nosql' ? 'nosql' : 'rdb';

  const handleModeChange = useCallback(
    (nextMode: SchemaToolMode) => {
      const next = new URLSearchParams(searchParams);
      next.set('type', nextMode);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  return (
    <DbmlToolsPageContent
      schemaMode={mode}
      onSchemaModeChange={handleModeChange}
    />
  );
};

export const DbmlToolsPage: React.FC = () => {
  const inRouter = useInRouterContext();
  const [fallbackMode, setFallbackMode] = useState<SchemaToolMode>('rdb');

  if (inRouter) {
    return <DbmlToolsPageWithRouter />;
  }

  return (
    <DbmlToolsPageContent
      schemaMode={fallbackMode}
      onSchemaModeChange={setFallbackMode}
    />
  );
};

export default DbmlToolsPage;
