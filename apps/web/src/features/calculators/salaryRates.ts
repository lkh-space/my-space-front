/**
 * @fileoverview 연도별 한국 4대 보험 요율 및 기준소득월액 상·하한 설정 데이터 (SCR-063, FN-021).
 * 2026년 최신 요율을 기본값으로 제공하며 2025년 기준과 비교 전환을 지원합니다.
 */

export type SalaryTaxYear = 2026 | 2025;

export interface SalaryRateConfig {
  year: SalaryTaxYear;
  label: string;
  /** 국민연금 근로자 부담률 */
  pensionRate: number;
  /** 국민연금 기준소득월액 하한 (원) */
  pensionLowerMonthlyWon: number;
  /** 국민연금 기준소득월액 상한 (원) */
  pensionUpperMonthlyWon: number;
  /** 건강보험 근로자 부담률 */
  healthRate: number;
  /** 건강보험 월 근로자 부담 상한액 (원, 미설정 시 null) */
  healthUpperMonthlyFeeWon: number | null;
  /** 장기요양보험 = 건강보험료 × (장기요양율 / 건강보험율) */
  longTermCareRatioToHealth: number;
  /** 보수월액 대비 장기요양보험 근로자 실효 요율 (표기용) */
  longTermCareEffectiveRate: number;
  /** 고용보험(실업급여) 근로자 부담률 */
  employmentRate: number;
  /** 지방소득세율 (근로소득세 대비 10%) */
  localIncomeTaxRate: number;
  /** 적용 요율 및 산식 출처 안내 항목 */
  sourceNotes: readonly string[];
}

export const SUPPORTED_SALARY_YEARS: readonly SalaryTaxYear[] = [2026, 2025];

export const SALARY_RATES_BY_YEAR: Record<SalaryTaxYear, SalaryRateConfig> = {
  2026: {
    year: 2026,
    label: '2026년 기준 (최신)',
    pensionRate: 0.0475,
    pensionLowerMonthlyWon: 410_000,
    pensionUpperMonthlyWon: 6_590_000,
    healthRate: 0.03595,
    healthUpperMonthlyFeeWon: 4_591_740,
    longTermCareRatioToHealth: 0.9448 / 7.19,
    longTermCareEffectiveRate: 0.004724,
    employmentRate: 0.009,
    localIncomeTaxRate: 0.1,
    sourceNotes: [
      '국민연금: 총 9.5% 중 근로자 4.75% (기준소득월액 하한 41만원 ~ 상한 659만원, 10원 미만 절사)',
      '건강보험: 총 7.19% 중 근로자 3.595% (월 근로자 상한 4,591,740원, 10원 미만 절사)',
      '장기요양보험: 건강보험료 × (0.9448% / 7.19%), 보수월액 기준 근로자 0.4724% (10원 미만 절사)',
      '고용보험(실업급여): 총 1.8% 중 근로자 0.9% (상·하한 없음, 10원 미만 절사)',
      '소득세·지방소득세: 국세청 근로소득세율 및 근로소득·인적·자녀공제 추정 모형 + 소득세의 10%',
    ],
  },
  2025: {
    year: 2025,
    label: '2025년 기준',
    pensionRate: 0.045,
    pensionLowerMonthlyWon: 400_000,
    pensionUpperMonthlyWon: 6_370_000,
    healthRate: 0.03545,
    healthUpperMonthlyFeeWon: null,
    longTermCareRatioToHealth: 0.9182 / 7.09,
    longTermCareEffectiveRate: 0.004591,
    employmentRate: 0.009,
    localIncomeTaxRate: 0.1,
    sourceNotes: [
      '국민연금: 총 9.0% 중 근로자 4.5% (기준소득월액 하한 40만원 ~ 상한 637만원, 10원 미만 절사)',
      '건강보험: 총 7.09% 중 근로자 3.545% (10원 미만 절사)',
      '장기요양보험: 건강보험료 × (0.9182% / 7.09%), 보수월액 기준 근로자 0.4591% (10원 미만 절사)',
      '고용보험(실업급여): 총 1.8% 중 근로자 0.9% (10원 미만 절사)',
      '소득세·지방소득세: 국세청 근로소득세율 및 근로소득·인적·자녀공제 추정 모형 + 소득세의 10%',
    ],
  },
};
