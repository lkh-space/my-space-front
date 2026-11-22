import type {
  FeedClassification,
  FeedItem,
  FilterRule,
  FilterRuleWrite,
} from './types';

/**
 * 관심/제외 키워드를 앞뒤 공백 제거 + 소문자 기준으로 정규화합니다 (`openapi.yaml`).
 */
export function normalizeKeyword(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * http(s) 외부 링크만 안전하게 허용합니다 (`javascript:` 등 차단).
 */
export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * RSS/Atom 피드 출처 URL 유효성을 검증합니다 (`FN-004`).
 */
export function validateFeedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '피드 URL을 입력해 주세요.';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'http:// 또는 https://로 시작하는 피드 URL만 등록할 수 있습니다.';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return '유효한 도메인 호스트가 포함된 URL을 입력해 주세요.';
    }
    return null;
  } catch {
    return '올바른 RSS/Atom 피드 URL 형식이 아닙니다.';
  }
}

/**
 * 키워드 필터 규칙 입력값과 정규화 중복 여부를 검증합니다 (`openapi.yaml` FilterRuleWrite).
 */
export function validateFilterRuleInput(
  input: FilterRuleWrite,
  existingRules: FilterRule[],
  editingRuleId?: string,
): string | null {
  const normalized = normalizeKeyword(input.keyword);
  if (!normalized) {
    return '키워드를 입력해 주세요.';
  }

  const duplicated = existingRules.some(
    (rule) =>
      rule.id !== editingRuleId &&
      normalizeKeyword(rule.keyword) === normalized,
  );
  if (duplicated) {
    return `'${input.keyword.trim()}' 키워드는 이미 등록되어 있습니다. (관심·제외 통합 중복 불가)`;
  }

  if (input.ruleType === 'INCLUDE') {
    if (
      !Number.isInteger(input.weight) ||
      input.weight < 1 ||
      input.weight > 10
    ) {
      return '관심(INCLUDE) 규칙의 가중치는 1에서 10 사이의 정수여야 합니다.';
    }
  } else if (input.weight !== 0) {
    return '제외(EXCLUDE) 규칙의 가중치는 0이어야 합니다.';
  }

  return null;
}

function getClassificationRank(classification: FeedClassification): number {
  switch (classification) {
    case 'PRIORITY':
      return 0;
    case 'NORMAL':
      return 1;
    case 'EXCLUDED':
      return 2;
  }
}

/**
 * FN-005 키워드 규칙 평가 및 우선순위 정렬 (게스트 샌드박스 실시간 재평가용).
 * 1. 활성 EXCLUDE 규칙 매칭 시 최우선 EXCLUDED (score: 0, matchedKeywords: [])
 * 2. 활성 INCLUDE 규칙 매칭 시 가중치 합산 → PRIORITY
 * 3. PRIORITY(score 내림차순) → NORMAL(수집일 내림차순) → EXCLUDED 순 정렬
 */
export function evaluateFeedItemsWithRules(
  items: FeedItem[],
  rules: FilterRule[],
): FeedItem[] {
  const activeExcludes = rules
    .filter((rule) => rule.isActive && rule.ruleType === 'EXCLUDE')
    .map((rule) => normalizeKeyword(rule.keyword))
    .filter(Boolean);

  const activeIncludes = rules
    .filter((rule) => rule.isActive && rule.ruleType === 'INCLUDE')
    .map((rule) => ({
      keyword: normalizeKeyword(rule.keyword),
      weight: Math.min(10, Math.max(1, Math.round(rule.weight))),
    }))
    .filter((rule) => Boolean(rule.keyword));

  const evaluated = items.map((item): FeedItem => {
    const searchable =
      `${item.title} ${item.summary} ${item.content ?? ''}`.toLowerCase();

    const isExcluded = activeExcludes.some((kw) => searchable.includes(kw));
    if (isExcluded) {
      return {
        ...item,
        classification: 'EXCLUDED',
        score: 0,
        matchedKeywords: [],
      };
    }

    const matchedKeywords: string[] = [];
    let score = 0;
    for (const rule of activeIncludes) {
      if (searchable.includes(rule.keyword)) {
        if (!matchedKeywords.includes(rule.keyword)) {
          matchedKeywords.push(rule.keyword);
        }
        score += rule.weight;
      }
    }

    return {
      ...item,
      classification: score > 0 ? 'PRIORITY' : 'NORMAL',
      score,
      matchedKeywords,
    };
  });

  return evaluated.sort((a, b) => {
    const rankDiff =
      getClassificationRank(a.classification) -
      getClassificationRank(b.classification);
    if (rankDiff !== 0) {
      return rankDiff;
    }

    if (a.classification === 'PRIORITY' && b.score !== a.score) {
      return b.score - a.score;
    }

    const timeA = Date.parse(a.collectedAt) || 0;
    const timeB = Date.parse(b.collectedAt) || 0;
    if (timeB !== timeA) {
      return timeB - timeA;
    }

    return a.id.localeCompare(b.id);
  });
}

export function formatFeedTimestamp(iso: string | null): string {
  if (!iso) {
    return '기록 없음';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}.${month}.${day} ${hour}:${minute}`;
}
