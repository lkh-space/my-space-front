import React, { useEffect, useState } from 'react';
import {
  addMonthsToIsoDate,
  validateRenewalDate,
  type ScheduleItem,
} from '../../entities/schedule';
import {
  Button,
  InlineCallout,
  ModalDialog,
  TextInput,
} from '../../shared/ui';

export interface ScheduleRenewalModalProps {
  isOpen: boolean;
  item: ScheduleItem | null;
  isSubmitting: boolean;
  submitError: string | null;
  isVersionConflict: boolean;
  conflictLatestItem?: ScheduleItem | null;
  onSyncLatestItem?: (latest: ScheduleItem) => void;
  onSyncLatest?: () => void;
  onClose: () => void;
  onConfirm: (item: ScheduleItem, newDate: string) => Promise<void>;
}

export const ScheduleRenewalModal: React.FC<ScheduleRenewalModalProps> = ({
  isOpen,
  item,
  isSubmitting,
  submitError,
  isVersionConflict,
  conflictLatestItem = null,
  onSyncLatestItem,
  onSyncLatest,
  onClose,
  onConfirm,
}) => {
  const [newDate, setNewDate] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const currentBaseDate = item?.definition.baseDate ?? '';

  useEffect(() => {
    if (!isOpen || !item) {
      return;
    }
    setValidationError(null);
    setNewDate(addMonthsToIsoDate(item.definition.baseDate, 12));
  }, [isOpen, item]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!item) {
      return;
    }

    const err = validateRenewalDate(item.definition.baseDate, newDate);
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    await onConfirm(item, newDate);
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title="고정 만료일 갱신 완료"
      description="실제 인증서·계약 갱신을 마친 뒤 새 만료일을 입력하면 다음 주기 알림 일정이 재계산됩니다."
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
            form="schedule-renewal-form"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
          >
            갱신 확정
          </Button>
        </div>
      }
    >
      <form
        id="schedule-renewal-form"
        className="schedule-form-grid"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        {item && (
          <div className="schedule-renewal-current">
            <div>
              항목: <strong>{item.definition.title}</strong>
            </div>
            <div>
              현재 만료일: <strong>{currentBaseDate}</strong> (v{item.version})
            </div>
          </div>
        )}

        <div className="schedule-form-field">
          <span className="schedule-form-label">빠른 연장 프리셋</span>
          <div className="schedule-renewal-presets">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewDate(addMonthsToIsoDate(currentBaseDate, 3));
                setValidationError(null);
              }}
            >
              +3개월
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewDate(addMonthsToIsoDate(currentBaseDate, 6));
                setValidationError(null);
              }}
            >
              +6개월
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewDate(addMonthsToIsoDate(currentBaseDate, 12));
                setValidationError(null);
              }}
            >
              +1년
            </Button>
          </div>
        </div>

        <TextInput
          label="새 만료일"
          type="date"
          required
          value={newDate}
          onChange={(e) => {
            const val = e.target.value;
            setNewDate(val);
            if (currentBaseDate) {
              setValidationError(validateRenewalDate(currentBaseDate, val));
            }
          }}
          helperText="기존 만료일보다 이후 날짜만 등록할 수 있습니다."
          errorMessage={validationError ?? undefined}
        />

        {submitError && (
          <InlineCallout
            variant="danger"
            title={isVersionConflict ? '동시 수정 충돌 (버전 불일치)' : '갱신 실패'}
            action={
              isVersionConflict ? (
                conflictLatestItem ? (
                  <div className="schedule-modal-footer-actions">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => {
                        const err = validateRenewalDate(
                          conflictLatestItem.definition.baseDate,
                          newDate,
                        );
                        if (err) {
                          setValidationError(err);
                          return;
                        }
                        setValidationError(null);
                        void onConfirm(conflictLatestItem, newDate);
                      }}
                    >
                      {`입력한 날짜로 최신 버전(v${conflictLatestItem.version}) 재확정`}
                    </Button>
                    {onSyncLatestItem && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={() => onSyncLatestItem(conflictLatestItem)}
                      >
                        서버 최신값으로 동기화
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
                  서버 최신 만료일 (v{conflictLatestItem.version}):
                </strong>{' '}
                {conflictLatestItem.definition.baseDate}
              </div>
            )}
          </InlineCallout>
        )}
      </form>
    </ModalDialog>
  );
};

export default ScheduleRenewalModal;
