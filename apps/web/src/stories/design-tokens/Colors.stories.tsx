import type { Meta, StoryObj } from '@storybook/react';
import React, { useState } from 'react';

const meta: Meta = {
  title: 'Design Tokens/Colors',
  parameters: {
    docs: {
      description: {
        component:
          'DESIGN.md v2 (Clean Light Mode) 확정 의미 색상 토큰 카탈로그입니다. 카드를 클릭하면 CSS 변수명(`var(...)`)이 클립보드에 복사됩니다.',
      },
    },
  },
};

export default meta;

interface ColorToken {
  name: string;
  variable: string;
  hex: string;
  role: string;
}

const TONAL_SURFACES: ColorToken[] = [
  {
    name: 'Canvas (미스트 캔버스 화이트)',
    variable: '--color-surface-canvas',
    hex: '#F7F8FA',
    role: '전체 애플리케이션 루트 바탕 배경',
  },
  {
    name: 'Panel (퓨어 페이퍼 화이트)',
    variable: '--color-surface-panel',
    hex: '#FFFFFF',
    role: '카드, 읽기·작업 패널, 사이드바, 상단바, 모달 본체',
  },
  {
    name: 'Subtle (소프트 슬레이트 틴트)',
    variable: '--color-surface-subtle',
    hex: '#F1F5F9',
    role: '코드 블록, 비활성 입력, 서브 영역 배경',
  },
  {
    name: 'Hover (페일 호버 서피스)',
    variable: '--color-surface-hover',
    hex: '#F8FAFC',
    role: '리스트 행·테이블 행·메뉴 항목 호버 배경',
  },
  {
    name: 'Active (코발트 틴트 라이트)',
    variable: '--color-surface-active',
    hex: '#EEF2FF',
    role: '활성 사이드바 항목, 선택 탭/아이템, 드롭존 호버 배경',
  },
];

const ACCENT_SIGNALS: ColorToken[] = [
  {
    name: 'Primary (신뢰의 코발트 블루)',
    variable: '--color-action-primary',
    hex: '#2457D6',
    role: 'Primary CTA 버튼, 활성 메뉴/탭 강조, 포커스 링, 링크',
  },
  {
    name: 'Primary Hover (딥 코발트 호버)',
    variable: '--color-action-primary-hover',
    hex: '#1D46B3',
    role: 'Primary 버튼 호버 및 눌림(Pressed) 인터랙션',
  },
  {
    name: 'Success (포레스트 에메랄드)',
    variable: '--color-status-success',
    hex: '#18794E',
    role: '서버 저장 완료, 로컬 처리 보장, 구문 검증 통과',
  },
  {
    name: 'Success Background',
    variable: '--color-status-success-bg',
    hex: '#ECFDF3',
    role: '성공 상태 배지 및 인라인 콜아웃 배경',
  },
  {
    name: 'Warning (딥 앰버 오커)',
    variable: '--color-status-warning',
    hex: '#8A5300',
    role: '만료 임박(D-1~D-7), 연결 지연, 오프라인/체험 모드 주의',
  },
  {
    name: 'Warning Background',
    variable: '--color-status-warning-bg',
    hex: '#FEF7E6',
    role: '주의 상태 배지 및 안내 배너 배경',
  },
  {
    name: 'Danger (크림슨 알럿 레드)',
    variable: '--color-status-danger',
    hex: '#B42318',
    role: '영구 삭제, 파괴적 액션, 입력 유효성 오류, 만료 초과',
  },
  {
    name: 'Danger Background',
    variable: '--color-status-danger-bg',
    hex: '#FEF3F2',
    role: '위험 상태 배지 및 오류 알림 배경',
  },
];

const BORDER_AND_TEXT: ColorToken[] = [
  {
    name: 'Subtle Border (실버 헤어라인)',
    variable: '--color-border-subtle',
    hex: '#DDE2EA',
    role: '카드 외곽선, 패널 구분선, 사이드바/상단바 경계선',
  },
  {
    name: 'Control Border (스틸 컨트롤)',
    variable: '--color-border-control',
    hex: '#737D8C',
    role: '입력 필드 기본 테두리, 체크박스/라디오 외곽, 드롭존 점선 보더',
  },
  {
    name: 'Focus Border',
    variable: '--color-border-focus',
    hex: '#2457D6',
    role: '키보드 탐색 및 입력 포커스 링',
  },
  {
    name: 'Primary Text (딥 차콜 잉크)',
    variable: '--color-text-primary',
    hex: '#20242C',
    role: '본문, 제목(H1~H4), 주요 폼 라벨, 카드 타이틀',
  },
  {
    name: 'Secondary Text (슬레이트 그레이)',
    variable: '--color-text-secondary',
    hex: '#596273',
    role: '보조 설명, 메타데이터, 타임스탬프, 플레이스홀더',
  },
  {
    name: 'On Primary (인버스 화이트)',
    variable: '--color-action-on-primary',
    hex: '#FFFFFF',
    role: 'Primary / Danger Solid 버튼 및 다크 툴팁 내부 텍스트',
  },
];

function ColorPaletteGroup({
  title,
  tokens,
}: {
  title: string;
  tokens: ColorToken[];
}) {
  const [copied, setCopied] = useState<string | null>(null);

  const handleCopy = (variable: string) => {
    const text = `var(${variable})`;
    if (typeof navigator !== 'undefined' && 'clipboard' in navigator) {
      navigator.clipboard.writeText(text);
    }
    setCopied(text);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div style={{ marginBottom: '28px' }}>
      <h3
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '13px',
          fontWeight: 600,
          color: 'var(--color-text-secondary)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: '12px',
        }}
      >
        {title}
      </h3>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: '12px',
        }}
      >
        {tokens.map((token) => (
          <div
            key={token.variable}
            onClick={() => handleCopy(token.variable)}
            title="클릭하여 CSS 변수명 복사"
            style={{
              backgroundColor: 'var(--color-surface-panel)',
              border: '1px solid var(--color-border-subtle)',
              borderRadius: 'var(--radius-panel)',
              overflow: 'hidden',
              cursor: 'pointer',
              boxShadow: 'var(--shadow-sm)',
              transition: 'transform 0.15s ease, border-color 0.15s ease',
            }}
          >
            <div
              style={{
                height: '60px',
                width: '100%',
                backgroundColor: `var(${token.variable})`,
                borderBottom: '1px solid var(--color-border-subtle)',
                position: 'relative',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'flex-end',
                padding: '6px',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10px',
                  backgroundColor: 'var(--color-text-primary)',
                  color: 'var(--color-action-on-primary)',
                  padding: '2px 6px',
                  borderRadius: '4px',
                }}
              >
                Copy
              </span>
            </div>
            <div style={{ padding: '10px' }}>
              <div
                style={{
                  fontFamily: 'var(--font-sans)',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--color-text-primary)',
                }}
              >
                {token.name}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: 'var(--color-text-secondary)',
                  marginTop: '2px',
                }}
              >
                {token.hex} · {token.variable}
              </div>
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--color-text-secondary)',
                  marginTop: '4px',
                  lineHeight: 1.35,
                }}
              >
                {token.role}
              </div>
            </div>
          </div>
        ))}
      </div>
      {copied && (
        <div
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            backgroundColor: 'var(--color-surface-active)',
            border: '1px solid var(--color-action-primary)',
            color: 'var(--color-text-primary)',
            padding: '8px 16px',
            borderRadius: 'var(--radius-control)',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
            boxShadow: 'var(--shadow-md)',
            zIndex: 9999,
          }}
        >
          복사됨: <strong>{copied}</strong>
        </div>
      )}
    </div>
  );
}

export const TonalSurfaces: StoryObj = {
  render: () => (
    <ColorPaletteGroup
      title="Surfaces (서피스 5단계)"
      tokens={TONAL_SURFACES}
    />
  ),
};

export const AccentsAndSignals: StoryObj = {
  render: () => (
    <ColorPaletteGroup
      title="Brand & Semantic Status (브랜드 및 상태 색상)"
      tokens={ACCENT_SIGNALS}
    />
  ),
};

export const OutlinesAndText: StoryObj = {
  render: () => (
    <ColorPaletteGroup
      title="Borders & Text Colors (경계선 및 텍스트 색상)"
      tokens={BORDER_AND_TEXT}
    />
  ),
};

export const AllColorTokens: StoryObj = {
  render: () => (
    <div>
      <ColorPaletteGroup
        title="1. Surfaces (서피스 5단계)"
        tokens={TONAL_SURFACES}
      />
      <ColorPaletteGroup
        title="2. Brand & Semantic Status (브랜드 및 상태 색상)"
        tokens={ACCENT_SIGNALS}
      />
      <ColorPaletteGroup
        title="3. Borders & Text Colors (경계선 및 텍스트 색상)"
        tokens={BORDER_AND_TEXT}
      />
    </div>
  ),
};
