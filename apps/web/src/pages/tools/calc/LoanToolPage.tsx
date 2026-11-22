import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  calculateLoanSchedule,
  calculateSavingsMaturity,
  type LoanRepaymentMethod,
  type SavingsInterestType,
  type SavingsProductType,
  type SavingsTaxType,
} from '../../../features/calculators';
import {
  Button,
  FilterChip,
  InlineCallout,
  SegmentedControl,
  StatusBadge,
  TextInput,
} from '../../../shared/ui';
import './calc-tools.css';

type CalcType = 'loan' | 'savings';

const LOAN_PRINCIPAL_PRESETS = [
  { label: '5,000만', value: 50_000_000 },
  { label: '1억', value: 100_000_000 },
  { label: '3억', value: 300_000_000 },
  { label: '5억', value: 500_000_000 },
] as const;

const LOAN_TERM_PRESETS = [
  { label: '12개월', value: 12 },
  { label: '36개월', value: 36 },
  { label: '120개월(10년)', value: 120 },
  { label: '360개월(30년)', value: 360 },
] as const;

function parseCalcType(raw: string | null): CalcType {
  return raw === 'savings' ? 'savings' : 'loan';
}

export const LoanToolPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeType = parseCalcType(searchParams.get('type'));

  // 대출 상태
  const [loanMethod, setLoanMethod] = useState<LoanRepaymentMethod>(
    'equal-principal-interest',
  );
  const [loanPrincipal, setLoanPrincipal] = useState(100_000_000);
  const [loanRate, setLoanRate] = useState(4.2);
  const [loanMonths, setLoanMonths] = useState(36);
  const [graceMonths, setGraceMonths] = useState(0);
  const [showAllSchedule, setShowAllSchedule] = useState(false);

  // 예·적금 상태
  const [savingsProduct, setSavingsProduct] =
    useState<SavingsProductType>('fixed-deposit');
  const [savingsAmount, setSavingsAmount] = useState(10_000_000);
  const [savingsRate, setSavingsRate] = useState(3.5);
  const [savingsMonths, setSavingsMonths] = useState(12);
  const [interestType, setInterestType] =
    useState<SavingsInterestType>('simple');
  const [taxType, setTaxType] = useState<SavingsTaxType>('general');

  const handleTypeChange = (nextType: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('type', nextType);
    setSearchParams(nextParams, { replace: true });
  };

  const handleSavingsProductChange = (nextProduct: SavingsProductType) => {
    setSavingsProduct(nextProduct);
    if (nextProduct === 'installment-savings' && savingsAmount >= 5_000_000) {
      setSavingsAmount(500_000);
    } else if (nextProduct === 'fixed-deposit' && savingsAmount < 1_000_000) {
      setSavingsAmount(10_000_000);
    }
  };

  const loanResult = useMemo(
    () =>
      calculateLoanSchedule({
        principalWon: loanPrincipal,
        annualRatePercent: loanRate,
        termMonths: loanMonths,
        graceMonths,
        method: loanMethod,
      }),
    [loanPrincipal, loanRate, loanMonths, graceMonths, loanMethod],
  );

  const savingsResult = useMemo(
    () =>
      calculateSavingsMaturity({
        productType: savingsProduct,
        amountWon: savingsAmount,
        annualRatePercent: savingsRate,
        termMonths: savingsMonths,
        interestType,
        taxType,
      }),
    [
      savingsProduct,
      savingsAmount,
      savingsRate,
      savingsMonths,
      interestType,
      taxType,
    ],
  );

  const visibleSchedule = useMemo(() => {
    if (!loanResult.valid) return [];
    if (showAllSchedule || loanResult.schedule.length <= 36) {
      return loanResult.schedule;
    }
    return loanResult.schedule.slice(0, 24);
  }, [loanResult, showAllSchedule]);

  const loanPrincipalRatio =
    loanResult.valid && loanResult.totalPayment > 0
      ? (loanResult.principalWon / loanResult.totalPayment) * 100
      : 100;
  const loanInterestRatio = Math.max(0, 100 - loanPrincipalRatio);

  return (
    <div className="calc-tool-page">
      <header className="calc-tool-header">
        <div className="calc-tool-heading">
          <div className="calc-tool-title-row">
            <h1 className="calc-tool-title">대출·예적금 계산기</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="calc-tool-subtitle">
            원 단위 정수 연산으로 1원 오차 없는 대출 상환 스케줄과 예·적금 세후 만기 수령액을 계산합니다.
          </p>
        </div>

        <div className="calc-tool-header-actions">
          <SegmentedControl
            ariaLabel="금융 계산 모드 선택"
            size="sm"
            value={activeType}
            onChange={handleTypeChange}
            options={[
              { value: 'loan', label: '대출 상환 계산' },
              { value: 'savings', label: '예·적금 만기 계산' },
            ]}
          />
        </div>
      </header>

      {activeType === 'loan' ? (
        <div className="calc-two-col">
          {/* 대출 입력 */}
          <section className="calc-panel" aria-label="대출 조건 입력">
            <h2 className="calc-panel-title">대출 상환 조건</h2>

            <SegmentedControl
              ariaLabel="대출 상환 방식"
              value={loanMethod}
              onChange={(val) => setLoanMethod(val as LoanRepaymentMethod)}
              options={[
                { value: 'equal-principal-interest', label: '원리금균등' },
                { value: 'equal-principal', label: '원금균등' },
                { value: 'bullet', label: '만기일시' },
              ]}
            />

            <TextInput
              label="대출 원금"
              type="number"
              min={1}
              step={1000000}
              suffix="원"
              value={String(loanPrincipal)}
              onChange={(e) =>
                setLoanPrincipal(
                  e.target.value === '' ? 0 : Number(e.target.value),
                )
              }
            />

            <div className="calc-chip-row">
              {LOAN_PRINCIPAL_PRESETS.map((preset) => (
                <FilterChip
                  key={preset.label}
                  label={preset.label}
                  selected={loanPrincipal === preset.value}
                  onClick={() => setLoanPrincipal(preset.value)}
                />
              ))}
            </div>

            <div className="calc-form-grid-2">
              <TextInput
                label="연 이자율"
                type="number"
                min={0}
                max={100}
                step={0.1}
                suffix="%"
                value={String(loanRate)}
                onChange={(e) =>
                  setLoanRate(
                    e.target.value === '' ? 0 : Number(e.target.value),
                  )
                }
              />
              <TextInput
                label="대출 기간"
                type="number"
                min={1}
                max={600}
                suffix="개월"
                value={String(loanMonths)}
                onChange={(e) =>
                  setLoanMonths(
                    e.target.value === ''
                      ? 1
                      : Math.floor(Number(e.target.value)),
                  )
                }
              />
            </div>

            <div className="calc-chip-row">
              {LOAN_TERM_PRESETS.map((preset) => (
                <FilterChip
                  key={preset.label}
                  label={preset.label}
                  selected={loanMonths === preset.value}
                  onClick={() => setLoanMonths(preset.value)}
                />
              ))}
            </div>

            <TextInput
              label="거치 기간 (이자만 납부)"
              type="number"
              min={0}
              max={Math.max(0, loanMonths - 1)}
              suffix="개월"
              helperText="거치 기간 동안은 원금을 상환하지 않고 이자만 납부합니다."
              value={String(graceMonths)}
              onChange={(e) =>
                setGraceMonths(
                  e.target.value === '' ? 0 : Math.floor(Number(e.target.value)),
                )
              }
            />
          </section>

          {/* 대출 결과 */}
          <section className="calc-panel" aria-label="대출 상환 결과">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">상환 요약 및 월별 스케줄</h2>
            </div>

            {!loanResult.valid ? (
              <InlineCallout variant="danger" title="입력값을 확인해주세요">
                <ul className="calc-source-list">
                  {loanResult.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </InlineCallout>
            ) : (
              <>
                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">첫 달 상환액</span>
                    <span className="calc-kpi-value">
                      {loanResult.firstMonthPayment.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      마지막 회차 {loanResult.lastMonthPayment.toLocaleString('ko-KR')}원
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">총 대출 이자</span>
                    <span className="calc-kpi-value">
                      {loanResult.totalInterest.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      이율 연 {loanRate}%
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">총 상환 금액</span>
                    <span className="calc-kpi-value">
                      {loanResult.totalPayment.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      원금 {loanResult.principalWon.toLocaleString('ko-KR')}원
                    </span>
                  </div>
                </div>

                <div className="calc-ratio-wrap">
                  <div className="calc-ratio-bar" aria-hidden="true">
                    <div
                      className="calc-ratio-seg-primary"
                      style={{ width: `${loanPrincipalRatio}%` }}
                    />
                    <div
                      className="calc-ratio-seg-secondary"
                      style={{ width: `${loanInterestRatio}%` }}
                    />
                  </div>
                  <div className="calc-ratio-legend">
                    <span className="calc-legend-item">
                      <span
                        className="calc-legend-dot"
                        style={{ backgroundColor: 'var(--color-action-primary)' }}
                      />
                      대출 원금 {loanPrincipalRatio.toFixed(1)}%
                    </span>
                    <span className="calc-legend-item">
                      <span
                        className="calc-legend-dot"
                        style={{ backgroundColor: 'var(--color-status-warning)' }}
                      />
                      총 이자 {loanInterestRatio.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="calc-table-wrap calc-table-scroll">
                  <table className="calc-table">
                    <thead>
                      <tr>
                        <th>회차</th>
                        <th className="num">납입원리금</th>
                        <th className="num">납입원금</th>
                        <th className="num">대출이자</th>
                        <th className="num">잔여원금</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSchedule.map((row) => (
                        <tr key={row.month}>
                          <td>
                            {row.month}회차{row.isGracePeriod ? ' (거치)' : ''}
                          </td>
                          <td className="num">
                            {row.payment.toLocaleString('ko-KR')}원
                          </td>
                          <td className="num">
                            {row.principalPayment.toLocaleString('ko-KR')}원
                          </td>
                          <td className="num">
                            {row.interestPayment.toLocaleString('ko-KR')}원
                          </td>
                          <td className="num">
                            {row.remainingPrincipal.toLocaleString('ko-KR')}원
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {loanResult.schedule.length > 36 && (
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowAllSchedule((prev) => !prev)}
                    >
                      {showAllSchedule
                        ? '초기 24회차만 보기'
                        : `전체 ${loanResult.schedule.length}회차 모두 보기`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="calc-two-col">
          {/* 예·적금 입력 */}
          <section className="calc-panel" aria-label="예적금 조건 입력">
            <h2 className="calc-panel-title">예·적금 가입 조건</h2>

            <SegmentedControl
              ariaLabel="상품 유형 선택"
              value={savingsProduct}
              onChange={(val) =>
                handleSavingsProductChange(val as SavingsProductType)
              }
              options={[
                { value: 'fixed-deposit', label: '정기예금 (목돈 거치)' },
                { value: 'installment-savings', label: '정기적금 (매월 납입)' },
              ]}
            />

            <TextInput
              label={
                savingsProduct === 'fixed-deposit'
                  ? '예치 원금'
                  : '월 적립 금액'
              }
              type="number"
              min={1}
              step={100000}
              suffix="원"
              value={String(savingsAmount)}
              onChange={(e) =>
                setSavingsAmount(
                  e.target.value === '' ? 0 : Number(e.target.value),
                )
              }
            />

            <div className="calc-form-grid-2">
              <TextInput
                label="연 이자율"
                type="number"
                min={0}
                max={100}
                step={0.1}
                suffix="%"
                value={String(savingsRate)}
                onChange={(e) =>
                  setSavingsRate(
                    e.target.value === '' ? 0 : Number(e.target.value),
                  )
                }
              />
              <TextInput
                label="가입 기간"
                type="number"
                min={1}
                max={600}
                suffix="개월"
                value={String(savingsMonths)}
                onChange={(e) =>
                  setSavingsMonths(
                    e.target.value === ''
                      ? 1
                      : Math.floor(Number(e.target.value)),
                  )
                }
              />
            </div>

            <div>
              <span
                className="calc-field-label"
                style={{ display: 'block', marginBottom: '6px' }}
              >
                이자 계산 방식
              </span>
              <SegmentedControl
                ariaLabel="이자 계산 방식"
                size="sm"
                value={interestType}
                onChange={(val) => setInterestType(val as SavingsInterestType)}
                options={[
                  { value: 'simple', label: '단리' },
                  { value: 'compound', label: '월복리' },
                ]}
              />
            </div>

            <div>
              <span
                className="calc-field-label"
                style={{ display: 'block', marginBottom: '6px' }}
              >
                이자 과세 구분
              </span>
              <SegmentedControl
                ariaLabel="이자 과세 구분"
                size="sm"
                value={taxType}
                onChange={(val) => setTaxType(val as SavingsTaxType)}
                options={[
                  { value: 'general', label: '일반과세 (15.4%)' },
                  { value: 'tax-preferential', label: '세금우대 (9.5%)' },
                  { value: 'tax-exempt', label: '비과세 (0%)' },
                ]}
              />
            </div>
          </section>

          {/* 예·적금 결과 */}
          <section className="calc-panel" aria-label="예적금 만기 수령 결과">
            <h2 className="calc-panel-title">예상 만기 수령 내역</h2>

            {!savingsResult.valid ? (
              <InlineCallout variant="danger" title="입력값을 확인해주세요">
                <ul className="calc-source-list">
                  {savingsResult.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </InlineCallout>
            ) : (
              <>
                <div className="calc-kpi-grid">
                  <div className="calc-kpi-card is-highlight">
                    <span className="calc-kpi-label">세후 만기 수령액</span>
                    <span className="calc-kpi-value">
                      {savingsResult.maturityAmount.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      세후 이자 +{savingsResult.netInterest.toLocaleString('ko-KR')}원
                    </span>
                  </div>
                  <div className="calc-kpi-card">
                    <span className="calc-kpi-label">총 납입 원금</span>
                    <span className="calc-kpi-value">
                      {savingsResult.totalPrincipal.toLocaleString('ko-KR')}원
                    </span>
                    <span className="calc-kpi-sub">
                      {savingsMonths}개월 기준
                    </span>
                  </div>
                </div>

                <div className="calc-table-wrap">
                  <table className="calc-table">
                    <thead>
                      <tr>
                        <th>항목</th>
                        <th className="num">금액</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>원금 합계</td>
                        <td className="num">
                          {savingsResult.totalPrincipal.toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>세전 이자 ({interestType === 'simple' ? '단리' : '월복리'})</td>
                        <td className="num">
                          {savingsResult.grossInterest.toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>이자소득세 ({savingsResult.taxRatePercent}%)</td>
                        <td className="num calc-num-negative">
                          -{savingsResult.taxAmount.toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr>
                        <td>세후 이자</td>
                        <td className="num calc-num-positive">
                          +{savingsResult.netInterest.toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                      <tr className="is-total">
                        <td>만기 실수령액</td>
                        <td className="num">
                          {savingsResult.maturityAmount.toLocaleString('ko-KR')}원
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default LoanToolPage;
