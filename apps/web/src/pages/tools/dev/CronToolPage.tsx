import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  buildCronFromPreset,
  getNextCronRuns,
  parseCronExpression,
  type CronPresetType,
} from '../../../features/dev-tools';
import {
  Button,
  InlineCallout,
  StateView,
  StatusBadge,
  TextInput,
  useToast,
} from '../../../shared/ui';
import './dev-tools.css';

const FIVE_FIELD_LABELS = ['분', '시', '일', '월', '요일'] as const;
const SIX_FIELD_LABELS = ['초', '분', '시', '일', '월', '요일'] as const;

export const CronToolPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const initialExpr = searchParams.get('expr')?.trim() || '*/15 * * * *';
  const [expression, setExpression] = useState(initialExpr);
  const [activePreset, setActivePreset] = useState<CronPresetType>('interval-minutes');
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [hourlyMinute, setHourlyMinute] = useState(30);
  const [monthlyDay, setMonthlyDay] = useState(1);
  const [monthlyHour, setMonthlyHour] = useState(0);
  const [monthlyMinute, setMonthlyMinute] = useState(0);
  const [customFields, setCustomFields] = useState({
    minute: '0',
    hour: '9',
    dayOfMonth: '*',
    month: '*',
    dayOfWeek: '1-5',
  });
  const [timeZone, setTimeZone] = useState<'Asia/Seoul' | 'UTC'>('Asia/Seoul');
  const [runCount, setRunCount] = useState<5 | 10>(5);

  const parsed = useMemo(() => parseCronExpression(expression), [expression]);

  const scheduledRuns = useMemo(
    () => (parsed.valid ? getNextCronRuns(parsed, runCount, timeZone) : []),
    [parsed, runCount, timeZone],
  );

  const rawTokens = useMemo(
    () => expression.trim().split(/\s+/).filter(Boolean),
    [expression],
  );

  const tokenLabels =
    rawTokens.length === 6 ? SIX_FIELD_LABELS : FIVE_FIELD_LABELS;

  const applyPreset = (
    preset: CronPresetType,
    overrides?: {
      interval?: number;
      hMinute?: number;
      mDay?: number;
      mHour?: number;
      mMinute?: number;
      custom?: typeof customFields;
    },
  ) => {
    setActivePreset(preset);
    const nextExpr = buildCronFromPreset({
      preset,
      intervalMinutes: overrides?.interval ?? intervalMinutes,
      hourlyMinute: overrides?.hMinute ?? hourlyMinute,
      monthlyDay: overrides?.mDay ?? monthlyDay,
      monthlyHour: overrides?.mHour ?? monthlyHour,
      monthlyMinute: overrides?.mMinute ?? monthlyMinute,
      customFields: overrides?.custom ?? customFields,
    });
    setExpression(nextExpr);
  };

  const handleCopyExpression = async () => {
    try {
      await navigator.clipboard?.writeText(expression);
      showToast({
        message: 'Cron 식이 클립보드에 복사되었습니다.',
        variant: 'success',
      });
    } catch {
      showToast({
        message: '클립보드 복사에 실패했습니다.',
        variant: 'danger',
      });
    }
  };

  const handleCopySchedule = async () => {
    if (scheduledRuns.length === 0) return;
    const text = scheduledRuns
      .map((run, idx) => `${idx + 1}. ${run.formatted}`)
      .join('\n');
    try {
      await navigator.clipboard?.writeText(text);
      showToast({
        message: '실행 예정 시각 목록이 클립보드에 복사되었습니다.',
        variant: 'success',
      });
    } catch {
      showToast({
        message: '클립보드 복사에 실패했습니다.',
        variant: 'danger',
      });
    }
  };

  return (
    <div className="dev-tool-page">
      <header className="dev-tool-header">
        <div className="dev-tool-heading">
          <div className="dev-tool-title-row">
            <h1 className="dev-tool-title">Cron 해석·생성</h1>
            <StatusBadge variant="info" icon="offline_pin">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="dev-tool-subtitle">
            5필드 및 6필드 Cron 표현식을 한국어로 해석하고 다음 실행 예정 시각을
            즉시 계산합니다.
          </p>
        </div>
      </header>

      {/* 1. 상단 입력 바 & 자연어 설명 */}
      <section className="dev-panel" aria-label="Cron 표현식 입력 및 해석">
        <div className="dev-form-row">
          <div className="dev-form-grow">
            <TextInput
              label="Cron 표현식"
              monospace
              value={expression}
              onChange={(event) => setExpression(event.target.value)}
              placeholder="예: */15 * * * *"
              errorMessage={parsed.valid ? undefined : parsed.errorMessage}
              helperText={
                parsed.valid
                  ? `${parsed.fieldCount}필드 표준 형식으로 파싱되었습니다.`
                  : undefined
              }
            />
          </div>

          <StatusBadge
            variant={parsed.valid ? 'success' : 'danger'}
            icon={parsed.valid ? 'check_circle' : 'error'}
          >
            {parsed.valid ? '유효한 식' : '잘못된 식'}
          </StatusBadge>

          <Button
            variant="primary"
            onClick={() => void handleCopyExpression()}
            leftIcon={<span className="material-symbols-outlined">content_copy</span>}
          >
            표현식 복사
          </Button>
        </div>

        <div className="cron-field-chips">
          {tokenLabels.map((label, idx) => {
            const isError =
              !parsed.valid && parsed.errorFieldIndex === idx;
            return (
              <div
                key={label}
                className={`cron-field-chip ${isError ? 'is-error' : ''}`}
              >
                <span className="cron-field-name">{label}</span>
                <span className="cron-field-token">
                  {rawTokens[idx] ?? '—'}
                </span>
              </div>
            );
          })}
        </div>

        {parsed.valid && (
          <div className="cron-natural-box" role="status">
            {parsed.descriptionKo}
          </div>
        )}
      </section>

      {/* 2. 4종 양방향 빌더 카드 */}
      <section className="dev-panel" aria-label="Cron 주기 역생성 빌더">
        <div className="dev-panel-header">
          <h2 className="dev-panel-title">주기별 역생성 빌더</h2>
        </div>

        <div className="cron-preset-grid">
          {/* 카드 1: 15분마다 실행 */}
          <div
            className={`cron-preset-card ${
              activePreset === 'interval-minutes' ? 'is-selected' : ''
            }`}
          >
            <button
              type="button"
              className="cron-preset-trigger"
              onClick={() => applyPreset('interval-minutes')}
            >
              <span>1. N분마다 실행</span>
              <span className="cron-preset-code">*/{intervalMinutes} * * * *</span>
            </button>
            <div className="dev-select-group">
              <label htmlFor="cron-interval-min" className="dev-select-label">
                분 간격 선택
              </label>
              <select
                id="cron-interval-min"
                className="dev-select"
                value={intervalMinutes}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setIntervalMinutes(next);
                  applyPreset('interval-minutes', { interval: next });
                }}
              >
                {[1, 5, 10, 15, 20, 30].map((val) => (
                  <option key={val} value={val}>
                    {val}분마다
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 카드 2: 매시간 특정 분 */}
          <div
            className={`cron-preset-card ${
              activePreset === 'hourly-minute' ? 'is-selected' : ''
            }`}
          >
            <button
              type="button"
              className="cron-preset-trigger"
              onClick={() => applyPreset('hourly-minute')}
            >
              <span>2. 매시간 특정 분에 실행</span>
              <span className="cron-preset-code">{hourlyMinute} * * * *</span>
            </button>
            <div className="dev-select-group">
              <label htmlFor="cron-hourly-min" className="dev-select-label">
                실행할 분 (0~59)
              </label>
              <select
                id="cron-hourly-min"
                className="dev-select"
                value={hourlyMinute}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setHourlyMinute(next);
                  applyPreset('hourly-minute', { hMinute: next });
                }}
              >
                {[0, 10, 15, 30, 45].map((val) => (
                  <option key={val} value={val}>
                    매시 {val}분
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 카드 3: 매월 특정일 */}
          <div
            className={`cron-preset-card ${
              activePreset === 'monthly-day' ? 'is-selected' : ''
            }`}
          >
            <button
              type="button"
              className="cron-preset-trigger"
              onClick={() => applyPreset('monthly-day')}
            >
              <span>3. 매월 특정일 실행</span>
              <span className="cron-preset-code">
                {monthlyMinute} {monthlyHour} {monthlyDay} * *
              </span>
            </button>
            <div className="dev-form-row">
              <div className="dev-select-group" style={{ flex: 1 }}>
                <label htmlFor="cron-monthly-day" className="dev-select-label">
                  매월 일자
                </label>
                <select
                  id="cron-monthly-day"
                  className="dev-select"
                  value={monthlyDay}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMonthlyDay(next);
                    applyPreset('monthly-day', { mDay: next });
                  }}
                >
                  {[1, 5, 10, 15, 20, 25, 28].map((val) => (
                    <option key={val} value={val}>
                      매월 {val}일
                    </option>
                  ))}
                </select>
              </div>
              <div className="dev-select-group" style={{ flex: 1 }}>
                <label htmlFor="cron-monthly-hour" className="dev-select-label">
                  실행 시각 (시)
                </label>
                <select
                  id="cron-monthly-hour"
                  className="dev-select"
                  value={monthlyHour}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMonthlyHour(next);
                    setMonthlyMinute(0);
                    applyPreset('monthly-day', { mHour: next, mMinute: 0 });
                  }}
                >
                  {[0, 6, 9, 12, 18, 21].map((val) => (
                    <option key={val} value={val}>
                      {String(val).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 카드 4: 고급 커스텀 빌더 */}
          <div
            className={`cron-preset-card ${
              activePreset === 'custom' ? 'is-selected' : ''
            }`}
          >
            <button
              type="button"
              className="cron-preset-trigger"
              onClick={() => applyPreset('custom')}
            >
              <span>4. 고급 커스텀 빌더</span>
              <span className="cron-preset-code">
                {customFields.minute} {customFields.hour}{' '}
                {customFields.dayOfMonth} {customFields.month}{' '}
                {customFields.dayOfWeek}
              </span>
            </button>
            <div className="cron-custom-grid">
              {(
                [
                  ['minute', '분'],
                  ['hour', '시'],
                  ['dayOfMonth', '일'],
                  ['month', '월'],
                  ['dayOfWeek', '요일'],
                ] as const
              ).map(([key, label]) => (
                <TextInput
                  key={key}
                  label={label}
                  monospace
                  value={customFields[key]}
                  onChange={(e) => {
                    const next = { ...customFields, [key]: e.target.value };
                    setCustomFields(next);
                    applyPreset('custom', { custom: next });
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. 다음 실행 예정 시각 미리보기 */}
      <section className="dev-panel" aria-label="다음 실행 예정 시각 목록">
        <div className="dev-panel-header">
          <h2 className="dev-panel-title">다음 실행 예정 시각 ({runCount}회)</h2>

          <div className="dev-tool-header-actions">
            <select
              aria-label="기준 타임존 선택"
              className="dev-select"
              value={timeZone}
              onChange={(e) =>
                setTimeZone(e.target.value as 'Asia/Seoul' | 'UTC')
              }
            >
              <option value="Asia/Seoul">Asia/Seoul (KST)</option>
              <option value="UTC">UTC</option>
            </select>

            <select
              aria-label="예정 실행 횟수 선택"
              className="dev-select"
              value={runCount}
              onChange={(e) =>
                setRunCount(Number(e.target.value) === 10 ? 10 : 5)
              }
            >
              <option value={5}>5회 보기</option>
              <option value={10}>10회 보기</option>
            </select>

            <Button
              variant="secondary"
              size="sm"
              disabled={scheduledRuns.length === 0}
              onClick={() => void handleCopySchedule()}
              leftIcon={
                <span className="material-symbols-outlined">content_copy</span>
              }
            >
              실행 일정 텍스트 복사
            </Button>
          </div>
        </div>

        {!parsed.valid ? (
          <StateView
            kind="empty"
            compact
            icon="schedule"
            title="유효한 식을 입력하면 실행 시각이 계산됩니다"
            description={parsed.errorMessage}
          />
        ) : scheduledRuns.length === 0 ? (
          <InlineCallout variant="warning">
            향후 8년 이내에 일치하는 실행 시각을 찾지 못했습니다.
          </InlineCallout>
        ) : (
          <ol className="cron-runs-list">
            {scheduledRuns.map((run, idx) => (
              <li key={run.iso} className="cron-run-item">
                <span className="cron-run-index">{idx + 1}</span>
                <span>{run.formatted}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};

export default CronToolPage;
