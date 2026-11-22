import React, { useMemo, useState } from 'react';
import {
  SUPPORTED_TIMEZONES,
  convertDateTimeToTimestamp,
  convertTimestampToDates,
  formatTimestampInTimezone,
  type TimestampUnitMode,
} from '../../../features/dev-tools';
import {
  Button,
  InlineCallout,
  SegmentedControl,
  StatusBadge,
  TextInput,
  useToast,
} from '../../../shared/ui';
import './dev-tools.css';

function formatForDateTimeInput(ms: number, timeZone: string): string {
  const formatted = formatTimestampInTimezone(ms, timeZone);
  // "2026-11-22 (일) 15:30:00" -> "2026-11-22 15:30:00"
  return formatted.replace(/\s*\([^)]*\)\s*/, ' ');
}

export const TimestampToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [tsInput, setTsInput] = useState<string>(() =>
    String(Math.floor(Date.now() / 1000)),
  );
  const [unitMode, setUnitMode] = useState<TimestampUnitMode>('auto');
  const [tsTimeZone, setTsTimeZone] = useState<string>('Asia/Seoul');

  const [dateInput, setDateInput] = useState<string>(() =>
    formatForDateTimeInput(Date.now(), 'Asia/Seoul'),
  );
  const [dateTimeZone, setDateTimeZone] = useState<string>('Asia/Seoul');

  const tsResult = useMemo(
    () => convertTimestampToDates(tsInput, unitMode, tsTimeZone, nowMs),
    [tsInput, unitMode, tsTimeZone, nowMs],
  );

  const dateResult = useMemo(
    () => convertDateTimeToTimestamp(dateInput, dateTimeZone),
    [dateInput, dateTimeZone],
  );

  const handleSyncNow = () => {
    const freshNow = Date.now();
    setNowMs(freshNow);
    setTsInput(String(Math.floor(freshNow / 1000)));
    setUnitMode('auto');
    setDateInput(formatForDateTimeInput(freshNow, dateTimeZone));
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      showToast({
        message: `${label} 값을 복사했습니다.`,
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
            <h1 className="dev-tool-title">타임스탬프 변환</h1>
            <StatusBadge variant="info" icon="offline_pin">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="dev-tool-subtitle">
            Unix Epoch(초·밀리초)와 KST, UTC 및 글로벌 타임존 날짜·시각을
            양방향으로 즉시 변환합니다.
          </p>
        </div>
      </header>

      {/* 현재 시각 동기화 바 */}
      <section className="timestamp-now-bar" aria-label="현재 시각 정보">
        <div className="timestamp-now-values">
          <span>
            현재 Epoch(초): <strong>{Math.floor(nowMs / 1000)}</strong>
          </span>
          <span>
            밀리초(ms): <strong>{nowMs}</strong>
          </span>
          <span>KST: {formatTimestampInTimezone(nowMs, 'Asia/Seoul')}</span>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={handleSyncNow}
          leftIcon={<span className="material-symbols-outlined">sync</span>}
        >
          현재 시각 동기화
        </Button>
      </section>

      <div className="dev-two-col">
        {/* 좌측: Timestamp -> 날짜 */}
        <section className="dev-panel" aria-label="타임스탬프를 날짜로 변환">
          <h2 className="dev-panel-title">Timestamp → 날짜·시각</h2>

          <TextInput
            label="Unix Timestamp"
            monospace
            value={tsInput}
            onChange={(e) => setTsInput(e.target.value)}
            placeholder="예: 1795334400 또는 1795334400000"
            errorMessage={tsResult.valid ? undefined : tsResult.errorMessage}
            helperText={
              tsResult.valid
                ? `인식 단위: ${
                    tsResult.detectedUnit === 'milliseconds'
                      ? '밀리초 (ms)'
                      : '초 (s)'
                  }`
                : undefined
            }
          />

          <div className="dev-form-row">
            <div className="dev-select-group">
              <span className="dev-select-label">단위 선택</span>
              <SegmentedControl
                ariaLabel="타임스탬프 단위 선택"
                size="sm"
                value={unitMode}
                onChange={setUnitMode}
                options={[
                  { value: 'auto', label: '자동 판별' },
                  { value: 'seconds', label: '초 (s)' },
                  { value: 'milliseconds', label: '밀리초 (ms)' },
                ]}
              />
            </div>

            <div className="dev-select-group" style={{ flex: 1 }}>
              <label htmlFor="ts-target-tz" className="dev-select-label">
                대상 타임존
              </label>
              <select
                id="ts-target-tz"
                className="dev-select"
                value={tsTimeZone}
                onChange={(e) => setTsTimeZone(e.target.value)}
              >
                {SUPPORTED_TIMEZONES.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.labelKo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {tsResult.valid && (
            <>
              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">
                    선택 타임존 ({tsTimeZone})
                  </span>
                  <span className="dev-output-value">
                    {tsResult.formattedTargetTz}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy(
                      '선택 타임존 시각',
                      tsResult.formattedTargetTz ?? '',
                    )
                  }
                >
                  복사
                </Button>
              </div>

              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">한국 표준시 (KST)</span>
                  <span className="dev-output-value">
                    {tsResult.formattedKst}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy('KST 시각', tsResult.formattedKst ?? '')
                  }
                >
                  복사
                </Button>
              </div>

              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">ISO 8601 (UTC)</span>
                  <span className="dev-output-value">{tsResult.isoUtc}</span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy('ISO 8601', tsResult.isoUtc ?? '')
                  }
                >
                  복사
                </Button>
              </div>

              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">상대 시간</span>
                  <span className="dev-output-value">
                    {tsResult.relativeKo}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* 우측: 날짜 -> Timestamp */}
        <section className="dev-panel" aria-label="날짜를 타임스탬프로 변환">
          <h2 className="dev-panel-title">날짜·시각 → Timestamp</h2>

          <TextInput
            label="날짜 및 시각 (YYYY-MM-DD HH:mm:ss)"
            monospace
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            placeholder="2026-11-22 15:30:00"
            errorMessage={dateResult.valid ? undefined : dateResult.errorMessage}
            helperText="YYYY-MM-DD HH:mm:ss 또는 YYYY-MM-DDTHH:mm 형식을 입력하세요."
          />

          <div className="dev-select-group">
            <label htmlFor="date-source-tz" className="dev-select-label">
              입력 시각 기준 타임존
            </label>
            <select
              id="date-source-tz"
              className="dev-select"
              value={dateTimeZone}
              onChange={(e) => setDateTimeZone(e.target.value)}
            >
              {SUPPORTED_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.labelKo}
                </option>
              ))}
            </select>
          </div>

          {!dateResult.valid ? (
            <InlineCallout variant="danger">
              {dateResult.errorMessage}
            </InlineCallout>
          ) : (
            <>
              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">Epoch 초 (Seconds)</span>
                  <span className="dev-output-value">
                    {dateResult.unixSeconds}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy(
                      'Epoch 초',
                      String(dateResult.unixSeconds ?? ''),
                    )
                  }
                >
                  복사
                </Button>
              </div>

              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">
                    Epoch 밀리초 (Milliseconds)
                  </span>
                  <span className="dev-output-value">
                    {dateResult.unixMilliseconds}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy(
                      'Epoch 밀리초',
                      String(dateResult.unixMilliseconds ?? ''),
                    )
                  }
                >
                  복사
                </Button>
              </div>

              <div className="dev-output-row">
                <div className="dev-output-text">
                  <span className="dev-output-label">ISO 8601 (UTC)</span>
                  <span className="dev-output-value">{dateResult.isoUtc}</span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy('ISO 8601', dateResult.isoUtc ?? '')
                  }
                >
                  복사
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default TimestampToolPage;
