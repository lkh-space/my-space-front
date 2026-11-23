import React, { useRef, useState } from 'react';
import './file-tools-ui.css';

export type FileRowStatus = 'idle' | 'active' | 'error';

export interface SortableFileItem {
  id: string;
  name: string;
  meta?: string;
  status?: FileRowStatus;
  errorMessage?: string;
}

export interface SortableFileListProps {
  items: SortableFileItem[];
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (id: string) => void;
  ariaLabel?: string;
  emptyText?: string;
  className?: string;
  removeAriaLabel?: (item: SortableFileItem) => string;
  renderItemFooter?: (item: SortableFileItem, index: number) => React.ReactNode;
}

/**
 * DESIGN.md(DSN-006-09) 선택된 파일 순서 재정렬 목록
 * - 6점 드래그 핸들 + 키보드/포인터 대안(↑ / ↓ 버튼, Alt + ↑ / ↓)
 * - 3가지 시각 상태(idle / active / error) 및 6개 이상 시 320px 내부 스크롤
 */
export const SortableFileList: React.FC<SortableFileListProps> = ({
  items,
  onReorder,
  onRemove,
  ariaLabel = '선택된 파일 목록',
  emptyText = '선택된 파일이 없습니다.',
  className = '',
  removeAriaLabel,
  renderItemFooter,
}) => {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const handleRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const moveItem = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= items.length) {
      return;
    }
    const targetItem = items[index];
    onReorder(index, targetIndex);
    setAnnouncement(
      `${targetItem.name} 파일을 ${targetIndex + 1}번째 위치로 이동했습니다.`,
    );
    queueMicrotask(() => {
      handleRefs.current.get(targetItem.id)?.focus();
    });
  };

  const handleRowShortcut = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.altKey && event.key === 'ArrowUp') {
      event.preventDefault();
      moveItem(index, -1);
    } else if (event.altKey && event.key === 'ArrowDown') {
      event.preventDefault();
      moveItem(index, 1);
    }
  };

  if (items.length === 0) {
    return <p className="ui-file-list-empty">{emptyText}</p>;
  }

  return (
    <div className={`ui-sortable-list-wrapper ${className}`}>
      <p className="ui-sortable-hint">
        핸들을 끌거나 ↑ / ↓ 버튼(또는 Alt + ↑ / ↓)으로 순서를 바꿀 수 있습니다.
      </p>

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <ul
        aria-label={ariaLabel}
        className={`ui-sortable-list ${
          items.length >= 6 ? 'is-scrollable' : ''
        }`}
      >
        {items.map((item, index) => {
          const isError = item.status === 'error';
          const isActive =
            !isError &&
            (item.status === 'active' ||
              draggedIndex === index ||
              dragOverIndex === index);
          const statusClass = isError
            ? 'is-error'
            : isActive
            ? 'is-active'
            : 'is-idle';

          return (
            <li
              key={item.id}
              draggable
              onDragStart={(event) => {
                setDraggedIndex(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(index));
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (dragOverIndex !== index) {
                  setDragOverIndex(index);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                const from = draggedIndex;
                setDraggedIndex(null);
                setDragOverIndex(null);
                if (from !== null && from !== index) {
                  onReorder(from, index);
                }
              }}
              onDragEnd={() => {
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              className={`ui-file-row ${statusClass}`}
            >
              <button
                ref={(node) => {
                  if (node) {
                    handleRefs.current.set(item.id, node);
                  } else {
                    handleRefs.current.delete(item.id);
                  }
                }}
                type="button"
                className="ui-file-drag-handle"
                aria-label={`${item.name} 순서 핸들 (Alt + 위/아래 방향키로 이동)`}
                title="끌어서 이동하거나 Alt + ↑ / ↓ 키를 사용하세요"
                onKeyDown={(event) => handleRowShortcut(event, index)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  drag_indicator
                </span>
              </button>

              <span className="ui-file-order" aria-hidden="true">
                {index + 1}
              </span>

              <div className="ui-file-info">
                <div className="ui-file-name">{item.name}</div>
                {item.errorMessage ? (
                  <div className="ui-file-error-msg" role="alert">
                    {item.errorMessage}
                  </div>
                ) : (
                  item.meta && <div className="ui-file-meta">{item.meta}</div>
                )}
              </div>

              <div className="ui-file-row-actions">
                <button
                  type="button"
                  className="ui-file-move-btn"
                  disabled={index === 0}
                  onClick={() => moveItem(index, -1)}
                  onKeyDown={(event) => handleRowShortcut(event, index)}
                  aria-label={`${item.name} 위로 이동`}
                  title="위로 이동"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_upward
                  </span>
                </button>
                <button
                  type="button"
                  className="ui-file-move-btn"
                  disabled={index === items.length - 1}
                  onClick={() => moveItem(index, 1)}
                  onKeyDown={(event) => handleRowShortcut(event, index)}
                  aria-label={`${item.name} 아래로 이동`}
                  title="아래로 이동"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_downward
                  </span>
                </button>
                <button
                  type="button"
                  className="ui-file-remove-btn"
                  onClick={() => onRemove(item.id)}
                  onKeyDown={(event) => handleRowShortcut(event, index)}
                  aria-label={removeAriaLabel ? removeAriaLabel(item) : `${item.name} 제거`}
                  title="제거"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    delete
                  </span>
                </button>
              </div>

              {renderItemFooter && (() => {
                const footerNode = renderItemFooter(item, index);
                return footerNode ? (
                  <div className="ui-file-row-footer">{footerNode}</div>
                ) : null;
              })()}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default SortableFileList;
