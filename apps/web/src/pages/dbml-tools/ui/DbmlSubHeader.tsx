import React from 'react';
import { SegmentedControl } from '../../../shared/ui';
import { SchemaToolMode } from '../model/types';

interface DbmlSubHeaderProps {
  schemaMode?: SchemaToolMode;
  onSchemaModeChange?: (mode: SchemaToolMode) => void;
}

export const DbmlSubHeader: React.FC<DbmlSubHeaderProps> = ({
  schemaMode = 'rdb',
  onSchemaModeChange,
}) => {
  return (
    <div className="dbml-subheader">
      <div className="dbml-subheader-left">
        <h1 className="dbml-subheader-title">
          DBML Editor & ERD Visualizer
        </h1>
        <div className="dbml-status-pill">
          <span className="dbml-pulse-dot" />
          <span>Live Synced</span>
        </div>
        {onSchemaModeChange && (
          <SegmentedControl
            ariaLabel="스키마 도구 모드 선택"
            size="sm"
            value={schemaMode}
            onChange={(val) => onSchemaModeChange(val as SchemaToolMode)}
            options={[
              { value: 'rdb', label: 'RDB (DBML)' },
              { value: 'nosql', label: 'NoSQL (JSON·YAML)' },
            ]}
          />
        )}
      </div>

      <div className="dbml-subheader-right">
        {schemaMode === 'nosql' && (
          <>
            <div className="schema-relation-legend" aria-label="NoSQL 관계선 범례">
              <span className="schema-legend-badge is-embedded">
                점선: 내포(Embedded)
              </span>
              <span className="schema-legend-badge is-reference">
                실선: 참조(Reference)
              </span>
            </div>
            <span className="dbml-divider" />
          </>
        )}
        <span>
          Engine:{' '}
          <span className="dbml-engine-name">
            {schemaMode === 'nosql' ? 'nosql-infer@1.0' : 'dbml-core@3.2'}
          </span>
        </span>
        <span className="dbml-divider" />
        <a
          href="https://dbml.dbdocs.io/docs"
          target="_blank"
          rel="noopener noreferrer"
          className="dbml-docs-link"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>menu_book</span>
          <span>Docs</span>
        </a>
      </div>
    </div>
  );
};
