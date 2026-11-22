import React, { useMemo, useState } from 'react';
import {
  compareUnitPrices,
  DIMENSION_LABEL_MAP,
  UNIT_OPTIONS,
  type UnitPriceItemInput,
  type UnitType,
} from '../../../features/calculators';
import {
  Button,
  InlineCallout,
  StateView,
  StatusBadge,
  TextInput,
  useToast,
} from '../../../shared/ui';
import './calc-tools.css';

const INITIAL_ITEMS: UnitPriceItemInput[] = [
  { id: 'u-1', name: '생수 2L 6입', price: 6200, amount: 2, unit: 'l', quantity: 6 },
  {
    id: 'u-2',
    name: '생수 500ml 20입',
    price: 7500,
    amount: 500,
    unit: 'ml',
    quantity: 20,
  },
  { id: 'u-3', name: '대용량 1.5L 12입', price: 8900, amount: 1.5, unit: 'l', quantity: 12 },
];

export const UnitPriceToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<UnitPriceItemInput[]>(INITIAL_ITEMS);
  const [nextSeq, setNextSeq] = useState(4);

  // 신규 상품 추가 폼 상태
  const [draftName, setDraftName] = useState('');
  const [draftPrice, setDraftPrice] = useState('5000');
  const [draftAmount, setDraftAmount] = useState('1000');
  const [draftUnit, setDraftUnit] = useState<UnitType>('ml');
  const [draftQty, setDraftQty] = useState('1');

  const comparison = useMemo(() => compareUnitPrices(items), [items]);

  const handleUpdateItem = (
    id: string,
    patch: Partial<UnitPriceItemInput>,
  ) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const newItem: UnitPriceItemInput = {
      id: `u-${nextSeq}`,
      name: draftName.trim() || `상품 ${items.length + 1}`,
      price: Number(draftPrice) || 0,
      amount: Number(draftAmount) || 0,
      unit: draftUnit,
      quantity: Number(draftQty) || 1,
    };
    setNextSeq((prev) => prev + 1);
    setItems((prev) => [...prev, newItem]);
    setDraftName('');
    showToast({
      message: `"${newItem.name}" 상품이 비교 표에 추가되었습니다.`,
      variant: 'success',
    });
  };

  const handleReset = () => {
    setItems(INITIAL_ITEMS);
    showToast({ message: '예시 상품 목록으로 초기화했습니다.', variant: 'info' });
  };

  return (
    <div className="calc-tool-page">
      <header className="calc-tool-header">
        <div className="calc-tool-heading">
          <div className="calc-tool-title-row">
            <h1 className="calc-tool-title">단가 비교 계산기</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="calc-tool-subtitle">
            서로 다른 용량·묶음 단위를 100g · 100ml · 1개 기준으로 정규화해 실질 최저가 상품을 즉시 비교합니다.
          </p>
        </div>

        <div className="calc-tool-header-actions">
          <Button variant="secondary" size="sm" onClick={handleReset}>
            예시 불러오기
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setItems([])}>
            전체 비우기
          </Button>
        </div>
      </header>

      {/* 신규 상품 추가 폼 */}
      <section className="calc-panel" aria-label="신규 상품 추가 폼">
        <h2 className="calc-panel-title">신규 상품 추가</h2>
        <form onSubmit={handleAddItem} className="calc-form-row">
          <div className="calc-form-grow">
            <TextInput
              label="상품명"
              placeholder="예: 탄산수 350ml 24입"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </div>
          <div style={{ width: '130px' }}>
            <TextInput
              label="판매 가격"
              type="number"
              min={0}
              suffix="원"
              value={draftPrice}
              onChange={(e) => setDraftPrice(e.target.value)}
            />
          </div>
          <div style={{ width: '110px' }}>
            <TextInput
              label="단위 용량"
              type="number"
              min={0}
              step="any"
              value={draftAmount}
              onChange={(e) => setDraftAmount(e.target.value)}
            />
          </div>
          <div className="calc-select-group" style={{ width: '90px' }}>
            <label htmlFor="draft-unit" className="calc-field-label">
              단위
            </label>
            <select
              id="draft-unit"
              className="calc-select"
              value={draftUnit}
              onChange={(e) => setDraftUnit(e.target.value as UnitType)}
            >
              {UNIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ width: '100px' }}>
            <TextInput
              label="묶음 수"
              type="number"
              min={1}
              suffix="개"
              value={draftQty}
              onChange={(e) => setDraftQty(e.target.value)}
            />
          </div>
          <Button type="submit" variant="primary">
            + 상품 추가
          </Button>
        </form>
      </section>

      {/* 인라인 편집 가능 단가 비교 테이블 */}
      <section className="calc-panel" aria-label="단가 비교 결과">
        <div className="calc-panel-header">
          <h2 className="calc-panel-title">단가 비교표 ({items.length}개)</h2>
          <div className="calc-chip-row">
            {comparison.dimensionsPresent.map((dim) => (
              <StatusBadge key={dim} variant="info">
                {DIMENSION_LABEL_MAP[dim]}
              </StatusBadge>
            ))}
          </div>
        </div>

        {comparison.hasMixedDimensions && comparison.dimensionWarning && (
          <InlineCallout variant="warning" title="혼합 단위 안내">
            {comparison.dimensionWarning}
          </InlineCallout>
        )}

        {comparison.items.length === 0 ? (
          <StateView
            kind="empty"
            title="비교할 상품이 없습니다"
            description="상단 입력 폼에서 상품의 가격, 용량, 묶음 수량을 입력하고 추가해보세요."
          />
        ) : (
          <div className="calc-table-wrap">
            <table className="calc-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>상품명</th>
                  <th className="num">가격(원)</th>
                  <th className="num">용량/수량</th>
                  <th>단위</th>
                  <th className="num">묶음</th>
                  <th className="num">기준 단가</th>
                  <th className="num">최저가 대비</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {comparison.items.map((evalItem, idx) => {
                  const rawItem = items[idx];
                  if (!rawItem) return null;
                  return (
                    <tr
                      key={evalItem.id}
                      className={
                        evalItem.isCheapestInDimension ? 'is-cheapest' : undefined
                      }
                    >
                      <td>
                        {!evalItem.valid ? (
                          <StatusBadge variant="danger">오류</StatusBadge>
                        ) : evalItem.isCheapestInDimension ? (
                          <StatusBadge variant="success">1위 최저가</StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">
                            {evalItem.rankInDimension}위
                          </StatusBadge>
                        )}
                      </td>
                      <td>
                        <input
                          aria-label={`상품 ${idx + 1} 이름`}
                          className="calc-inline-input"
                          value={rawItem.name}
                          onChange={(e) =>
                            handleUpdateItem(rawItem.id, { name: e.target.value })
                          }
                        />
                      </td>
                      <td className="num">
                        <input
                          aria-label={`${rawItem.name || `상품 ${idx + 1}`} 가격`}
                          className="calc-inline-input num"
                          type="number"
                          min={0}
                          value={rawItem.price}
                          onChange={(e) =>
                            handleUpdateItem(rawItem.id, {
                              price:
                                e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="num">
                        <input
                          aria-label={`${rawItem.name || `상품 ${idx + 1}`} 용량`}
                          className="calc-inline-input num"
                          type="number"
                          min={0}
                          step="any"
                          value={rawItem.amount}
                          onChange={(e) =>
                            handleUpdateItem(rawItem.id, {
                              amount:
                                e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                        />
                      </td>
                      <td>
                        <select
                          aria-label={`${rawItem.name || `상품 ${idx + 1}`} 단위`}
                          className="calc-inline-select"
                          value={rawItem.unit}
                          onChange={(e) =>
                            handleUpdateItem(rawItem.id, {
                              unit: e.target.value as UnitType,
                            })
                          }
                        >
                          {UNIT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <input
                          aria-label={`${rawItem.name || `상품 ${idx + 1}`} 묶음 수`}
                          className="calc-inline-input num"
                          style={{ minWidth: '56px' }}
                          type="number"
                          min={1}
                          value={rawItem.quantity}
                          onChange={(e) =>
                            handleUpdateItem(rawItem.id, {
                              quantity:
                                e.target.value === '' ? 0 : Number(e.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="num">
                        {evalItem.valid ? (
                          <strong>
                            {evalItem.standardLabel}{' '}
                            {evalItem.unitPrice.toLocaleString('ko-KR', {
                              maximumFractionDigits: 1,
                            })}
                            원
                          </strong>
                        ) : (
                          <span className="calc-num-negative">
                            {evalItem.error}
                          </span>
                        )}
                      </td>
                      <td className="num">
                        {!evalItem.valid ? (
                          '-'
                        ) : evalItem.isCheapestInDimension ? (
                          <span className="calc-num-positive">기준 최저가</span>
                        ) : (
                          <span className="calc-num-negative">
                            +{evalItem.diffPercentFromCheapest}%
                          </span>
                        )}
                      </td>
                      <td>
                        <Button
                          variant="dangerGhost"
                          size="sm"
                          aria-label={`${evalItem.name} 삭제`}
                          onClick={() => handleRemoveItem(rawItem.id)}
                        >
                          삭제
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default UnitPriceToolPage;
