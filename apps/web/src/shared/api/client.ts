import { ApiError, ApiErrorResponse, DownloadResult } from './types';
import { extractFilenameFromContentDisposition } from './download';
import { emitHttpAuthEvent } from './authEvents';

function dispatchHttpAuthEvent(
  status: number,
  code: string | undefined,
  message: string,
  requestUrl: string,
): void {
  if (status === 401) {
    emitHttpAuthEvent({
      type: 'unauthorized',
      statusCode: 401,
      code: code || 'ERR_AUTH_UNAUTHENTICATED',
      message,
      path: requestUrl,
    });
    return;
  }

  if (status === 403) {
    if (code === 'ERR_AUTH_ORIGIN_REJECTED') {
      emitHttpAuthEvent({
        type: 'origin_rejected',
        statusCode: 403,
        code: 'ERR_AUTH_ORIGIN_REJECTED',
        message,
        path: requestUrl,
      });
      return;
    }

    emitHttpAuthEvent({
      type: 'forbidden',
      statusCode: 403,
      code: code || 'ERR_AUTH_FORBIDDEN',
      message,
      path: requestUrl,
    });
  }
}

/**
 * 응답 객체로부터 에러 본문(v1 JSON 및 v2 RFC 9457 application/problem+json)을 파싱하고
 * 401/403 전역 이벤트를 발행한 뒤 ApiError 또는 Error를 생성합니다.
 */
async function handleResponseError(
  response: Response,
  requestUrl: string,
): Promise<never> {
  const contentType = response.headers?.get?.('content-type') || '';

  if (
    contentType.includes('application/json') ||
    contentType.includes('application/problem+json') ||
    !response.headers
  ) {
    try {
      const errorJson = (await response.json()) as Partial<ApiErrorResponse>;
      if (errorJson && typeof errorJson.code === 'string') {
        const apiError = new ApiError({
          ...(errorJson as ApiErrorResponse),
          statusCode:
            errorJson.statusCode ?? errorJson.status ?? response.status,
          path: errorJson.path || errorJson.instance || requestUrl,
        });
        dispatchHttpAuthEvent(
          response.status || apiError.statusCode,
          apiError.code,
          apiError.message,
          requestUrl,
        );
        throw apiError;
      }

      const fallbackJsonMsg = errorJson?.message || errorJson?.detail;
      if (typeof fallbackJsonMsg === 'string' && fallbackJsonMsg) {
        dispatchHttpAuthEvent(
          response.status,
          undefined,
          fallbackJsonMsg,
          requestUrl,
        );
        throw new Error(fallbackJsonMsg);
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (e instanceof Error && !contentType.includes('text/')) {
        // response.json()에서 명시적으로 생성된 Error인 경우 그대로 전달
        if (e.message && !(e instanceof SyntaxError)) {
          throw e;
        }
      }
      // JSON 파싱 실패 시 아래 기본 에러로 진행
    }
  }

  // 텍스트 기반 에러 메시지 추출 시도
  let errorText = '';
  try {
    if (typeof response.text === 'function') {
      errorText = await response.text();
    }
  } catch {
    // 무시
  }

  const fallbackMessage =
    errorText ||
    `HTTP 요청 실패: ${response.status ?? ''} ${response.statusText ?? ''}`.trim();

  if (response.status === 401 || response.status === 403) {
    const fallbackCode =
      response.status === 401
        ? 'ERR_AUTH_UNAUTHENTICATED'
        : 'ERR_AUTH_FORBIDDEN';
    dispatchHttpAuthEvent(
      response.status,
      fallbackCode,
      fallbackMessage,
      requestUrl,
    );
    throw new ApiError({
      statusCode: response.status,
      code: fallbackCode,
      message: fallbackMessage,
      timestamp: new Date().toISOString(),
      path: requestUrl,
    });
  }

  throw new Error(fallbackMessage);
}

/**
 * 동일 Origin 세션 쿠키를 포함하여 GET 요청을 수행하고 JSON 응답을 반환합니다.
 */
export async function getJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    await handleResponseError(response, url);
  }

  return (await response.json()) as T;
}

/**
 * JSON 본문을 전송하고 JSON 응답을 반환하는 공통 요청 헬퍼
 */
async function requestJson<T>(
  method: 'POST' | 'PUT' | 'PATCH',
  url: string,
  body?: unknown,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...init?.headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleResponseError(response, url);
  }

  return (await response.json()) as T;
}

/**
 * JSON 본문을 전송하고 JSON 응답을 받는 POST 요청
 */
export async function postJson<T>(
  url: string,
  body?: unknown,
  init?: RequestInit,
): Promise<T> {
  return requestJson<T>('POST', url, body, init);
}

/**
 * JSON 본문을 전송하고 JSON 응답을 받는 PUT 요청
 */
export async function putJson<T>(
  url: string,
  body?: unknown,
  init?: RequestInit,
): Promise<T> {
  return requestJson<T>('PUT', url, body, init);
}

/**
 * JSON 본문을 전송하고 JSON 응답을 받는 PATCH 요청
 */
export async function patchJson<T>(
  url: string,
  body?: unknown,
  init?: RequestInit,
): Promise<T> {
  return requestJson<T>('PATCH', url, body, init);
}

/**
 * 리소스를 삭제하는 DELETE 요청
 */
export async function deleteRequest(
  url: string,
  init?: RequestInit,
): Promise<void> {
  const response = await fetch(url, {
    method: 'DELETE',
    credentials: 'same-origin',
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    await handleResponseError(response, url);
  }
}

/**
 * FormData를 전송하고 JSON 응답을 받는 POST 요청 (same-origin 쿠키 포함)
 */
export async function postFormData<T>(
  url: string,
  formData: FormData,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
    ...init,
    headers: {
      // multipart/form-data는 브라우저가 boundary를 자동으로 설정하도록 Content-Type을 수동 지정하지 않음
      ...init?.headers,
    },
  });

  if (!response.ok) {
    await handleResponseError(response, url);
  }

  return (await response.json()) as T;
}

/**
 * FormData를 전송하고 바이너리 파일(Blob)을 다운로드하는 POST 요청 (same-origin 쿠키 포함)
 */
export async function downloadBlob(
  url: string,
  formData: FormData,
  fallbackFilename: string,
  init?: RequestInit,
): Promise<DownloadResult> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
    ...init,
    headers: {
      ...init?.headers,
    },
  });

  if (!response.ok) {
    await handleResponseError(response, url);
  }

  const contentDisposition = response.headers.get('content-disposition');
  const filename = extractFilenameFromContentDisposition(
    contentDisposition,
    fallbackFilename,
  );
  const blob = await response.blob();

  return { blob, filename };
}
