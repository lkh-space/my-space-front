/**
 * 브라우저 로컬 JWT Base64Url 디코더, 클레임 시간 분석 및 Web Crypto HMAC 검증 엔진 (PRD-005 FN-018, SCR-060)
 */

export type JwtValidityStatus =
  | 'valid'
  | 'expired'
  | 'not_yet_valid'
  | 'no_exp';

export interface JwtClaimTimeInfo {
  unixSeconds: number;
  utcText: string;
  kstText: string;
}

export interface DecodedJwtResult {
  valid: boolean;
  errorMessage?: string;
  failedPart?: 'format' | 'header' | 'payload';
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  algorithm?: string;
  tokenType?: string;
  validityStatus?: JwtValidityStatus;
  validitySummaryKo?: string;
  expInfo?: JwtClaimTimeInfo;
  iatInfo?: JwtClaimTimeInfo;
  nbfInfo?: JwtClaimTimeInfo;
  rawParts?: {
    header: string;
    payload: string;
    signature: string;
  };
}

export interface JwtSignatureVerificationResult {
  status: 'verified' | 'invalid' | 'unsupported' | 'empty_secret' | 'error';
  message: string;
}

export const SAMPLE_JWT_SECRET = 'my-space-local-secret';

// header: {"alg":"HS256","typ":"JWT"}, payload: {"sub":"owner-01","name":"김근혁","role":"OWNER","iss":"my-space-local","iat":1795248000,"exp":1893456000}
export const SAMPLE_JWT_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJvd25lci0wMSIsIm5hbWUiOiLquYDqt7ztmIEiLCJyb2xlIjoiT1dORVIiLCJpc3MiOiJteS1zcGFjZS1sb2NhbCIsImlhdCI6MTc5NTI0ODAwMCwiZXhwIjoxODkzNDU2MDAwfQ.ID-1uhpoptxLxsyQ3EQwLRevO7YM6ES_xkxYk6qn7lY';

function decodeBase64UrlToUtf8(base64Url: string): string {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(padded)) {
    throw new Error('올바르지 않은 Base64Url 문자열입니다.');
  }

  const binaryStr = atob(padded);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function encodeBytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function formatClaimTimestamp(unixSeconds: number): JwtClaimTimeInfo {
  const ms = unixSeconds * 1000;
  const format = (timeZone: string, suffix: string) => {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const map: Record<string, string> = {};
    for (const part of fmt.formatToParts(new Date(ms))) {
      if (part.type !== 'literal') {
        map[part.type] = part.value;
      }
    }
    return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} ${suffix}`;
  };

  return {
    unixSeconds,
    utcText: format('UTC', 'UTC'),
    kstText: format('Asia/Seoul', 'KST'),
  };
}

function formatDurationKo(absSeconds: number): string {
  const days = Math.floor(absSeconds / 86400);
  const hours = Math.floor((absSeconds % 86400) / 3600);
  const minutes = Math.floor((absSeconds % 3600) / 60);
  const seconds = Math.floor(absSeconds % 60);

  if (days > 0) {
    return `${days}일 ${hours}시간`;
  }
  if (hours > 0) {
    return `${hours}시간 ${minutes}분`;
  }
  if (minutes > 0) {
    return `${minutes}분 ${seconds}초`;
  }
  return `${seconds}초`;
}

/**
 * 네트워크 전송 없이 JWT 문자열을 로컬에서 디코딩하고 만료 클레임을 분석합니다.
 */
export function decodeJwtToken(
  rawToken: string,
  nowMs = Date.now(),
): DecodedJwtResult {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return {
      valid: false,
      failedPart: 'format',
      errorMessage: 'JWT 토큰 문자열을 입력해주세요.',
    };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return {
      valid: false,
      failedPart: 'format',
      errorMessage:
        '올바른 JWT 형식이 아닙니다 (header.payload.signature 3개 파트 필요).',
    };
  }

  const [headerPart, payloadPart, signaturePart] = parts;

  let headerObj: Record<string, unknown>;
  try {
    const parsedHeader = JSON.parse(decodeBase64UrlToUtf8(headerPart));
    if (!parsedHeader || typeof parsedHeader !== 'object' || Array.isArray(parsedHeader)) {
      throw new Error('Header가 JSON 객체가 아닙니다.');
    }
    headerObj = parsedHeader as Record<string, unknown>;
  } catch (err) {
    return {
      valid: false,
      failedPart: 'header',
      errorMessage: `Header Base64Url/JSON 디코딩에 실패했습니다: ${
        err instanceof Error ? err.message : '알 수 없는 오류'
      }`,
    };
  }

  let payloadObj: Record<string, unknown>;
  try {
    const parsedPayload = JSON.parse(decodeBase64UrlToUtf8(payloadPart));
    if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
      throw new Error('Payload가 JSON 객체가 아닙니다.');
    }
    payloadObj = parsedPayload as Record<string, unknown>;
  } catch (err) {
    return {
      valid: false,
      failedPart: 'payload',
      errorMessage: `Payload Base64Url/JSON 디코딩에 실패했습니다: ${
        err instanceof Error ? err.message : '알 수 없는 오류'
      }`,
    };
  }

  const nowSeconds = Math.floor(nowMs / 1000);
  const expNum =
    typeof payloadObj.exp === 'number' && Number.isFinite(payloadObj.exp)
      ? payloadObj.exp
      : undefined;
  const iatNum =
    typeof payloadObj.iat === 'number' && Number.isFinite(payloadObj.iat)
      ? payloadObj.iat
      : undefined;
  const nbfNum =
    typeof payloadObj.nbf === 'number' && Number.isFinite(payloadObj.nbf)
      ? payloadObj.nbf
      : undefined;

  let validityStatus: JwtValidityStatus = 'no_exp';
  let validitySummaryKo = '만료 시각(exp) 클레임이 포함되지 않은 토큰입니다.';

  if (nbfNum !== undefined && nowSeconds < nbfNum) {
    validityStatus = 'not_yet_valid';
    validitySummaryKo = `유효 시작 전 (${formatDurationKo(nbfNum - nowSeconds)} 후 활성화)`;
  } else if (expNum !== undefined) {
    if (nowSeconds >= expNum) {
      validityStatus = 'expired';
      validitySummaryKo = `만료됨 (${formatDurationKo(nowSeconds - expNum)} 경과)`;
    } else {
      validityStatus = 'valid';
      validitySummaryKo = `유효 (${formatDurationKo(expNum - nowSeconds)} 남음)`;
    }
  }

  return {
    valid: true,
    header: headerObj,
    payload: payloadObj,
    algorithm:
      typeof headerObj.alg === 'string' ? headerObj.alg : undefined,
    tokenType:
      typeof headerObj.typ === 'string' ? headerObj.typ : undefined,
    validityStatus,
    validitySummaryKo,
    expInfo: expNum !== undefined ? formatClaimTimestamp(expNum) : undefined,
    iatInfo: iatNum !== undefined ? formatClaimTimestamp(iatNum) : undefined,
    nbfInfo: nbfNum !== undefined ? formatClaimTimestamp(nbfNum) : undefined,
    rawParts: {
      header: headerPart,
      payload: payloadPart,
      signature: signaturePart,
    },
  };
}

const HMAC_ALGORITHMS: Record<string, 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512',
};

/**
 * Web Crypto API로 HS256/HS384/HS512 JWT 서명을 로컬에서 검증합니다.
 */
export async function verifyJwtHmacSignature(
  rawToken: string,
  secret: string,
): Promise<JwtSignatureVerificationResult> {
  if (!secret) {
    return {
      status: 'empty_secret',
      message: '서명 검증용 시크릿 키를 입력해주세요.',
    };
  }

  const decoded = decodeJwtToken(rawToken);
  if (!decoded.valid || !decoded.rawParts) {
    return {
      status: 'error',
      message: decoded.errorMessage ?? '토큰을 먼저 올바르게 입력해주세요.',
    };
  }

  const alg = decoded.algorithm ?? '';
  const hashName = HMAC_ALGORITHMS[alg];
  if (!hashName) {
    return {
      status: 'unsupported',
      message: `'${alg || '알 수 없음'}' 알고리즘은 로컬 HMAC(HS256/HS384/HS512) 검증 대상이 아닙니다.`,
    };
  }

  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      status: 'unsupported',
      message: '현재 브라우저/실행 환경에서 Web Crypto API를 사용할 수 없습니다.',
    };
  }

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: { name: hashName } },
      false,
      ['sign'],
    );
    const signingInput = `${decoded.rawParts.header}.${decoded.rawParts.payload}`;
    const signatureBuffer = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(signingInput),
    );
    const expectedSignature = encodeBytesToBase64Url(
      new Uint8Array(signatureBuffer),
    );

    const actualSignature = decoded.rawParts.signature;
    const isMatch =
      expectedSignature.length === actualSignature.length &&
      expectedSignature
        .split('')
        .reduce(
          (acc, ch, idx) => acc | (ch.charCodeAt(0) ^ actualSignature.charCodeAt(idx)),
          0,
        ) === 0;

    if (isMatch) {
      return {
        status: 'verified',
        message: `유효한 ${alg} 서명입니다. 토큰이 변조되지 않았습니다.`,
      };
    }

    return {
      status: 'invalid',
      message: `${alg} 서명이 일치하지 않습니다. 시크릿 키 또는 토큰 내용을 확인해주세요.`,
    };
  } catch (err) {
    return {
      status: 'error',
      message: `서명 검증 중 오류가 발생했습니다: ${
        err instanceof Error ? err.message : '알 수 없는 오류'
      }`,
    };
  }
}
