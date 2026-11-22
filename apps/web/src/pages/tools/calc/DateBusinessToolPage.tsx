import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  calculateBusinessDaysRange,
  calculateDday,
  calculateTargetDateByOffset,
} from '../../../features/calculators';
import {
  Button,
  Checkbox,
  FilterChip,
  InlineCallout,
  SegmentedControl,
  StateView,
  StatusBadge,
  TextInput,
} from '../../../shared/ui';
import './calc-tools.css';

type DateToolTab = 'dday' | 'workdays';

function parseTabParam(raw: string | null): DateToolTab {
  return raw === 'workdays' ? 'workdays' : 'dday';
}

export const DateBusinessToolPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTabParam(searchParams.get('tab'));

  // D-day 및 날짜 이동 상태
  const [ddayBaseDate, setDdayBaseDate] = useState('2026-03-01');
  const [ddayTargetDate, setDdayTargetDate] = useState('2026-12-25');
  const [offsetBaseDate, setOffsetBaseDate] = useState('2026-02-27');
  const [offsetDays, setOffsetDays] = useState(5);
  const [offsetUnit, setOffsetUnit] = useState<'calendar' | 'business'>(
    'business',
  );

  // 영업일 구간 계산 상태
  const [workStartDate, setWorkStartDate] = useState('2026-03-01');
  const [workEndDate, setWorkEndDate] = useState('2026-03-31');
  const [includeStartDate, setIncludeStartDate] = useState(true);
  const [includeEndDate, setIncludeEndDate] = useState(true);
  const [excludeWeekends, setExcludeWeekends] = useState(true);
  const [excludePublicHolidays, setExcludePublicHolidays] = useState(true);
  const [customDateDraft, setCustomDateDraft] = useState('2026-03-16');
  const [customExcludeDates, setCustomExcludeDates] = useState<string[]>([]);

  const handleTabChange = (nextTab: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const ddayResult = useMemo(
    () => calculateDday(ddayBaseDate, ddayTargetDate),
    [ddayBaseDate, ddayTargetDate],
  );

  const offsetResult = useMemo(
    () =>
      calculateTargetDateByOffset({
        baseDate: offsetBaseDate,
        offsetDays,
        unit: offsetUnit,
        excludeWeekends,
        excludePublicHolidays,
        customExcludeDates,
      }),
    [
      offsetBaseDate,
      offsetDays,
      offsetUnit,
      excludeWeekends,
      excludePublicHolidays,
      customExcludeDates,
    ],
  );

  const businessResult = useMemo(
    () =>
      calculateBusinessDaysRange({
        startDate: workStartDate,
        endDate: workEndDate,
        includeStartDate,
        includeEndDate,
        excludeWeekends,
        excludePublicHolidays,
        customExcludeDates,
      }),
    [
      workStartDate,
      workEndDate,
      includeStartDate,
      includeEndDate,
      excludeWeekends,
      excludePublicHolidays,
      customExcludeDates,
    ],
  );

  const handleAddCustomExcludeDate = () => {
    if (!customDateDraft || customExcludeDates.includes(customDateDraft)) return;
    setCustomExcludeDates((prev) => [...prev, customDateDraft].sort());
  };

  const handleRemoveCustomExcludeDate = (date: string) => {
    setCustomExcludeDates((prev) => prev.filter((item) => item !== date));
  };

  return (
    <div className="calc-tool-page">
      <header className="calc-tool-header">
        <div className="calc-tool-heading">
          <div className="calc-tool-title-row">
            <h1 className="calc-tool-title">날짜·D-day 계산기</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="calc-tool-subtitle">
            D-day 카운트와 N일 전후 목표일 찾기, 대한민국 법정 공휴일·대체공휴일(2025~2027) 반영 영업일을 계산합니다.
          </p>
        </div>

        <div className="calc-tool-header-actions">
          <SegmentedControl
            ariaLabel="날짜 계산 탭 선택"
            size="sm"
            value={activeTab}
            onChange={handleTabChange}
            options={[
              { value: 'dday', label: 'D-day · 목표일 계산' },
              { value: 'workdays', label: '영업일 · 공휴일 계산' },
            ]}
          />
        </div>
      </header>

      {activeTab === 'dday' ? (
        <div className="calc-two-col">
          {/* D-day 두 날짜 계산 */}
          <section className="calc-panel" aria-label="D-day 계산">
            <h2 className="calc-panel-title">두 날짜 간 D-day 계산</h2>

            <div className="calc-form-grid-2">
              <TextInput
                label="기준일"
                type="date"
                value={ddayBaseDate}
                onChange={(e) => setDdayBaseDate(e.target.value)}
              />
              <TextInput
                label="목표일"
                type="date"
                value={ddayTargetDate}
                onChange={(e) => setDdayTargetDate(e.target.value)}
              />
            </div>

            {!ddayResult.valid ? (
              <InlineCallout variant="danger" title="입력 오류">
                {ddayResult.error}
              </InlineCallout>
            ) : (
              <>
                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">D-day</span>
                    <span className="calc-kpi-value">
                      {ddayResult.ddayBadge}
                    </span>
                    <span className="calc-kpi-sub">
                      {ddayResult.summaryText}
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">시작일 포함 총 일수</span>
                    <span className="calc-kpi-value">
                      {ddayResult.inclusiveDays.toLocaleString('ko-KR')}일
                    </span>
                    <span className="calc-kpi-sub">
                      주 환산: {ddayResult.weeksAndDaysText}
                    </span>
                  </div>
                </div>
                <p className="calc-tool-subtitle">
                  기준일 {ddayResult.baseDate} ({ddayResult.baseWeekday}) → 목표일{' '}
                  {ddayResult.targetDate} ({ddayResult.targetWeekday})
                </p>
              </>
            )}
          </section>

          {/* N일/영업일 전후 목표일 계산 */}
          <section className="calc-panel" aria-label="목표 날짜 이동 계산">
            <h2 className="calc-panel-title">기준일 ± N일 목표 날짜 찾기</h2>

            <div className="calc-form-grid-2">
              <TextInput
                label="기준 날짜"
                type="date"
                value={offsetBaseDate}
                onChange={(e) => setOffsetBaseDate(e.target.value)}
              />
              <TextInput
                label="이동 일수 (+/-)"
                type="number"
                value={String(offsetDays)}
                onChange={(e) =>
                  setOffsetDays(
                    e.target.value === ''
                      ? 0
                      : Math.floor(Number(e.target.value)),
                  )
                }
              />
            </div>

            <SegmentedControl
              ariaLabel="날짜 이동 단위"
              size="sm"
              value={offsetUnit}
              onChange={(val) =>
                setOffsetUnit(val as 'calendar' | 'business')
              }
              options={[
                { value: 'business', label: '영업일 기준 (공휴일·주말 제외)' },
                { value: 'calendar', label: '달력 일수 기준' },
              ]}
            />

            {!offsetResult.valid ? (
              <InlineCallout variant="danger" title="입력 오류">
                {offsetResult.error}
              </InlineCallout>
            ) : (
              <>
                {offsetResult.unsupportedYears.length > 0 && (
                  <InlineCallout variant="warning" title="공휴일 미지원 연도 포함">
                    <StatusBadge variant="warning">
                      미지원 연도: {offsetResult.unsupportedYears.join(', ')}년
                    </StatusBadge>{' '}
                    내장 법정 공휴일 데이터(2025~2027년) 범위 밖 연도는 공휴일 제외가 자동 적용되지 않습니다.
                  </InlineCallout>
                )}

                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">도착 날짜</span>
                    <span className="calc-kpi-value">
                      {offsetResult.resultDate} ({offsetResult.resultWeekday})
                    </span>
                    <span className="calc-kpi-sub">
                      달력 기준 {offsetResult.calendarSpanDays >= 0 ? '+' : ''}
                      {offsetResult.calendarSpanDays}일 이동
                    </span>
                  </div>
                  {offsetUnit === 'business' && (
                    <div className="calc-kpi-card">
                      <span className="calc-kpi-label">건너뛴 비영업일</span>
                      <span className="calc-kpi-value">
                        주말 {offsetResult.skippedWeekends}일 · 공휴일{' '}
                        {offsetResult.skippedHolidays.length}일
                      </span>
                      <span className="calc-kpi-sub">
                        {offsetResult.skippedHolidays
                          .map((h) => `${h.date} ${h.name}`)
                          .join(', ') || '기간 내 공휴일 없음'}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="calc-two-col">
          {/* 영업일 입력 */}
          <section className="calc-panel" aria-label="영업일 구간 설정">
            <h2 className="calc-panel-title">영업일 산정 조건</h2>

            <div className="calc-form-grid-2">
              <TextInput
                label="시작일"
                type="date"
                value={workStartDate}
                onChange={(e) => setWorkStartDate(e.target.value)}
              />
              <TextInput
                label="종료일"
                type="date"
                value={workEndDate}
                onChange={(e) => setWorkEndDate(e.target.value)}
              />
            </div>

            <div className="calc-form-grid-2">
              <Checkbox
                label="시작일 포함"
                checked={includeStartDate}
                onChange={(e) => setIncludeStartDate(e.target.checked)}
              />
              <Checkbox
                label="종료일 포함"
                checked={includeEndDate}
                onChange={(e) => setIncludeEndDate(e.target.checked)}
              />
            </div>

            <Checkbox
              label="주말(토·일요일) 제외"
              checked={excludeWeekends}
              onChange={(e) => setExcludeWeekends(e.target.checked)}
            />
            <Checkbox
              label="한국 법정 공휴일·대체공휴일 제외 (2025~2027년)"
              checked={excludePublicHolidays}
              onChange={(e) => setExcludePublicHolidays(e.target.checked)}
            />

            <div className="calc-form-row">
              <div className="calc-form-grow">
                <TextInput
                  label="사용자 지정 휴무일 (창립기념일·연차 등)"
                  type="date"
                  value={customDateDraft}
                  onChange={(e) => setCustomDateDraft(e.target.value)}
                />
              </div>
              <Button
                variant="secondary"
                onClick={handleAddCustomExcludeDate}
              >
                + 휴무일 추가
              </Button>
            </div>

            {customExcludeDates.length > 0 && (
              <div className="calc-chip-row">
                {customExcludeDates.map((d) => (
                  <FilterChip
                    key={d}
                    label={d}
                    selected
                    removeAriaLabel={`${d} 휴무일 제거`}
                    onRemove={() => handleRemoveCustomExcludeDate(d)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 영업일 결과 */}
          <section className="calc-panel" aria-label="영업일 산정 결과">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">영업일 및 제외 공휴일 결과</h2>
              {businessResult.valid &&
                businessResult.unsupportedYears.length > 0 && (
                  <StatusBadge variant="warning">
                    공휴일 미지원 연도: {businessResult.unsupportedYears.join(', ')}
                  </StatusBadge>
                )}
            </div>

            {!businessResult.valid ? (
              <InlineCallout variant="danger" title="입력 오류">
                {businessResult.error}
              </InlineCallout>
            ) : (
              <>
                {businessResult.unsupportedYears.length > 0 && (
                  <InlineCallout
                    variant="warning"
                    title="내장 공휴일 DB 연도 범위 안내"
                  >
                    조회 구간에 포함된{' '}
                    <strong>{businessResult.unsupportedYears.join(', ')}년</strong>은
                    내장 공휴일 데이터베이스(2025~2027년) 범위 밖이므로 법정 공휴일이 자동 제외되지 않습니다. 필요한 날짜는 좌측의 사용자 지정 휴무일로 직접 추가해주세요.
                  </InlineCallout>
                )}

                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">실 영업일 수</span>
                    <span className="calc-kpi-value">
                      {businessResult.businessDays.toLocaleString('ko-KR')}일
                    </span>
                    <span className="calc-kpi-sub">
                      전체 {businessResult.totalCalendarDays.toLocaleString('ko-KR')}일 중 근무일
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">주말 제외</span>
                    <span className="calc-kpi-value">
                      {businessResult.weekendDays.toLocaleString('ko-KR')}일
                    </span>
                    <span className="calc-kpi-sub">토·일요일</span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">평일 공휴일·휴무 제외</span>
                    <span className="calc-kpi-value">
                      {(
                        businessResult.weekdayPublicHolidays +
                        businessResult.customExcludedDays
                      ).toLocaleString('ko-KR')}
                      일
                    </span>
                    <span className="calc-kpi-sub">
                      공휴일 {businessResult.weekdayPublicHolidays}일 · 지정휴무{' '}
                      {businessResult.customExcludedDays}일
                    </span>
                  </div>
                </div>

                <div>
                  <h3
                    className="calc-field-label"
                    style={{ marginBottom: '8px', display: 'block' }}
                  >
                    기간 내 공휴일 및 지정 휴무일 목록
                  </h3>
                  {businessResult.excludedDetails.length === 0 ? (
                    <StateView
                      kind="empty"
                      compact
                      title="기간 내 포함된 법정 공휴일·지정 휴무일이 없습니다"
                    />
                  ) : (
                    <div className="calc-table-wrap calc-table-scroll">
                      <table className="calc-table">
                        <thead>
                          <tr>
                            <th>날짜</th>
                            <th>요일</th>
                            <th>명칭</th>
                            <th>구분</th>
                          </tr>
                        </thead>
                        <tbody>
                          {businessResult.excludedDetails.map((item) => (
                            <tr key={`${item.date}-${item.kind}`}>
                              <td>{item.date}</td>
                              <td>{item.weekdayLabel}</td>
                              <td>{item.name}</td>
                              <td>
                                {item.kind === 'custom' ? (
                                  <StatusBadge variant="info">
                                    사용자 지정
                                  </StatusBadge>
                                ) : item.isWeekend ? (
                                  <StatusBadge variant="neutral">
                                    주말 중첩
                                  </StatusBadge>
                                ) : item.category === 'substitute' ? (
                                  <StatusBadge variant="warning">
                                    대체공휴일
                                  </StatusBadge>
                                ) : (
                                  <StatusBadge variant="success">
                                    평일 공휴일
                                  </StatusBadge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default DateBusinessToolPage;
