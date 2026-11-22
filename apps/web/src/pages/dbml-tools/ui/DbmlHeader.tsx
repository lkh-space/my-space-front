import React from 'react';
import {
  NosqlExportTarget,
  SchemaToolMode,
  SqlDialect,
} from '../model/types';

interface DbmlHeaderProps {
  dialect: SqlDialect;
  onDialectChange: (dialect: SqlDialect) => void;
  schemaMode?: SchemaToolMode;
  nosqlExportTarget?: NosqlExportTarget;
  onNosqlExportTargetChange?: (target: NosqlExportTarget) => void;
  onLoadExample: () => void;
  onImportSchema?: () => void;
  onCopySchema: () => void;
  onSaveDbml?: () => void;
  onExportDbml?: () => void;
  onExportImage?: () => void;
  onExportSvg?: () => void;
  onFormatCode: () => void;
  onExecuteConvert: () => void;
  isConverting?: boolean;
}

export const DbmlHeader: React.FC<DbmlHeaderProps> = ({
  dialect,
  onDialectChange,
  schemaMode = 'rdb',
  nosqlExportTarget = 'typescript',
  onNosqlExportTargetChange,
  onLoadExample,
  onImportSchema,
  onCopySchema,
  onSaveDbml,
  onExportDbml,
  onExportImage,
  onExportSvg,
  onFormatCode,
  onExecuteConvert,
  isConverting,
}) => {
  return (
    <div className="dbml-toolbar">
      {/* Left: Breadcrumbs & Dialect / Target Selector */}
      <div className="dbml-toolbar-left">
        <div className="dbml-breadcrumb">
          <span>Workspace</span>
          <span className="dbml-divider" style={{ width: '1px', height: '12px' }} />
          <span className="dbml-breadcrumb-active">
            {schemaMode === 'nosql' ? 'NoSQL Schema Utility' : 'DBML Utility'}
          </span>
        </div>
        <span className="dbml-divider" />
        <div>
          {schemaMode === 'nosql' && onNosqlExportTargetChange ? (
            <select
              value={nosqlExportTarget}
              onChange={(e) =>
                onNosqlExportTargetChange(e.target.value as NosqlExportTarget)
              }
              className="dbml-dialect-select"
              aria-label="NoSQL 스키마 변환 대상 선택"
            >
              <option value="typescript">TypeScript Interfaces</option>
              <option value="json-schema">JSON Schema (Draft-07)</option>
              <option value="dbml">DBML 변환</option>
            </select>
          ) : (
            <select
              value={dialect}
              onChange={(e) => onDialectChange(e.target.value as SqlDialect)}
              className="dbml-dialect-select"
              aria-label="Target SQL Dialect"
            >
              <option value="postgres">postgres::v16</option>
              <option value="mysql">mysql::v8.0</option>
              <option value="sqlite">sqlite::v3.42</option>
              <option value="mssql">mssql::v2022</option>
            </select>
          )}
        </div>
      </div>

      {/* Right: Actions */}
      <div className="dbml-toolbar-right">
        <button
          onClick={onLoadExample}
          className="dbml-btn"
          title={
            schemaMode === 'nosql'
              ? 'NoSQL JSON 예제 스키마 불러오기'
              : '기본 샘플 스키마 불러오기'
          }
        >
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>auto_stories</span>
          <span>Load Example</span>
        </button>

        {onImportSchema && (
          <button
            onClick={onImportSchema}
            className="dbml-btn"
            title="DBML 또는 SQL DDL 파일 가져오기"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>file_upload</span>
            <span>Import</span>
          </button>
        )}

        {onSaveDbml && (
          <button
            onClick={onSaveDbml}
            className="dbml-btn"
            title="현재 스키마 작업 공간에 저장 (Ctrl+S)"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>save</span>
            <span>Save (Ctrl+S)</span>
          </button>
        )}

        <button
          onClick={onCopySchema}
          className="dbml-btn"
          title="스키마 코드 복사"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>content_copy</span>
          <span>Copy Schema</span>
        </button>

        {onExportDbml && (
          <button
            onClick={onExportDbml}
            className="dbml-btn"
            title={
              schemaMode === 'nosql'
                ? 'schema.json 파일 다운로드'
                : 'schema.dbml 파일 다운로드'
            }
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>file_download</span>
            <span>{schemaMode === 'nosql' ? 'Export JSON' : 'Export DBML'}</span>
          </button>
        )}

        {(onExportImage || onExportSvg) && (
          <button
            onClick={onExportImage || onExportSvg}
            className="dbml-btn"
            title="ERD 다이어그램 이미지 내보내기 (SVG, PNG, JPG)"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>image</span>
            <span>Export Image</span>
          </button>
        )}

        <button
          onClick={onFormatCode}
          className="dbml-btn dbml-btn-secondary"
          title="코드 포맷팅"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>reorder</span>
          <span>Format</span>
        </button>

        <span className="dbml-divider" />

        <button
          onClick={onExecuteConvert}
          disabled={isConverting}
          className="dbml-btn dbml-btn-primary"
          title={
            schemaMode === 'nosql'
              ? '선택한 포맷(TypeScript/JSON Schema/DBML)으로 변환'
              : '선택한 Dialect의 SQL DDL로 변환'
          }
        >
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>
            {isConverting ? 'sync' : 'play_arrow'}
          </span>
          <span>{isConverting ? 'Converting...' : 'Execute Task'}</span>
        </button>
      </div>
    </div>
  );
};
