import React from 'react';
import './feedback.css';

export type SkeletonVariant = 'text' | 'rect' | 'circle';

export interface SkeletonProps {
  variant?: SkeletonVariant;
  width?: string | number;
  height?: string | number;
  lines?: number;
  className?: string;
}

function toCssSize(value?: string | number): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
}

/**
 * FE-009 초기 로딩(CLS 방지) 스켈레톤 UI
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'text',
  width,
  height,
  lines = 1,
  className = '',
}) => {
  if (variant === 'text' && lines > 1) {
    return (
      <div className={`ui-skeleton-stack ${className}`} aria-hidden="true">
        {Array.from({ length: lines }).map((_, index) => {
          const isLast = index === lines - 1;
          return (
            <span
              key={index}
              className="ui-skeleton ui-skeleton--text"
              style={{
                width: isLast ? '68%' : toCssSize(width) ?? '100%',
                height: toCssSize(height),
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`ui-skeleton ui-skeleton--${variant} ${className}`}
      style={{
        width: toCssSize(width),
        height: toCssSize(height),
      }}
    />
  );
};

export default Skeleton;
