import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta = {
  title: 'Design Tokens/Typography',
  parameters: {
    docs: {
      description: {
        component:
          'DESIGN.md v2 3절에 명시된 Noto Sans KR(기본 UI) 및 JetBrains Mono(코드·수치) 서체 체계와 6단계 타입 스케일입니다.',
      },
    },
  },
};

export default meta;

const TYPE_SCALES = [
  {
    name: '--text-headline-xl',
    size: 'var(--text-headline-xl)',
    line: 'var(--leading-headline-xl)',
    spec: '32px / 40px',
    weight: '700',
    font: 'Noto Sans KR',
    usage: '대시보드 메인 타이틀, 페이지 앵커 헤드라인',
  },
  {
    name: '--text-headline-md',
    size: 'var(--text-headline-md)',
    line: 'var(--leading-headline-md)',
    spec: '22px / 30px',
    weight: '600',
    font: 'Noto Sans KR',
    usage: '서브 패널 그룹 헤더, 모달 다이얼로그 타이틀',
  },
  {
    name: '--text-title-md',
    size: 'var(--text-title-md)',
    line: 'var(--leading-title-md)',
    spec: '18px / 26px',
    weight: '600',
    font: 'Noto Sans KR',
    usage: '카드 컴포넌트 헤더, 리스트뷰 행 제목, 팝오버 제목',
  },
  {
    name: '--text-body-lg',
    size: 'var(--text-body-lg)',
    line: 'var(--leading-body-lg)',
    spec: '16px / 24px',
    weight: '400',
    font: 'Noto Sans KR',
    usage: '노트 본문 단락, 리드 설명 문구, 안내 가이드',
  },
  {
    name: '--text-label-md',
    size: 'var(--text-label-md)',
    line: 'var(--leading-label-md)',
    spec: '13px / 18px',
    weight: '500',
    font: 'Noto Sans KR',
    usage: '입력 필드 레이블, 탭 메뉴, 칩 태그, 보조 컨트롤',
  },
  {
    name: '--text-label-sm',
    size: 'var(--text-label-sm)',
    line: 'var(--leading-label-sm)',
    spec: '11px / 16px',
    weight: '500',
    font: 'JetBrains Mono',
    usage: '배지 텍스트, 타임스탬프, 파일 메타데이터',
  },
];

export const FontFamilies: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '800px' }}>
      <div
        style={{
          backgroundColor: 'var(--color-surface-panel)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 'var(--radius-panel)',
          padding: '16px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <strong style={{ color: 'var(--color-text-primary)' }}>
            Primary Sans: Noto Sans KR
          </strong>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--color-action-primary)',
            }}
          >
            UI &amp; Body Typography
          </span>
        </div>
        <p
          style={{
            fontSize: '18px',
            fontWeight: 600,
            color: 'var(--color-text-primary)',
            marginBottom: '4px',
          }}
        >
          my-space | 개인 생산성 공간
        </p>
        <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          다람쥐 헌 쳇바퀴에 타고파. 차분한 여백과 높은 가독성을 중심으로 구성된 개인 생산성 워크스페이스입니다.
        </p>
      </div>

      <div
        style={{
          backgroundColor: 'var(--color-surface-panel)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 'var(--radius-panel)',
          padding: '16px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <strong style={{ color: 'var(--color-text-primary)' }}>
            Monospace: JetBrains Mono
          </strong>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--color-status-success)',
            }}
          >
            Code &amp; Telemetry
          </span>
        </div>
        <p
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '13px',
            color: 'var(--color-action-primary)',
            marginBottom: '4px',
          }}
        >
          const runtime = &apos;LOCAL_SANDBOX&apos;; // ZERO_TELEMETRY
        </p>
        <p
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--color-text-secondary)',
          }}
        >
          127.0.0.1:4200 · SHA-256: 7f83b165... · 24ms
        </p>
      </div>
    </div>
  ),
};

export const TypeScaleTable: StoryObj = {
  render: () => (
    <div
      style={{
        backgroundColor: 'var(--color-surface-panel)',
        border: '1px solid var(--color-border-subtle)',
        borderRadius: 'var(--radius-panel)',
        overflow: 'hidden',
        maxWidth: '1000px',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
        <thead>
          <tr
            style={{
              backgroundColor: 'var(--color-surface-subtle)',
              borderBottom: '1px solid var(--color-border-subtle)',
            }}
          >
            <th
              style={{
                padding: '10px 14px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-secondary)',
              }}
            >
              토큰 명칭
            </th>
            <th
              style={{
                padding: '10px 14px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-secondary)',
              }}
            >
              크기 / 줄 높이
            </th>
            <th
              style={{
                padding: '10px 14px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-secondary)',
              }}
            >
              굵기
            </th>
            <th
              style={{
                padding: '10px 14px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-secondary)',
              }}
            >
              주요 용도
            </th>
            <th
              style={{
                padding: '10px 14px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--color-text-secondary)',
              }}
            >
              렌더링 미리보기
            </th>
          </tr>
        </thead>
        <tbody>
          {TYPE_SCALES.map((item) => (
            <tr
              key={item.name}
              style={{
                borderBottom: '1px solid var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
              }}
            >
              <td style={{ padding: '10px 14px' }}>
                <code
                  style={{
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--color-action-primary)',
                    fontSize: '12px',
                  }}
                >
                  {item.name}
                </code>
              </td>
              <td style={{ padding: '10px 14px', color: 'var(--color-text-secondary)' }}>
                {item.spec}
              </td>
              <td style={{ padding: '10px 14px' }}>{item.weight}</td>
              <td style={{ padding: '10px 14px', color: 'var(--color-text-secondary)' }}>
                {item.usage}
              </td>
              <td style={{ padding: '10px 14px' }}>
                <span
                  style={{
                    fontSize: item.size,
                    lineHeight: item.line,
                    fontWeight: Number(item.weight),
                    fontFamily: item.font.includes('JetBrains')
                      ? 'var(--font-mono)'
                      : 'var(--font-sans)',
                  }}
                >
                  텍스트 123 (미리보기)
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ),
};
