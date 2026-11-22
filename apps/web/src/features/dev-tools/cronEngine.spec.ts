import { describe, it, expect } from 'vitest';
import {
  buildCronFromPreset,
  getNextCronRuns,
  parseCronExpression,
} from './cronEngine';

describe('cronEngine (PRD-005 FN-016)', () => {
  it('표준 5필드 및 6필드 Cron 식을 파싱하고 한국어 자연어로 설명해야 한다', () => {
    const every15Min = parseCronExpression('*/15 * * * *');
    expect(every15Min.valid).toBe(true);
    expect(every15Min.fieldCount).toBe(5);
    expect(every15Min.descriptionKo).toContain('15분마다 실행');

    const weekdayMorning = parseCronExpression('0 9 * * 1-5');
    expect(weekdayMorning.valid).toBe(true);
    expect(weekdayMorning.descriptionKo).toContain('매주 월요일부터 금요일');
    expect(weekdayMorning.descriptionKo).toContain('오전 9시 0분에 실행');

    const sixFields = parseCronExpression('*/10 0 9 * * 1');
    expect(sixFields.valid).toBe(true);
    expect(sixFields.fieldCount).toBe(6);
    expect(sixFields.hasSeconds).toBe(true);
  });

  it('월/요일 약어 및 일요일 7->0 정규화를 지원해야 한다', () => {
    const parsed = parseCronExpression('30 14 * JAN,DEC SUN');
    expect(parsed.valid).toBe(true);
    const monField = parsed.fields.find((f) => f.name === 'month');
    const dowField = parsed.fields.find((f) => f.name === 'dayOfWeek');
    expect(Array.from(monField?.values ?? [])).toEqual([1, 12]);
    expect(Array.from(dowField?.values ?? [])).toEqual([0]);

    const sun7 = parseCronExpression('0 0 * * 7');
    expect(sun7.valid).toBe(true);
    expect(
      Array.from(
        sun7.fields.find((f) => f.name === 'dayOfWeek')?.values ?? [],
      ),
    ).toEqual([0]);
  });

  it('필드 개수 오류, 범위 초과 및 2월 31일 같은 불가능한 날짜를 정적 검증해야 한다', () => {
    const tooFew = parseCronExpression('* * *');
    expect(tooFew.valid).toBe(false);
    expect(tooFew.errorMessage).toContain('5개 또는 6개 필드');

    const outOfRange = parseCronExpression('65 * * * *');
    expect(outOfRange.valid).toBe(false);
    expect(outOfRange.errorFieldIndex).toBe(0);
    expect(outOfRange.errorMessage).toContain('허용 범위');

    const feb31 = parseCronExpression('0 0 31 2 *');
    expect(feb31.valid).toBe(false);
    expect(feb31.errorFieldIndex).toBe(2);
    expect(feb31.errorMessage).toContain('존재하지 않는 날짜');
  });

  it('KST 타임존 기준으로 다음 5회 실행 예정 시각을 정확히 계산해야 한다', () => {
    const parsed = parseCronExpression('0 9 * * *');
    const base = new Date('2026-11-22T00:00:00Z'); // 2026-11-22 09:00:00 KST -> 다음 실행은 11-23 09:00:00 KST
    const runs = getNextCronRuns(parsed, 5, 'Asia/Seoul', base);

    expect(runs).toHaveLength(5);
    expect(runs[0].formatted).toBe('2026-11-23 (월) 09:00:00 KST');
    expect(runs[1].formatted).toBe('2026-11-24 (화) 09:00:00 KST');
    expect(runs[4].formatted).toBe('2026-11-27 (금) 09:00:00 KST');
  });

  it('4종 프리셋 빌더가 표준 5필드 표현식을 생성해야 한다', () => {
    expect(
      buildCronFromPreset({ preset: 'interval-minutes', intervalMinutes: 15 }),
    ).toBe('*/15 * * * *');
    expect(
      buildCronFromPreset({ preset: 'hourly-minute', hourlyMinute: 30 }),
    ).toBe('30 * * * *');
    expect(
      buildCronFromPreset({
        preset: 'monthly-day',
        monthlyDay: 1,
        monthlyHour: 0,
        monthlyMinute: 0,
      }),
    ).toBe('0 0 1 * *');
    expect(
      buildCronFromPreset({
        preset: 'custom',
        customFields: {
          minute: '0',
          hour: '9',
          dayOfMonth: '*',
          month: '*',
          dayOfWeek: '1-5',
        },
      }),
    ).toBe('0 9 * * 1-5');
  });
});
