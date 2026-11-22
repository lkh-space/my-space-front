import React, { useEffect, useState } from 'react';
import {
  validateFilterRuleInput,
  type FilterRule,
  type FilterRuleType,
  type FilterRuleWrite,
} from '../../entities/feed';
import {
  Button,
  Checkbox,
  InlineCallout,
  ModalDialog,
  SegmentedControl,
  StatusBadge,
  TextInput,
} from '../../shared/ui';

export interface KeywordFilterModalProps {
  isOpen: boolean;
  rules: FilterRule[];
  isBusy: boolean;
  onClose: () => void;
  onCreateRule: (input: FilterRuleWrite) => Promise<void>;
  onUpdateRule: (id: string, input: FilterRuleWrite) => Promise<void>;
  onDeleteRule: (id: string, keyword: string) => Promise<void>;
}

/**
 * SCR-020 키워드 필터 설정 팝업 (`?modal=keyword-filter`)
 * - DSN-004 명세에 따라 기본 설정, 규칙 추가/수정, 키워드 삭제 후 상태 안내를 동일 팝업에서 처리합니다.
 */
export const KeywordFilterModal: React.FC<KeywordFilterModalProps> = ({
  isOpen,
  rules,
  isBusy,
  onClose,
  onCreateRule,
  onUpdateRule,
  onDeleteRule,
}) => {
  const [keyword, setKeyword] = useState('');
  const [ruleType, setRuleType] = useState<FilterRuleType>('INCLUDE');
  const [weightText, setWeightText] = useState('5');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [pendingRuleId, setPendingRuleId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setKeyword('');
    setRuleType('INCLUDE');
    setWeightText('5');
    setIsActive(true);
    setFormError(null);
    setActionNotice(null);
    setPendingRuleId(null);
  }, [isOpen]);

  const handleAddSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const numericWeight =
      ruleType === 'EXCLUDE' ? 0 : Number(weightText.trim());

    const payload: FilterRuleWrite = {
      keyword: keyword.trim(),
      ruleType,
      weight: numericWeight,
      isActive,
    };

    const validationError = validateFilterRuleInput(payload, rules);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError(null);
    setActionNotice(null);
    try {
      await onCreateRule(payload);
      setKeyword('');
      setWeightText(ruleType === 'INCLUDE' ? '5' : '0');
      setActionNotice(
        `규칙 '${payload.keyword}'(${payload.ruleType === 'INCLUDE' ? '관심' : '제외'})을(를) 추가하고 피드 우선순위를 재평가했습니다.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '키워드 규칙을 추가하지 못했습니다.',
      );
    }
  };

  const handleToggleRuleActive = async (rule: FilterRule) => {
    setPendingRuleId(rule.id);
    setFormError(null);
    try {
      await onUpdateRule(rule.id, {
        keyword: rule.keyword,
        ruleType: rule.ruleType,
        weight: rule.ruleType === 'EXCLUDE' ? 0 : rule.weight,
        isActive: !rule.isActive,
      });
      setActionNotice(
        `'${rule.keyword}' 규칙을 ${!rule.isActive ? '활성화' : '비활성화'}했습니다.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '규칙 상태를 변경하지 못했습니다.',
      );
    } finally {
      setPendingRuleId(null);
    }
  };

  const handleWeightDelta = async (rule: FilterRule, delta: number) => {
    if (rule.ruleType !== 'INCLUDE') {
      return;
    }
    const nextWeight = Math.min(10, Math.max(1, rule.weight + delta));
    if (nextWeight === rule.weight) {
      return;
    }
    setPendingRuleId(rule.id);
    setFormError(null);
    try {
      await onUpdateRule(rule.id, {
        keyword: rule.keyword,
        ruleType: 'INCLUDE',
        weight: nextWeight,
        isActive: rule.isActive,
      });
      setActionNotice(
        `'${rule.keyword}' 가중치를 ${nextWeight}로 조정했습니다.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '가중치를 수정하지 못했습니다.',
      );
    } finally {
      setPendingRuleId(null);
    }
  };

  const handleRemoveRule = async (rule: FilterRule) => {
    setPendingRuleId(rule.id);
    setFormError(null);
    try {
      await onDeleteRule(rule.id, rule.keyword);
      setActionNotice(
        `규칙 '${rule.keyword}'을(를) 삭제하고 피드 분류를 재평가했습니다.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '키워드 규칙을 삭제하지 못했습니다.',
      );
    } finally {
      setPendingRuleId(null);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="키워드 필터 설정"
      description="관심(가중치 우선 노출) 및 제외(자동 숨김) 키워드 규칙을 관리합니다. 제외 규칙은 관심 규칙보다 항상 우선 적용됩니다."
      footer={
        <Button variant="primary" size="md" onClick={onClose}>
          저장하고 닫기
        </Button>
      }
    >
      <div className="feeds-modal-stack">
        <form
          className="feeds-modal-form"
          onSubmit={(e) => void handleAddSubmit(e)}
          noValidate
        >
          <SegmentedControl<FilterRuleType>
            ariaLabel="규칙 유형"
            size="sm"
            value={ruleType}
            onChange={(nextType) => {
              setRuleType(nextType);
              setWeightText(nextType === 'INCLUDE' ? '5' : '0');
              setFormError(null);
            }}
            options={[
              { value: 'INCLUDE', label: '관심 키워드 (우선 정렬)' },
              { value: 'EXCLUDE', label: '제외 키워드 (자동 숨김)' },
            ]}
          />

          <div className="feeds-modal-row">
            <TextInput
              label="키워드"
              placeholder="예: kubernetes, 광고"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <TextInput
              label="가중치 (1~10)"
              type="number"
              min={ruleType === 'INCLUDE' ? 1 : 0}
              max={ruleType === 'INCLUDE' ? 10 : 0}
              disabled={ruleType === 'EXCLUDE'}
              value={ruleType === 'EXCLUDE' ? '0' : weightText}
              onChange={(e) => setWeightText(e.target.value)}
              helperText={
                ruleType === 'EXCLUDE' ? '제외 규칙은 0 고정' : undefined
              }
            />
          </div>

          <div className="feeds-modal-item-actions">
            <Checkbox
              label="추가 즉시 규칙 활성화"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isBusy && pendingRuleId === null}
              disabled={isBusy}
            >
              규칙 추가
            </Button>
          </div>
        </form>

        {formError && (
          <InlineCallout variant="danger" title="규칙 처리 오류">
            {formError}
          </InlineCallout>
        )}

        {actionNotice && (
          <InlineCallout variant="info" title="필터 설정 변경 반영">
            {actionNotice}
          </InlineCallout>
        )}

        {rules.length === 0 ? (
          <InlineCallout variant="info" title="등록된 키워드 규칙 없음">
            위 입력란에서 관심 키워드 또는 제외 키워드를 추가하면 수집된 아티클이 즉시 재분류됩니다.
          </InlineCallout>
        ) : (
          <ul className="feeds-modal-list" aria-label="등록된 키워드 규칙 목록">
            {rules.map((rule) => {
              const isItemBusy = isBusy && pendingRuleId === rule.id;
              return (
                <li key={rule.id} className="feeds-modal-list-item">
                  <div className="feeds-modal-item-info">
                    <div className="feed-item-badge-group">
                      <StatusBadge
                        variant={
                          rule.ruleType === 'EXCLUDE' ? 'warning' : 'info'
                        }
                        icon={
                          rule.ruleType === 'EXCLUDE' ? 'block' : 'star'
                        }
                      >
                        {rule.ruleType === 'EXCLUDE'
                          ? '제외'
                          : `관심 · 가중치 ${rule.weight}`}
                      </StatusBadge>
                      {!rule.isActive && (
                        <StatusBadge variant="neutral" icon="pause_circle">
                          비활성
                        </StatusBadge>
                      )}
                    </div>
                    <strong className="feeds-modal-item-title">
                      {rule.keyword}
                    </strong>
                  </div>

                  <div className="feeds-modal-item-actions">
                    {rule.ruleType === 'INCLUDE' && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${rule.keyword} 가중치 감소`}
                          disabled={isBusy || rule.weight <= 1}
                          onClick={() => void handleWeightDelta(rule, -1)}
                        >
                          -1
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${rule.keyword} 가중치 증가`}
                          disabled={isBusy || rule.weight >= 10}
                          onClick={() => void handleWeightDelta(rule, 1)}
                        >
                          +1
                        </Button>
                      </>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      isLoading={isItemBusy}
                      onClick={() => void handleToggleRuleActive(rule)}
                    >
                      {rule.isActive ? '비활성화' : '활성화'}
                    </Button>
                    <Button
                      variant="dangerGhost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleRemoveRule(rule)}
                    >
                      삭제
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalDialog>
  );
};

export default KeywordFilterModal;
