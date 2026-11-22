import { describe, expect, it } from 'vitest';
import { compareUnitPrices } from './unitPriceEngine';

describe('unitPriceEngine', () => {
  it('무게(kg, g)와 묶음 수량을 100g당 가격으로 환산해 최저가 1위와 할증률을 계산해야 한다', () => {
    const result = compareUnitPrices([
      { id: '1', name: 'A 상품', price: 12_000, amount: 1, unit: 'kg', quantity: 1 },
      { id: '2', name: 'B 상품', price: 10_000, amount: 500, unit: 'g', quantity: 2 },
    ]);

    expect(result.hasMixedDimensions).toBe(false);
    expect(result.items[0]?.unitPrice).toBe(1200);
    expect(result.items[0]?.rankInDimension).toBe(2);
    expect(result.items[0]?.diffPercentFromCheapest).toBe(20);

    expect(result.items[1]?.unitPrice).toBe(1000);
    expect(result.items[1]?.rankInDimension).toBe(1);
    expect(result.items[1]?.isCheapestInDimension).toBe(true);
  });

  it('서로 다른 차원(무게·부피·개수)이 섞여 있으면 경고를 표시하고 차원별 최저가를 분리 산출해야 한다', () => {
    const result = compareUnitPrices([
      { id: 'w1', name: '쌀 5kg', price: 15_000, amount: 5, unit: 'kg', quantity: 1 },
      { id: 'v1', name: '물 2L 6입', price: 6_000, amount: 2, unit: 'l', quantity: 6 },
      { id: 'c1', name: '계란 30구', price: 7_500, amount: 30, unit: 'ea', quantity: 1 },
    ]);

    expect(result.hasMixedDimensions).toBe(true);
    expect(result.dimensionWarning).toContain('서로 다른 차원');
    expect(result.dimensionsPresent).toEqual(['weight', 'volume', 'count']);
    expect(result.bestByDimension.weight).toBe('w1');
    expect(result.bestByDimension.volume).toBe('v1');
    expect(result.bestByDimension.count).toBe('c1');
    expect(result.items.every((item) => item.isCheapestInDimension)).toBe(true);
  });

  it('용량이 0이거나 음수 가격인 항목만 오류 처리하고 나머지 유효 상품은 계속 비교해야 한다', () => {
    const result = compareUnitPrices([
      { id: 'bad', name: '잘못된 상품', price: 1000, amount: 0, unit: 'g', quantity: 1 },
      { id: 'ok', name: '정상 상품', price: 5000, amount: 1000, unit: 'ml', quantity: 1 },
    ]);

    expect(result.items[0]?.valid).toBe(false);
    expect(result.items[0]?.error).toContain('0보다 커야');
    expect(result.items[1]?.valid).toBe(true);
    expect(result.items[1]?.rankInDimension).toBe(1);
  });
});
