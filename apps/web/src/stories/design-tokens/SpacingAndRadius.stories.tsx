import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta = {
  title: 'Design Tokens/Spacing & Radius',
  parameters: {
    docs: {
      description: {
        component:
          'DESIGN.md v2 3.3~3.4절에 명시된 4px 서브그리드 8단계 간격 척도(`--space-1`~`--space-8`)와 4단계 모서리 반경 토큰입니다.',
      },
    },
  },
};

export default meta;

export const SpacingScale: StoryObj = {
  render: () => (
    <div
      style={{
        backgroundColor: 'var(--color-surface-panel)',
        border: '1px solid var(--color-border-subtle)',
        borderRadius: 'var(--radius-panel)',
        padding: '20px',
        maxWidth: '760px',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <h3
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '13px',
          fontWeight: 600,
          color: 'var(--color-text-secondary)',
          textTransform: 'uppercase',
          marginBottom: '16px',
        }}
      >
        4px Subgrid (Spacing Scale)
      </h3>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: '16px',
          padding: '16px',
          backgroundColor: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 'var(--radius-control)',
          flexWrap: 'wrap',
        }}
      >
        {[
          { name: '--space-1', val: '4px' },
          { name: '--space-2', val: '8px' },
          { name: '--space-3', val: '12px' },
          { name: '--space-4', val: '16px' },
          { name: '--space-5', val: '24px' },
          { name: '--space-6', val: '32px' },
          { name: '--space-7', val: '48px' },
          { name: '--space-8', val: '64px' },
        ].map((s) => (
          <div
            key={s.name}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <div
              style={{
                width: s.val,
                height: s.val,
                backgroundColor: 'var(--color-action-primary)',
                borderRadius: '4px',
              }}
              title={`${s.name}: ${s.val}`}
            />
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-primary)',
              }}
            >
              {s.val}
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10px',
                color: 'var(--color-text-secondary)',
              }}
            >
              {s.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  ),
};

export const BorderRadiusScale: StoryObj = {
  render: () => (
    <div
      style={{
        backgroundColor: 'var(--color-surface-panel)',
        border: '1px solid var(--color-border-subtle)',
        borderRadius: 'var(--radius-panel)',
        padding: '20px',
        maxWidth: '760px',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <h3
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '13px',
          fontWeight: 600,
          color: 'var(--color-text-secondary)',
          textTransform: 'uppercase',
          marginBottom: '16px',
        }}
      >
        Border Radius Scale
      </h3>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          padding: '16px',
          backgroundColor: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 'var(--radius-control)',
          flexWrap: 'wrap',
        }}
      >
        {[
          { name: '--radius-none', val: 'var(--radius-none)', label: '0px' },
          { name: '--radius-control', val: 'var(--radius-control)', label: '8px' },
          { name: '--radius-panel', val: 'var(--radius-panel)', label: '12px' },
          { name: '--radius-full', val: 'var(--radius-full)', label: '9999px' },
        ].map((r) => (
          <div
            key={r.name}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: r.val,
                backgroundColor: 'var(--color-surface-active)',
                border: '1px solid var(--color-action-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-action-primary)',
              }}
              title={`${r.name}: ${r.label}`}
            >
              {r.label}
            </div>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10px',
                color: 'var(--color-text-secondary)',
              }}
            >
              {r.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  ),
};
