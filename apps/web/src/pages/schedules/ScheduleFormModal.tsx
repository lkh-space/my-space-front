import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  calculateMonthlyEquivalentKrw,
  computeScheduleDerivedState,
  formatCycleLabel,
  formatDaysDifference,
  formatKrw,
  getTodayIsoDate,
  parseDaysBeforeInput,
  parseIsoDateParts,
  type BillingCycleUnit,
  type ScheduleItem,
  type SchedulePatch,
  type ScheduleType,
  type ScheduleWrite,
} from '../../entities/schedule';
import {
  Button,
  Checkbox,
  InlineCallout,
  ModalDialog,
  SegmentedControl,
  StatusBadge,
  TextInput,
} from '../../shared/ui';

export interface ScheduleFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialType: ScheduleType;
  editingItem?: ScheduleItem | null;
  isSubmitting: boolean;
  submitError: string | null;
  isVersionConflict: boolean;
  conflictLatestItem?: ScheduleItem | null;
  onApplyLatestVersion?: (latest: ScheduleItem) => void;
  onSyncLatest?: () => void;
  onClose: () => void;
  onCreate: (payload: ScheduleWrite) => Promise<void>;
  onUpdate: (id: string, patch: SchedulePatch) => Promise<void>;
}

const CATEGORY_PRESETS: Record<ScheduleType, string[]> = {
  RECURRING_PAYMENT: ['클라우드/인프라', 'SaaS', 'OTT/미디어', '도메인'],
  EXPIRATION: ['인증서/도메인', '자격증/면허', '보안/API 키', '계약'],
  SINGLE_DATE: ['기념일', '마일스톤', '세금/신고', '개인 일정'],
};

function getScheduleTypeLabel(type: ScheduleType): string {
  switch (type) {
    case 'RECURRING_PAYMENT':
      return '정기 결제';
    case 'EXPIRATION':
      return '고정 만료';
    case 'SINGLE_DATE':
      return '기념일·D-day';
  }
}

export const ScheduleFormModal: React.FC<ScheduleFormModalProps> = ({
  isOpen,
  mode,
  initialType,
  editingItem,
  isSubmitting,
  submitError,
  isVersionConflict,
  conflictLatestItem = null,
  onApplyLatestVersion,
  onSyncLatest,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const cycleUnitSelectId = useId();
  const [scheduleType, setScheduleType] = useState<ScheduleType>(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [baseDate, setBaseDate] = useState(() => getTodayIsoDate());
  const [daysBeforeText, setDaysBeforeText] = useState('30, 7, 1');
  const [isActive, setIsActive] = useState(true);
  const [amountKrwText, setAmountKrwText] = useState('9900');
  const [cycleUnit, setCycleUnit] = useState<BillingCycleUnit>('MONTH');
  const [cycleIntervalText, setCycleIntervalText] = useState('1');
  const [annualRepeat, setAnnualRepeat] = useState(false);

  const [titleError, setTitleError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [baseDateError, setBaseDateError] = useState<string | null>(null);
  const [daysBeforeError, setDaysBeforeError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setTitleError(null);
    setCategoryError(null);
    setBaseDateError(null);
    setDaysBeforeError(null);
    setAmountError(null);

    if (mode === 'edit' && editingItem) {
      const def = editingItem.definition;
      setScheduleType(def.scheduleType);
      setTitle(def.title);
      setCategory(def.category);
      setBaseDate(def.baseDate);
      setDaysBeforeText(
        def.daysBefore.length > 0 ? def.daysBefore.join(', ') : '',
      );
      setIsActive(def.isActive);

      if (def.scheduleType === 'RECURRING_PAYMENT') {
        setAmountKrwText(String(def.amountKrw));
        setCycleUnit(def.cycleUnit);
        setCycleIntervalText(String(def.cycleInterval));
        setAnnualRepeat(false);
      } else if (def.scheduleType === 'SINGLE_DATE') {
        setAnnualRepeat(def.annualRepeat);
      }
      return;
    }

    setScheduleType(initialType);
    setTitle('');
    setCategory(CATEGORY_PRESETS[initialType][0] ?? '기타');
    setBaseDate(getTodayIsoDate());
    setDaysBeforeText(
      initialType === 'RECURRING_PAYMENT'
        ? '3, 1'
        : initialType === 'EXPIRATION'
          ? '30, 7, 1'
          : '7, 0',
    );
    setIsActive(true);
    setAmountKrwText('9900');
    setCycleUnit('MONTH');
    setCycleIntervalText('1');
    setAnnualRepeat(initialType === 'SINGLE_DATE');
  }, [isOpen, mode, initialType, editingItem]);

  const parsedInterval = useMemo(() => {
    if (cycleUnit !== 'MONTH') {
      return 1;
    }
    const raw = Number(cycleIntervalText);
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  }, [cycleUnit, cycleIntervalText]);

  const parsedAmount = useMemo(() => {
    const raw = Number(amountKrwText);
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }, [amountKrwText]);

  const livePreview = useMemo(() => {
    if (!parseIsoDateParts(baseDate)) {
      return null;
    }
    const daysParsed = parseDaysBeforeInput(daysBeforeText);
    const common = {
      title: title.trim() || '미리보기',
      category: category.trim() || '기타',
      baseDate,
      daysBefore: daysParsed.values,
      isActive,
    };

    if (scheduleType === 'RECURRING_PAYMENT') {
      return computeScheduleDerivedState({
        ...common,
        scheduleType: 'RECURRING_PAYMENT',
        amountKrw: parsedAmount,
        cycleUnit,
        cycleInterval: parsedInterval,
      });
    }
    if (scheduleType === 'EXPIRATION') {
      return computeScheduleDerivedState({
        ...common,
        scheduleType: 'EXPIRATION',
      });
    }
    return computeScheduleDerivedState({
      ...common,
      scheduleType: 'SINGLE_DATE',
      annualRepeat,
    });
  }, [
    scheduleType,
    title,
    category,
    baseDate,
    daysBeforeText,
    isActive,
    parsedAmount,
    cycleUnit,
    parsedInterval,
    annualRepeat,
  ]);

  const isExpirationBaseLocked =
    mode === 'edit' && scheduleType === 'EXPIRATION';

  const validateAndBuildInputs = (): {
    trimmedTitle: string;
    trimmedCategory: string;
    daysValues: number[];
  } | null => {
    const trimmedTitle = title.trim();
    const trimmedCategory = category.trim();
    const daysParsed = parseDaysBeforeInput(daysBeforeText);

    let hasError = false;
    if (!trimmedTitle) {
      setTitleError('일정 제목을 입력해 주세요.');
      hasError = true;
    } else {
      setTitleError(null);
    }

    if (!trimmedCategory) {
      setCategoryError('카테고리를 입력해 주세요.');
      hasError = true;
    } else {
      setCategoryError(null);
    }

    if (!parseIsoDateParts(baseDate)) {
      setBaseDateError('올바른 기준일(YYYY-MM-DD)을 선택해 주세요.');
      hasError = true;
    } else {
      setBaseDateError(null);
    }

    if (daysParsed.error) {
      setDaysBeforeError(daysParsed.error);
      hasError = true;
    } else {
      setDaysBeforeError(null);
    }

    if (scheduleType === 'RECURRING_PAYMENT') {
      const amountVal = Number(amountKrwText);
      if (
        amountKrwText.trim() === '' ||
        !Number.isFinite(amountVal) ||
        amountVal < 0
      ) {
        setAmountError('0원 이상의 결제 금액을 입력해 주세요.');
        hasError = true;
      } else {
        setAmountError(null);
      }
    } else {
      setAmountError(null);
    }

    if (hasError) {
      return null;
    }
    return { trimmedTitle, trimmedCategory, daysValues: daysParsed.values };
  };

  const buildEditPatch = (
    expectedVersion: number,
    validated: {
      trimmedTitle: string;
      trimmedCategory: string;
      daysValues: number[];
    },
  ): SchedulePatch => {
    const patch: SchedulePatch = {
      expectedVersion,
      title: validated.trimmedTitle,
      category: validated.trimmedCategory,
      daysBefore: validated.daysValues,
      isActive,
    };

    if (scheduleType === 'RECURRING_PAYMENT') {
      patch.amountKrw = parsedAmount;
      patch.cycleUnit = cycleUnit;
      patch.cycleInterval = parsedInterval;
      patch.baseDate = baseDate;
    } else if (scheduleType === 'SINGLE_DATE') {
      patch.baseDate = baseDate;
      patch.annualRepeat = annualRepeat;
    }

    return patch;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const validated = validateAndBuildInputs();
    if (!validated) {
      return;
    }

    if (mode === 'create') {
      const common = {
        title: validated.trimmedTitle,
        category: validated.trimmedCategory,
        baseDate,
        daysBefore: validated.daysValues,
        isActive,
      };

      if (scheduleType === 'RECURRING_PAYMENT') {
        await onCreate({
          ...common,
          scheduleType: 'RECURRING_PAYMENT',
          amountKrw: parsedAmount,
          cycleUnit,
          cycleInterval: parsedInterval,
        });
      } else if (scheduleType === 'EXPIRATION') {
        await onCreate({
          ...common,
          scheduleType: 'EXPIRATION',
        });
      } else {
        await onCreate({
          ...common,
          scheduleType: 'SINGLE_DATE',
          annualRepeat,
        });
      }
      return;
    }

    if (editingItem) {
      await onUpdate(
        editingItem.id,
        buildEditPatch(editingItem.version, validated),
      );
    }
  };

  const handleRetryWithLatestVersion = async (latestVersion: number) => {
    if (!editingItem) {
      return;
    }
    const validated = validateAndBuildInputs();
    if (!validated) {
      return;
    }
    await onUpdate(editingItem.id, buildEditPatch(latestVersion, validated));
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={mode === 'create' ? '새 일정·구독 등록' : '일정·구독 수정'}
      description="정기 결제, 고정 만료 또는 기념일·D-day 항목의 알림 조건과 일정을 설정합니다."
      footer={
        <div className="schedule-modal-footer-actions">
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={isSubmitting}
          >
            취소
          </Button>
          <Button
            type="submit"
            form="schedule-form-element"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
          >
            {mode === 'create' ? '등록하기' : '변경사항 저장'}
          </Button>
        </div>
      }
    >
      <form
        id="schedule-form-element"
        className="schedule-form-grid"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        {mode === 'create' ? (
          <div className="schedule-form-field">
            <span className="schedule-form-label">일정 유형</span>
            <SegmentedControl<ScheduleType>
              ariaLabel="일정 유형 선택"
              size="sm"
              value={scheduleType}
              onChange={(nextType) => {
                setScheduleType(nextType);
                setCategory(CATEGORY_PRESETS[nextType][0] ?? '기타');
              }}
              options={[
                { value: 'RECURRING_PAYMENT', label: '정기 결제' },
                { value: 'EXPIRATION', label: '고정 만료' },
                { value: 'SINGLE_DATE', label: '기념일·D-day' },
              ]}
            />
          </div>
        ) : (
          <div className="schedule-form-field">
            <span className="schedule-form-label">일정 유형 (변경 불가)</span>
            <div>
              <StatusBadge variant="info" icon="lock">
                {getScheduleTypeLabel(scheduleType)}
              </StatusBadge>
            </div>
          </div>
        )}

        <TextInput
          label="제목"
          required
          placeholder="예: Cloudflare Pro, 도메인 SSL 인증서"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          errorMessage={titleError ?? undefined}
        />

        <div className="schedule-form-field">
          <TextInput
            label="카테고리"
            required
            placeholder="예: 클라우드/인프라"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            errorMessage={categoryError ?? undefined}
          />
          <div className="schedule-form-chips" aria-label="추천 카테고리">
            {CATEGORY_PRESETS[scheduleType].map((preset) => (
              <button
                key={preset}
                type="button"
                className="schedule-form-chip-btn"
                onClick={() => setCategory(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="schedule-form-row">
          <TextInput
            label={
              scheduleType === 'RECURRING_PAYMENT'
                ? '기준 결제일'
                : scheduleType === 'EXPIRATION'
                  ? '만료일'
                  : '기준 날짜'
            }
            type="date"
            required
            value={baseDate}
            disabled={isExpirationBaseLocked}
            onChange={(e) => setBaseDate(e.target.value)}
            helperText={
              isExpirationBaseLocked
                ? "만료일 연장은 목록 카드의 '갱신 완료' 버튼을 사용하세요."
                : scheduleType === 'RECURRING_PAYMENT'
                  ? '31일 등 말일 등록 시 짧은 달에도 원 결제일이 유지됩니다.'
                  : undefined
            }
            errorMessage={baseDateError ?? undefined}
          />

          <TextInput
            label="사전 알림 (일 전)"
            placeholder="예: 30, 7, 1"
            value={daysBeforeText}
            onChange={(e) => setDaysBeforeText(e.target.value)}
            helperText="쉼표(,)로 구분하여 입력 (0은 당일 알림)"
            errorMessage={daysBeforeError ?? undefined}
          />
        </div>

        {scheduleType === 'RECURRING_PAYMENT' && (
          <div className="schedule-form-row">
            <TextInput
              label="결제 금액 (원)"
              type="number"
              min={0}
              step={100}
              value={amountKrwText}
              onChange={(e) => setAmountKrwText(e.target.value)}
              suffix="원"
              errorMessage={amountError ?? undefined}
            />

            <div className="schedule-form-row">
              <div className="schedule-form-field">
                <label htmlFor={cycleUnitSelectId} className="schedule-form-label">
                  결제 주기 단위
                </label>
                <select
                  id={cycleUnitSelectId}
                  className="schedule-form-select"
                  value={cycleUnit}
                  onChange={(e) => {
                    const next = e.target.value as BillingCycleUnit;
                    setCycleUnit(next);
                    if (next !== 'MONTH') {
                      setCycleIntervalText('1');
                    }
                  }}
                >
                  <option value="MONTH">개월 단위</option>
                  <option value="YEAR">매년 (1년)</option>
                  <option value="WEEK">매주 (1주)</option>
                </select>
              </div>

              <TextInput
                label="주기 간격"
                type="number"
                min={1}
                max={24}
                value={cycleUnit === 'MONTH' ? cycleIntervalText : '1'}
                disabled={cycleUnit !== 'MONTH'}
                onChange={(e) => setCycleIntervalText(e.target.value)}
                helperText={
                  cycleUnit === 'MONTH'
                    ? '예: 분기 결제는 3 입력'
                    : '주/년 단위는 간격 1 고정'
                }
              />
            </div>
          </div>
        )}

        {scheduleType === 'SINGLE_DATE' && (
          <Checkbox
            label="매년 반복"
            description="2월 29일 등록 시 평년에는 자동으로 2월 28일로 계산됩니다."
            checked={annualRepeat}
            onChange={(e) => setAnnualRepeat(e.target.checked)}
          />
        )}

        <Checkbox
          label="일정·알림 활성화"
          description="비활성화(일시중지)하면 월 구독 합계 및 알림 발송에서 제외됩니다."
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
        />

        {livePreview && (
          <div className="schedule-preview-box" aria-live="polite">
            <div>
              예정일 미리보기:{' '}
              <span className="schedule-preview-strong">
                {livePreview.targetDate} (
                {formatDaysDifference(livePreview.daysDifference)})
              </span>
            </div>
            {scheduleType === 'RECURRING_PAYMENT' && (
              <div>
                주기:{' '}
                <span className="schedule-preview-strong">
                  {formatCycleLabel(cycleUnit, parsedInterval)} ·{' '}
                  {formatKrw(parsedAmount)}
                </span>{' '}
                (월 환산{' '}
                {formatKrw(
                  calculateMonthlyEquivalentKrw(
                    parsedAmount,
                    cycleUnit,
                    parsedInterval,
                  ),
                )}
                )
              </div>
            )}
            {livePreview.isMonthEndClamped && (
              <div>
                안내: 이번 주기 달에는 기준 일자가 없어 말일로 자동 보정되었습니다.
              </div>
            )}
            {livePreview.isLeapYearAdjusted && (
              <div>
                안내: 평년 2월 29일 보정에 따라 2월 28일로 계산됩니다.
              </div>
            )}
          </div>
        )}

        {submitError && (
          <InlineCallout
            variant="danger"
            title={isVersionConflict ? '동시 수정 충돌 (버전 불일치)' : '저장 실패'}
            action={
              isVersionConflict ? (
                conflictLatestItem ? (
                  <div className="schedule-modal-footer-actions">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() =>
                        void handleRetryWithLatestVersion(
                          conflictLatestItem.version,
                        )
                      }
                    >
                      {`내 편집값으로 최신 버전(v${conflictLatestItem.version})에 재저장`}
                    </Button>
                    {onApplyLatestVersion && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={() => onApplyLatestVersion(conflictLatestItem)}
                      >
                        서버 최신값 불러오기
                      </Button>
                    )}
                  </div>
                ) : onSyncLatest ? (
                  <Button variant="secondary" size="sm" onClick={onSyncLatest}>
                    최신 목록 다시 불러오기
                  </Button>
                ) : undefined
              ) : undefined
            }
          >
            <div>{submitError}</div>
            {isVersionConflict && conflictLatestItem && (
              <div style={{ marginTop: 6 }}>
                <strong>
                  서버 최신 상태 (v{conflictLatestItem.version}):
                </strong>{' '}
                제목 &quot;{conflictLatestItem.definition.title}&quot; · 기준일{' '}
                {conflictLatestItem.definition.baseDate}
                {conflictLatestItem.definition.scheduleType ===
                  'RECURRING_PAYMENT' &&
                  ` · ${formatKrw(conflictLatestItem.definition.amountKrw)}`}
              </div>
            )}
          </InlineCallout>
        )}
      </form>
    </ModalDialog>
  );
};

export default ScheduleFormModal;
