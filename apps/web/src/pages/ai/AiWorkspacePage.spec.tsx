import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthProvider, CurrentUser, useCurrentUser } from '../../entities/auth';
import * as authApi from '../../entities/auth/api/authApi';
import * as aiClient from '../../entities/ai/api/aiClient';
import { guestSandboxStore } from '../../entities/sandbox';
import { ToastProvider } from '../../shared/ui';
import { AiWorkspacePage } from './AiWorkspacePage';

describe('AiWorkspacePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('페이지 마운트 시 좌측 대화 이력·중앙 제어 코어·우측 대화 기록 패널이 정상 렌더링되어야 한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [],
      meta: { currentPage: 1, limit: 20, totalCount: 0, totalPages: 0 },
    });

    render(<AiWorkspacePage />);

    expect(screen.getByLabelText('대화 이력')).toBeTruthy();
    expect(
      screen.getByLabelText('AI 어시스턴트 제어 및 음성 스테이지'),
    ).toBeTruthy();
    expect(screen.getByLabelText('실시간 AI 대화 및 응답 기록')).toBeTruthy();
    expect(screen.getByLabelText('후속 질문 입력')).toBeTruthy();
    expect(screen.getByText('마이크 음소거')).toBeTruthy();
    expect(screen.getByText('대화 기록')).toBeTruthy();

    await waitFor(() => {
      expect(aiClient.fetchAiSessions).toHaveBeenCalledTimes(1);
    });
  });

  it('후속 질문 전송 시 v2 SSE 응답이 완료되고 노트로 저장 시 saveAiMessageToMarkdown이 호출되어야 한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [],
      meta: { currentPage: 1, limit: 20, totalCount: 0, totalPages: 0 },
    });
    vi.spyOn(aiClient, 'fetchAiSessionMessages').mockResolvedValue({
      items: [],
      meta: { nextCursor: null, hasMore: false },
    });

    vi.spyOn(aiClient, 'streamAiChat').mockImplementationOnce(
      async ({ requestId, handlers }) => {
        handlers.onStart?.({
          requestId,
          sessionId: 'sess-created-1',
          messageId: 'msg-assistant-1',
        });
        handlers.onToken?.({ token: '내 일정과 문서를 요약했습니다.' });
        handlers.onDone?.({
          messageId: 'msg-assistant-1',
          totalTokens: 5,
        });
      },
    );

    const saveSpy = vi
      .spyOn(aiClient, 'saveAiMessageToMarkdown')
      .mockResolvedValueOnce({ documentId: 'doc-saved-1', version: 1 });

    render(
      <ToastProvider>
        <AiWorkspacePage />
      </ToastProvider>,
    );

    const input = screen.getByLabelText('후속 질문 입력');
    fireEvent.change(input, {
      target: { value: '오늘 할 일을 정리해줘' },
    });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(
      (await screen.findAllByText('오늘 할 일을 정리해줘')).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      await screen.findByText('내 일정과 문서를 요약했습니다.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByText('노트로 저장'));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        'msg-assistant-1',
        expect.objectContaining({ folderId: null }),
        expect.any(String),
      );
    });
  });

  it('Alt+M 단축키 입력 시 마이크 음소거가 토글되어야 한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [],
      meta: { currentPage: 1, limit: 20, totalCount: 0, totalPages: 0 },
    });

    render(<AiWorkspacePage />);

    expect(screen.getByText('마이크 음소거')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'm', altKey: true });
    expect(screen.getByText('음소거 해제')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'm', altKey: true });
    expect(screen.getByText('마이크 음소거')).toBeTruthy();

    await waitFor(() => {
      expect(aiClient.fetchAiSessions).toHaveBeenCalledTimes(1);
    });
  });

  it('라우터 환경에서 좌측 세션 클릭 시 ?session= 쿼리 파라미터와 활성 세션이 동기화되어야 한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [
        {
          id: 'session-alpha',
          title: '첫 번째 세션',
          mode: 'CHAT',
          updatedAt: '2026-11-26T09:00:00.000Z',
        },
        {
          id: 'session-beta',
          title: '두 번째 세션',
          mode: 'CHAT',
          updatedAt: '2026-11-26T09:10:00.000Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 2, totalPages: 1 },
    });

    const fetchMsgsSpy = vi
      .spyOn(aiClient, 'fetchAiSessionMessages')
      .mockResolvedValue({
        items: [],
        meta: { nextCursor: null, hasMore: false },
      });

    const LocationProbe = () => {
      const location = useLocation();
      return <div data-testid="location-search">{location.search}</div>;
    };

    render(
      <MemoryRouter initialEntries={['/ai']}>
        <AiWorkspacePage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByText('두 번째 세션')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toBe(
        '?session=session-alpha',
      );
    });

    fireEvent.click(screen.getByText('두 번째 세션'));

    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toBe(
        '?session=session-beta',
      );
      expect(fetchMsgsSpy).toHaveBeenCalledWith(
        'session-beta',
        null,
        30,
        expect.any(AbortSignal),
      );
    });
  });

  it('GUEST 모드에서는 AI 서버 호출 없이 체험 모의 응답을 제공하고 마크다운 저장 시 인메모리 샌드박스에만 기록한다', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    guestSandboxStore.setGuestMode(true);
    guestSandboxStore.resetToInitialSeed();

    const guestUser: CurrentUser = {
      username: 'guest-ai-1',
      email: 'guest@my-space.local',
      displayName: '방문자',
      role: 'GUEST',
    };

    try {
      const initialNoteCount = guestSandboxStore.getSnapshot().notes.length;

      render(
        <AuthProvider initialUser={guestUser} initialLoading={false}>
          <ToastProvider>
            <AiWorkspacePage />
          </ToastProvider>
        </AuthProvider>,
      );

      expect(
        screen.getByText('방문자 체험 AI 모의 어시스턴트'),
      ).toBeTruthy();

      const input = screen.getByLabelText('후속 질문 입력');
      fireEvent.change(input, {
        target: { value: '게스트 샌드박스 테스트 질문' },
      });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

      expect(
        await screen.findByText('게스트 샌드박스 테스트 질문'),
      ).toBeTruthy();

      const saveButtons = await screen.findAllByText('노트로 저장');
      fireEvent.click(saveButtons[0]);

      await waitFor(() => {
        expect(guestSandboxStore.getSnapshot().notes.length).toBe(
          initialNoteCount + 1,
        );
      });
      expect(
        screen.getByText('체험 데이터가 임시 반영되었습니다. (서버 미저장)'),
      ).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      guestSandboxStore.setGuestMode(false);
      guestSandboxStore.resetToInitialSeed();
    }
  });

  it('세션 전환 시 registerSessionCleanup 실행으로 진행 중인 AI SSE 스트림을 중단하고 이후 토큰을 무시해야 한다', async () => {
    const ownerUser: CurrentUser = {
      username: 'owner-1',
      email: 'owner@my-space.local',
      displayName: 'Owner',
      role: 'OWNER',
    };
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(ownerUser);
    vi.spyOn(authApi, 'performLogout').mockResolvedValue(undefined);

    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValue({
      items: [
        {
          id: 'session-1',
          title: '기존 세션',
          mode: 'CHAT',
          updatedAt: '2026-11-26T09:00:00.000Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });
    vi.spyOn(aiClient, 'fetchAiSessionMessages').mockResolvedValue({
      items: [],
      meta: { nextCursor: null, hasMore: false },
    });

    const captured: {
      handlers?: Parameters<typeof aiClient.streamAiChat>[0]['handlers'];
      signal?: AbortSignal;
    } = {};
    vi.spyOn(aiClient, 'streamAiChat').mockImplementationOnce(
      ({ handlers, signal, requestId }) => {
        captured.handlers = handlers;
        captured.signal = signal;
        handlers.onStart?.({
          requestId,
          sessionId: 'session-1',
          messageId: 'msg-abort',
        });
        handlers.onToken?.({ token: '전환 전 첫 토큰' });
        return new Promise(() => undefined);
      },
    );

    const SessionSwitchButton = () => {
      const { logout } = useCurrentUser();
      return (
        <button type="button" onClick={() => void logout()}>
          세션 전환 트리거
        </button>
      );
    };

    render(
      <AuthProvider>
        <ToastProvider>
          <SessionSwitchButton />
          <AiWorkspacePage />
        </ToastProvider>
      </AuthProvider>,
    );

    expect(await screen.findByText('기존 세션')).toBeTruthy();

    const input = screen.getByLabelText('후속 질문 입력');
    fireEvent.change(input, { target: { value: '세션 전환 전 질의' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(await screen.findByText('전환 전 첫 토큰')).toBeTruthy();

    fireEvent.click(screen.getByText('세션 전환 트리거'));

    await waitFor(() => {
      expect(captured.signal?.aborted).toBe(true);
    });

    captured.handlers?.onToken?.({ token: '전환 후 무시될 토큰' });
    expect(screen.queryByText(/전환 후 무시될 토큰/)).toBeNull();
  });
});
