import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  calculateSalary,
  SUPPORTED_SALARY_YEARS,
  type SalaryInputMode,
  type SalaryTaxYear,
} from '../../../features/calculators';
import {
  Checkbox,
  FilterChip,
  InlineCallout,
  SegmentedControl,
  StatusBadge,
  TextInput,
} from '../../../shared/ui';
import './calc-tools.css';

const ANNUAL_PRESETS = [
  { label: '3,600만', value: 36_000_000 },
  { label: '4,800만', value: 48_000_000 },
  { label: '6,000만', value: 60_000_000 },
  { label: '8,000만', value: 80_000_000 },
  { label: '1억', value: 100_000_000 },
] as const;

const MONTHLY_PRESETS = [
  { label: '300만', value: 3_000_000 },
  { label: '400만', value: 4_000_000 },
  { label: '500만', value: 5_000_000 },
  { label: '700만', value: 7_000_000 },
] as const;

function parseYearParam(raw: string | null): SalaryTaxYear {
  const num = Number(raw);
  if ((SUPPORTED_SALARY_YEARS as readonly number[]).includes(num)) {
    return num as SalaryTaxYear;
  }
  return 2026;
}

export const SalaryToolPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const year = parseYearParam(searchParams.get('year'));

  const [mode, setMode] = useState<SalaryInputMode>('annual');
  const [amountWon, setAmountWon] = useState(50_000_000);
  const [nonTaxableMonthlyWon, setNonTaxableMonthlyWon] = useState(200_000);
  const [retirementIncluded, setRetirementIncluded] = useState(false);
  const [dependents, setDependents] = useState(1);
  const [childrenUnder20, setChildrenUnder20] = useState(0);

  const handleYearChange = (nextYearStr: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('year', nextYearStr);
    setSearchParams(nextParams, { replace: true });
  };

  const handleModeChange = (nextMode: SalaryInputMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    if (nextMode === 'monthly') {
      setAmountWon(Math.round(amountWon / (retirementIncluded ? 13 : 12)));
    } else {
      setAmountWon(amountWon * 12);
    }
  };

  const result = useMemo(
    () =>
      calculateSalary({
        year,
        mode,
        amountWon,
        nonTaxableMonthlyWon,
        retirementIncluded,
        dependents,
        childrenUnder20,
      }),
    [
      year,
      mode,
      amountWon,
      nonTaxableMonthlyWon,
      retirementIncluded,
      dependents,
      childrenUnder20,
    ],
  );

  const presets = mode === 'annual' ? ANNUAL_PRESETS : MONTHLY_PRESETS;

  const insuranceSum =
    result.deductions.nationalPension +
    result.deductions.healthInsurance +
    result.deductions.longTermCare +
    result.deductions.employmentInsurance;
  const taxSum =
    result.deductions.incomeTax + result.deductions.localIncomeTax;

  const netPct =
    result.monthlyGrossWon > 0
      ? Math.max(0, (result.monthlyNetWon / result.monthlyGrossWon) * 100)
      : 100;
  const insPct =
    result.monthlyGrossWon > 0
      ? (insuranceSum / result.monthlyGrossWon) * 100
      : 0;
  const taxPct =
    result.monthlyGrossWon > 0 ? (taxSum / result.monthlyGrossWon) * 100 : 0;

  return (
    <div className="calc-tool-page">
      <header className="calc-tool-header">
        <div className="calc-tool-heading">
          <div className="calc-tool-title-row">
            <h1 className="calc-tool-title">급여·실수령액 계산기</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="calc-tool-subtitle">
            2026년 최신 4대 보험 요율 및 상·하한 기준과 비과세·부양가족 공제를 반영해 월 실수령액을 산출합니다.
          </p>
        </div>

        <div className="calc-tool-header-actions">
          <SegmentedControl
            ariaLabel="적용 세법 연도 선택"
            size="sm"
            value={String(year)}
            onChange={handleYearChange}
            options={[
              { value: '2026', label: '2026년 (최신)' },
              { value: '2025', label: '2025년 기준' },
            ]}
          />
        </div>
      </header>

      <div className="calc-two-col">
        {/* 좌측: 급여 및 공제 조건 입력 */}
        <section className="calc-panel" aria-label="급여 입력 조건">
          <div className="calc-panel-header">
            <h2 className="calc-panel-title">급여 및 공제 조건</h2>
            <SegmentedControl
              ariaLabel="급여 입력 기준"
              size="sm"
              value={mode}
              onChange={(val) => handleModeChange(val as SalaryInputMode)}
              options={[
                { value: 'annual', label: '연봉 기준' },
                { value: 'monthly', label: '월급 기준' },
              ]}
            />
          </div>

          <TextInput
            label={mode === 'annual' ? '세전 연봉' : '세전 월 급여'}
            type="number"
            min={0}
            step={100000}
            suffix="원"
            value={String(amountWon)}
            onChange={(e) =>
              setAmountWon(e.target.value === '' ? 0 : Number(e.target.value))
            }
          />

          <div className="calc-chip-row">
            {presets.map((preset) => (
              <FilterChip
                key={preset.label}
                label={preset.label}
                selected={amountWon === preset.value}
                onClick={() => setAmountWon(preset.value)}
              />
            ))}
          </div>

          <TextInput
            label="월 비과세액 (식대 등)"
            type="number"
            min={0}
            step={10000}
            suffix="원"
            helperText="기본 식대 월 200,000원 비과세 반영 (과세 급여 계산 시 제외)"
            value={String(nonTaxableMonthlyWon)}
            onChange={(e) =>
              setNonTaxableMonthlyWon(
                e.target.value === '' ? 0 : Number(e.target.value),
              )
            }
          />

          <div className="calc-form-grid-2">
            <TextInput
              label="부양가족 수 (본인 포함)"
              type="number"
              min={1}
              max={20}
              suffix="명"
              value={String(dependents)}
              onChange={(e) =>
                setDependents(
                  e.target.value === '' ? 1 : Math.floor(Number(e.target.value)),
                )
              }
            />
            <TextInput
              label="8세~20세 자녀 수"
              type="number"
              min={0}
              max={15}
              suffix="명"
              value={String(childrenUnder20)}
              onChange={(e) =>
                setChildrenUnder20(
                  e.target.value === '' ? 0 : Math.floor(Number(e.target.value)),
                )
              }
            />
          </div>

          {mode === 'annual' && (
            <Checkbox
              label="연봉에 퇴직금 포함 (1/13 기준 계산)"
              description="체크 시 월 급여를 연봉 ÷ 13으로 환산해 공제액을 산출합니다."
              checked={retirementIncluded}
              onChange={(e) => setRetirementIncluded(e.target.checked)}
            />
          )}
        </section>

        {/* 우측: 실수령액 결과 및 요율 출처 */}
        <div className="calc-col-stack">
          <section className="calc-panel" aria-label="실수령액 산출 결과">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">예상 실수령액 내역</h2>
              <StatusBadge variant="info">{result.rateConfig.label}</StatusBadge>
            </div>

            {!result.valid ? (
              <InlineCallout variant="danger" title="입력값을 확인해주세요">
                <ul className="calc-source-list">
                  {result.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </InlineCallout>
            ) : (
              <>
                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">월 예상 실수령액</span>
                    <span className="calc-kpi-value">
                      {result.monthlyNetWon.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      세전 월급 {result.monthlyGrossWon.toLocaleString('ko-KR')}원
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">월 공제액 합계</span>
                    <span className="calc-kpi-value">
                      {result.deductions.totalDeduction.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      실효 공제율 {result.effectiveDeductionRate}%
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">연 예상 실수령액</span>
                    <span className="calc-kpi-value">
                      {result.annualNetWon.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      월 과세급여 {result.taxableMonthlyWon.toLocaleString('ko-KR')}원
                    </span>
                  </div>
                </div>

                {result.warnings.length > 0 && (
                  <InlineCallout variant="warning" title="계산 참고 안내">
                    <ul className="calc-source-list">
                      {result.warnings.map((warn) => (
                        <li key={warn}>{warn}</li>
                      ))}
                    </ul>
                  </InlineCallout>
                )}

                <div className="calc-ratio-wrap">
                  <div className="calc-ratio-bar" aria-hidden="true">
                    <div
                      className="calc-ratio-seg-primary"
                      style={{ width: `${netPct}%` }}
                    />
                    <div
                      className="calc-ratio-seg-tertiary"
                      style={{ width: `${insPct}%` }}
                    />
                    <div
                      className="calc-ratio-seg-secondary"
                      style={{ width: `${taxPct}%` }}
                    />
                  </div>
                  <div className="calc-ratio-legend">
                    <span className="calc-legend-item">
                      <span
                        className="calc-legend-dot"
                        style={{ backgroundColor: 'var(--color-action-primary)' }}
                      />
                      실수령 {netPct.toFixed(1)}%
                    </span>
                    <span className="calc-legend-item">
                      <span
                        className="calc-legend-dot"
                        style={{ backgroundColor: 'var(--color-status-success)' }}
                      />
                      4대보험 {insPct.toFixed(1)}%
                    </span>
                    <span className="calc-legend-item">
                      <span
                        className="calc-legend-dot"
                        style={{ backgroundColor: 'var(--color-status-warning)' }}
                      />
                      소득·지방세 {taxPct.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="calc-table-wrap">
                  <table className="calc-table">
                    <thead>
                      <tr>
                        <th>공제 항목</th>
                        <th className="num">월 공제액</th>
                        <th className="num">연 환산액</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>국민연금</td>
                        <td className="num">
                          {result.deductions.nationalPension.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.nationalPension * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>건강보험</td>
                        <td className="num">
                          {result.deductions.healthInsurance.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.healthInsurance * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>장기요양보험</td>
                        <td className="num">
                          {result.deductions.longTermCare.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.longTermCare * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>고용보험</td>
                        <td className="num">
                          {result.deductions.employmentInsurance.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.employmentInsurance * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>근로소득세 (간이세액 추정)</td>
                        <td className="num">
                          {result.deductions.incomeTax.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.incomeTax * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>지방소득세</td>
                        <td className="num">
                          {result.deductions.localIncomeTax.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.localIncomeTax * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr className="is-total">
                        <td>공제액 합계</td>
                        <td className="num">
                          {result.deductions.totalDeduction.toLocaleString('ko-KR')}원
                        </td>
                        <td className="num">
                          {(result.deductions.totalDeduction * 12).toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="calc-panel" aria-label="적용 요율 및 산식 출처">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">적용 요율 및 산식 출처</h2>
              <StatusBadge variant="neutral">{year}년 고시 기준</StatusBadge>
            </div>
            <ul className="calc-source-list">
              {result.rateConfig.sourceNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};

export default SalaryToolPage;
