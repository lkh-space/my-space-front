/**
 * @fileoverview 상품별 기준 단위(100g·100ml·1개) 환산 단가 비교 엔진 (SCR-065, FN-023).
 * 무게·부피·개수 차원이 혼재할 경우 차원별로 그룹화해 비교 가능 여부를 명확히 안내합니다.
 */

export type UnitType = 'g' | 'kg' | 'ml' | 'l' | 'ea';
export type UnitDimension = 'weight' | 'volume' | 'count';

export interface UnitPriceItemInput {
  id: string;
  name: string;
  price: number;
  /** 표기 용량/수량 (예: 500) */
  amount: number;
  unit: UnitType;
  /** 묶음 개수 (기본 1) */
  quantity: number;
}

export interface UnitPriceEvaluatedItem {
  id: string;
  name: string;
  price: number;
  amount: number;
  unit: UnitType;
  quantity: number;
  dimension: UnitDimension;
  standardLabel: string;
  totalStandardUnits: number;
  /** 기준 단위당 가격 (원) */
  unitPrice: number;
  /** 동일 차원 내 순위 (1위부터, 유효하지 않으면 null) */
  rankInDimension: number | null;
  isCheapestInDimension: boolean;
  /** 동일 차원 최저가 대비 할증률 (%) */
  diffPercentFromCheapest: number | null;
  valid: boolean;
  error: string | null;
}

export interface UnitPriceComparisonResult {
  items: UnitPriceEvaluatedItem[];
  dimensionsPresent: UnitDimension[];
  hasMixedDimensions: boolean;
  dimensionWarning: string | null;
  bestByDimension: Partial<Record<UnitDimension, string>>;
}

export const UNIT_OPTIONS: readonly {
  value: UnitType;
  label: string;
  dimension: UnitDimension;
  standardLabel: string;
}[] = [
  { value: 'g', label: 'g', dimension: 'weight', standardLabel: '100g당' },
  { value: 'kg', label: 'kg', dimension: 'weight', standardLabel: '100g당' },
  { value: 'ml', label: 'ml', dimension: 'volume', standardLabel: '100ml당' },
  { value: 'l', label: 'L', dimension: 'volume', standardLabel: '100ml당' },
  { value: 'ea', label: '개', dimension: 'count', standardLabel: '1개당' },
];

export const DIMENSION_LABEL_MAP: Record<UnitDimension, string> = {
  weight: '무게 (100g당)',
  volume: '부피 (100ml당)',
  count: '개수 (1개당)',
};

function getUnitMeta(unit: UnitType): {
  dimension: UnitDimension;
  standardLabel: string;
  toStandardUnits: (amount: number, quantity: number) => number;
} {
  switch (unit) {
    case 'g':
      return {
        dimension: 'weight',
        standardLabel: '100g당',
        toStandardUnits: (amount, qty) => (amount * qty) / 100,
      };
    case 'kg':
      return {
        dimension: 'weight',
        standardLabel: '100g당',
        toStandardUnits: (amount, qty) => (amount * qty * 1000) / 100,
      };
    case 'ml':
      return {
        dimension: 'volume',
        standardLabel: '100ml당',
        toStandardUnits: (amount, qty) => (amount * qty) / 100,
      };
    case 'l':
      return {
        dimension: 'volume',
        standardLabel: '100ml당',
        toStandardUnits: (amount, qty) => (amount * qty * 1000) / 100,
      };
    case 'ea':
      return {
        dimension: 'count',
        standardLabel: '1개당',
        toStandardUnits: (amount, qty) => amount * qty,
      };
  }
}

/**
 * 입력 상품 목록을 정규화해 기준 단위(100g·100ml·1개)당 가격과 차원별 순위를 계산합니다.
 */
export function compareUnitPrices(
  inputs: readonly UnitPriceItemInput[],
): UnitPriceComparisonResult {
  const evaluated: UnitPriceEvaluatedItem[] = inputs.map((item, idx) => {
    const meta = getUnitMeta(item.unit);
    const name = item.name.trim() || `상품 ${idx + 1}`;
    const quantity = item.quantity;

    let error: string | null = null;
    if (!Number.isFinite(item.price) || item.price < 0) {
      error = '가격은 0원 이상이어야 합니다.';
    } else if (!Number.isFinite(item.amount) || item.amount <= 0) {
      error = '용량·수량은 0보다 커야 합니다.';
    } else if (!Number.isFinite(quantity) || quantity <= 0) {
      error = '묶음 개수는 1 이상이어야 합니다.';
    }

    if (error) {
      return {
        id: item.id,
        name,
        price: item.price,
        amount: item.amount,
        unit: item.unit,
        quantity,
        dimension: meta.dimension,
        standardLabel: meta.standardLabel,
        totalStandardUnits: 0,
        unitPrice: 0,
        rankInDimension: null,
        isCheapestInDimension: false,
        diffPercentFromCheapest: null,
        valid: false,
        error,
      };
    }

    const totalStandardUnits = meta.toStandardUnits(item.amount, quantity);
    const unitPrice = item.price / totalStandardUnits;

    return {
      id: item.id,
      name,
      price: item.price,
      amount: item.amount,
      unit: item.unit,
      quantity,
      dimension: meta.dimension,
      standardLabel: meta.standardLabel,
      totalStandardUnits,
      unitPrice,
      rankInDimension: null,
      isCheapestInDimension: false,
      diffPercentFromCheapest: null,
      valid: true,
      error: null,
    };
  });

  const validItems = evaluated.filter((item) => item.valid);
  const dimensionsPresent = Array.from(
    new Set(validItems.map((item) => item.dimension)),
  );
  const hasMixedDimensions = dimensionsPresent.length > 1;

  const bestByDimension: Partial<Record<UnitDimension, string>> = {};

  for (const dim of dimensionsPresent) {
    const group = validItems
      .filter((item) => item.dimension === dim)
      .sort((a, b) => a.unitPrice - b.unitPrice);

    if (group.length === 0) continue;

    const cheapestPrice = group[0].unitPrice;
    bestByDimension[dim] = group[0].id;

    let currentRank = 1;
    for (let i = 0; i < group.length; i += 1) {
      const current = group[i];
      if (i > 0 && Math.abs(current.unitPrice - group[i - 1].unitPrice) > 1e-9) {
        currentRank = i + 1;
      }
      current.rankInDimension = currentRank;
      current.isCheapestInDimension = currentRank === 1;
      current.diffPercentFromCheapest =
        cheapestPrice > 0
          ? Math.round(((current.unitPrice - cheapestPrice) / cheapestPrice) * 1000) /
            10
          : 0;
    }
  }

  return {
    items: evaluated,
    dimensionsPresent,
    hasMixedDimensions,
    dimensionWarning: hasMixedDimensions
      ? '무게(g/kg)·부피(ml/L)·개수(개) 등 서로 다른 차원이 함께 입력되어 차원별로 순위를 분리 계산했습니다.'
      : null,
    bestByDimension,
  };
}
