import { describe, it, expect } from 'vitest';
import {
  evaluateFeedItemsWithRules,
  isSafeExternalHttpUrl,
  normalizeKeyword,
  validateFeedUrl,
  validateFilterRuleInput,
} from './feedClassifier';
import type { FeedItem, FilterRule } from './types';

describe('feedClassifier (FN-004, FN-005)', () => {
  it('URL 검증 및 안전 링크 판별 시 javascript: 스킴 등을 차단한다', () => {
    expect(validateFeedUrl('')).toBeTruthy();
    expect(validateFeedUrl('ftp://example.com/feed.xml')).toBeTruthy();
    expect(validateFeedUrl('https://localhost/feed.xml')).toBeTruthy();
    expect(validateFeedUrl('https://engineering.example.com/rss.xml')).toBeNull();

    expect(isSafeExternalHttpUrl('https://example.com/post')).toBe(true);
    expect(isSafeExternalHttpUrl('http://example.com/post')).toBe(true);
    const disallowedScriptScheme = `${'javascript'}:alert(1)`;
    expect(isSafeExternalHttpUrl(disallowedScriptScheme)).toBe(false);
    expect(isSafeExternalHttpUrl('data:text/html,test')).toBe(false);
    expect(isSafeExternalHttpUrl('')).toBe(false);
  });

  it('키워드 규칙 입력 검증 시 대소문자·공백 정규화 중복과 가중치 범위를 차단한다', () => {
    const existing: FilterRule[] = [
      {
        id: 'rule-1',
        keyword: 'React',
        ruleType: 'INCLUDE',
        weight: 8,
        isActive: true,
      },
    ];

    expect(normalizeKeyword('  ReAct  ')).toBe('react');

    expect(
      validateFilterRuleInput(
        { keyword: ' react ', ruleType: 'EXCLUDE', weight: 0, isActive: true },
        existing,
      ),
    ).toContain('이미 등록되어 있습니다');

    expect(
      validateFilterRuleInput(
        { keyword: 'TypeScript', ruleType: 'INCLUDE', weight: 11, isActive: true },
        existing,
      ),
    ).toContain('1에서 10');

    expect(
      validateFilterRuleInput(
        { keyword: '광고', ruleType: 'EXCLUDE', weight: 5, isActive: true },
        existing,
      ),
    ).toContain('0이어야');

    expect(
      validateFilterRuleInput(
        { keyword: 'React', ruleType: 'INCLUDE', weight: 9, isActive: true },
        existing,
        'rule-1',
      ),
    ).toBeNull();
  });

  it('EXCLUDE 키워드가 포함되면 관심 키워드가 있어도 EXCLUDED로 숨기고, PRIORITY를 가중치 내림차순으로 최상단에 정렬한다', () => {
    const items: FeedItem[] = [
      {
        id: 'item-normal',
        sourceId: 'src-1',
        title: '일반 기술 아티클',
        url: 'https://example.com/1',
        summary: '일반적인 웹 개발 노트입니다.',
        content: null,
        contentStatus: 'SUMMARY',
        classification: 'NORMAL',
        score: 0,
        isRead: false,
        isStarred: false,
        collectedAt: '2026-11-22T10:00:00.000Z',
        matchedKeywords: [],
      },
      {
        id: 'item-excluded',
        sourceId: 'src-1',
        title: 'PWA 스폰서 광고 글',
        url: 'https://example.com/2',
        summary: 'PWA 성능과 스폰서 소개',
        content: null,
        contentStatus: 'SUMMARY',
        classification: 'NORMAL',
        score: 0,
        isRead: false,
        isStarred: false,
        collectedAt: '2026-11-22T12:00:00.000Z',
        matchedKeywords: [],
      },
      {
        id: 'item-priority-low',
        sourceId: 'src-1',
        title: 'PWA 캐싱 패턴',
        url: 'https://example.com/3',
        summary: '서비스 워커 캐시 요약',
        content: null,
        contentStatus: 'SUMMARY',
        classification: 'NORMAL',
        score: 0,
        isRead: false,
        isStarred: false,
        collectedAt: '2026-11-22T09:00:00.000Z',
        matchedKeywords: [],
      },
      {
        id: 'item-priority-high',
        sourceId: 'src-1',
        title: 'PWA + Zero Trust 보안 아키텍처',
        url: 'https://example.com/4',
        summary: 'PWA와 보안 설계',
        content: null,
        contentStatus: 'SUMMARY',
        classification: 'NORMAL',
        score: 0,
        isRead: false,
        isStarred: false,
        collectedAt: '2026-11-21T08:00:00.000Z',
        matchedKeywords: [],
      },
    ];

    const rules: FilterRule[] = [
      {
        id: 'r1',
        keyword: 'PWA',
        ruleType: 'INCLUDE',
        weight: 5,
        isActive: true,
      },
      {
        id: 'r2',
        keyword: '보안',
        ruleType: 'INCLUDE',
        weight: 7,
        isActive: true,
      },
      {
        id: 'r3',
        keyword: '스폰서',
        ruleType: 'EXCLUDE',
        weight: 0,
        isActive: true,
      },
    ];

    const evaluated = evaluateFeedItemsWithRules(items, rules);
    expect(evaluated.map((i) => i.id)).toEqual([
      'item-priority-high',
      'item-priority-low',
      'item-normal',
      'item-excluded',
    ]);

    expect(evaluated[0]).toMatchObject({
      classification: 'PRIORITY',
      score: 12,
      matchedKeywords: ['pwa', '보안'],
    });
    expect(evaluated[1]).toMatchObject({
      classification: 'PRIORITY',
      score: 5,
      matchedKeywords: ['pwa'],
    });
    expect(evaluated[2].classification).toBe('NORMAL');
    expect(evaluated[3]).toMatchObject({
      classification: 'EXCLUDED',
      score: 0,
      matchedKeywords: [],
    });
  });
});
