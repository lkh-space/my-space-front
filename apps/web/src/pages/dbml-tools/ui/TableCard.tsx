import React from 'react';
import { ColumnField, TableEntity } from '../model/types';

interface TableCardProps {
  table: TableEntity & { x?: number; y?: number };
  isHighlighted?: boolean;
  isDimmed?: boolean;
  isDragging?: boolean;
  onMouseDown?: (e: React.MouseEvent, tableName: string) => void;
}

export const TableCard: React.FC<TableCardProps> = React.memo(({
  table,
  isHighlighted,
  isDimmed,
  isDragging,
  onMouseDown,
}) => {
  const getHeaderDotColor = (name: string) => {
    if (name.includes('user') || name.includes('auth')) return 'blue';
    if (name.includes('project') || name.includes('workspace')) return 'green';
    return 'amber';
  };

  const getFieldIcon = (field: ColumnField) => {
    if (field.pk) return { icon: 'key', color: 'var(--color-status-warning)' };
    if (field.ref) return { icon: 'link', color: 'var(--color-status-success)' };
    if (field.unique) return { icon: 'fingerprint', color: 'var(--color-action-primary)' };
    if (field.name.includes('date') || field.name.includes('at')) {
      return { icon: 'schedule', color: 'var(--color-text-secondary)' };
    }
    if (field.type === 'bool' || field.type === 'boolean') {
      return { icon: 'check_box', color: 'var(--color-text-secondary)' };
    }
    return { icon: 'notes', color: 'var(--color-text-secondary)' };
  };

  return (
    <div
      role="region"
      aria-label={`Table ${table.name}`}
      style={{
        position: 'absolute',
        left: table.x || 0,
        top: table.y || 0,
      }}
      className={`erd-card ${isHighlighted ? 'highlighted' : ''} ${isDimmed ? 'dimmed' : ''} ${
        isDragging ? 'dragging' : ''
      }`}
      onMouseDown={(e) => onMouseDown?.(e, table.name)}
      data-testid={`erd-card-${table.name}`}
    >
      {/* Card Header */}
      <div className="erd-card-header">
        <div className="erd-card-title-group">
          <span className={`erd-card-dot ${getHeaderDotColor(table.name)}`} />
          <span className="erd-card-title">{table.name}</span>
          {table.entityKind === 'subdocument' && (
            <span className="erd-card-subdoc-tag">subdoc</span>
          )}
        </div>
        <span className="erd-card-badge">{table.fields.length} fields</span>
      </div>

      {/* Column Fields List */}
      <div className="erd-fields-list">
        {table.fields.map((field, idx) => {
          const { icon, color } = getFieldIcon(field);
          return (
            <div
              key={`${field.name}-${idx}`}
              className={`erd-field-row ${field.ref ? 'is-fk' : ''}`}
            >
              {/* Field Name & Icon */}
              <div className="erd-field-name-group">
                <span
                  className="material-symbols-outlined"
                  style={{ color, fontSize: '13px' }}
                  title={icon}
                >
                  {icon}
                </span>
                <span
                  className={`erd-field-name ${
                    field.ref ? 'is-fk' : field.pk ? 'is-pk' : ''
                  }`}
                >
                  {field.name}
                </span>
              </div>

              {/* Field Type & Badges */}
              <div className="erd-field-type-group">
                <span className="erd-field-type">{field.type}</span>
                {field.pk && <span className="badge-pk">PK</span>}
                {field.ref && (
                  <span className="badge-fk">
                    {field.ref.relationKind === 'embedded'
                      ? `EMB > ${field.ref.targetTable}`
                      : field.ref.relationKind === 'reference'
                        ? `REF > ${field.ref.targetTable}.${field.ref.targetColumn}`
                        : `FK > ${field.ref.targetTable}.${field.ref.targetColumn}`}
                  </span>
                )}
                {field.unique && !field.pk && <span className="badge-uniq">UNIQ</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
