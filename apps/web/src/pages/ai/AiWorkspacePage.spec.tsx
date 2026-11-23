import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthProvider, CurrentUser, useCurrentUser } from '../../entities/auth';
import * as authApi from '../../entities/auth/api/authApi';
import * as aiClient from '../../entities/ai/api/aiClient';
import { guestSandboxStore } from '../../entities/sandbox';
import { ToastProvider } from '../../shared/ui';
import { AiWorkspacePage } from './AiWorkspacePage';

const guestUser: CurrentUser = {
  username: 'guest',
  displayName: 'Guest Reviewer',
  role: 'GUEST',
};

describe('AiWorkspacePage Component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('페이지 마운트 시 좌측 대화 이력·중앙 제어 코어·우측 대화 기록 패널이 정상 렌더링되어야 한다', () => {
    render(<AiWorkspacePage />);

    // 좌측 세션 목록
    expect(screen.getByText('대화 이력')).toBeTruthy();

    // 중앙 스테이지 (한국어 v2 톤, 하드코딩 가짜 지연 수치 미노출)
    expect(screen.getAllByText('AI 어시스턴트').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('실시간 스트림 연결됨')).toBeTruthy();
    expect(screen.getByText('홈랩 컨텍스트 연동')).toBeTruthy();
    expect(screen.queryByText(/42ms/)).toBeNull();
    expect(screen.queryByText('98.4% SYNAPSE')).toBeNull();

    // 오디오 컨트롤 및 PTT
    expect(screen.getByText('길게 눌러 말하기 (Space)')).toBeTruthy();
    expect(screen.getByText('마이크 음소거')).toBeTruthy();
    expect(screen.getByText('발화 중단')).toBeTruthy();

    // 우측 패널
    expect(screen.getByRole('heading', { name: '대화 기록' })).toBeTruthy();
    expect(screen.getByText('RAG · 음성')).toBeTruthy();
    expect(
      screen.getByPlaceholderText('메시지를 입력하거나 후속 질문을 보내세요...'),
    ).toBeTruthy();
  });

  it('후속 질문 전송 시 메시지 목록에 추가되고 스트리밍 응답이 표출되어야 한다', () => {
    render(<AiWorkspacePage />);

    const input = screen.getByPlaceholderText(
      '메시지를 입력하거나 후속 질문을 보내세요...',
    );
    fireEvent.change(input, { target: { value: 'Analyze thread stalls' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(screen.getByText('Analyze thread stalls')).toBeTruthy();
  });

  it('Alt+M 단축키 입력 시 마이크 음소거가 토글되어야 한다', () => {
    render(<AiWorkspacePage />);

    expect(screen.getByText('마이크 음소거')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', altKey: true });
    expect(screen.getByText('음소거 해제')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', altKey: true });
    expect(screen.getByText('마이크 음소거')).toBeTruthy();
  });

  it('라우터 환경에서 좌측 세션 클릭 시 ?session= 쿼리 파라미터와 활성 세션이 동기화되어야 한다', async () => {
    vi.useRealTimers();
    vi.spyOn(aiClient, 'fetchNeuralSessions').mockResolvedValueOnce([
      {
        id: 'sess-1',
        title: '인프라 점검 세션',
        status: 'LIVE',
        createdAt: '2026-11-22T09:00:00.000Z',
        updatedAt: '2026-11-22T09:00:00.000Z',
      },
      {
        id: 'sess-2',
        title: '노트 요약 세션',
        status: 'idle',
        createdAt: '2026-11-22T08:00:00.000Z',
        updatedAt: '2026-11-22T08:00:00.000Z',
      },
    ]);

    const LocationTracker = () => {
      const loc = useLocation();
      return <div data-testid="ai-loc">{`${loc.pathname}${loc.search}`}</div>;
    };

    render(
      <MemoryRouter initialEntries={['/spaces/ai?session=sess-2']}>
        <LocationTracker />
        <AiWorkspacePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('인프라 점검 세션')).toBeTruthy();
    expect(screen.getByText('노트 요약 세션')).toBeTruthy();
    expect(screen.getByTestId('ai-loc').textContent).toBe('/spaces/ai?session=sess-2');

    fireEvent.click(screen.getByText('인프라 점검 세션'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-loc').textContent).toBe(
        '/spaces/ai?session=sess-1',
      );
    });
  });

  it('GUEST 모드에서는 AI 서버/WebSocket 호출 없이 체험 모의 응답을 제공하고 마크다운 저장 시 인메모리 샌드박스에만 기록한다', async () => {
    vi.useRealTimers();
    guestSandboxStore.setGuestMode(true);
    guestSandboxStore.resetToInitialSeed();
    window.localStorage.clear();

    const fetchMock = vi.fn(() => {
      throw new Error('GUEST 모드에서 AI/노트 서버 API가 호출되었습니다.');
    });
    const originalFetch = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;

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
      expect(screen.getByText('체험 모의 응답 대기')).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();

      // 질문 전송 -> 인메모리 사전 정의 모의 응답 출력
      const input = screen.getByPlaceholderText(
        '메시지를 입력하거나 후속 질문을 보내세요...',
      );
      fireEvent.change(input, { target: { value: '노트 관리 방법 알려줘' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

      expect(screen.getByText('노트 관리 방법 알려줘')).toBeTruthy();
      expect(
        screen.getByText(/인메모리 샌드박스 노트에 임시 저장/),
      ).toBeTruthy();

      // 노트로 저장 -> GuestSandboxStore.notes에 저장되고 localStorage는 비어 있어야 함
      const saveButtons = screen.getAllByRole('button', {
        name: /노트로 저장/i,
      });
      fireEvent.click(saveButtons[saveButtons.length - 1]);

      expect(guestSandboxStore.getSnapshot().notes.length).toBe(
        initialNoteCount + 1,
      );
      expect(window.localStorage.length).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(
        await screen.findByText(
          '체험 데이터가 임시 반영되었습니다. (서버 미저장)',
        ),
      ).toBeTruthy();
    } finally {
      global.fetch = originalFetch;
      guestSandboxStore.setGuestMode(false);
      guestSandboxStore.resetToInitialSeed();
    }
  });

  it('세션 전환 시 registerSessionCleanup 실행으로 진행 중인 AI SSE 스트림을 중단하고 이후 토큰을 무시해야 한다', async () => {
    vi.useRealTimers();
    vi.spyOn(authApi, 'fetchCurrentUser')
      .mockResolvedValueOnce({
        username: 'owner-1',
        displayName: 'Owner 1',
        role: 'OWNER',
      })
      .mockResolvedValueOnce({
        username: 'owner-2',
        displayName: 'Owner 2',
        role: 'OWNER',
      });

    vi.spyOn(aiClient, 'fetchNeuralSessions').mockResolvedValue([
      {
        id: 'sess-a',
        title: '기존 세션',
        status: 'LIVE',
        createdAt: '2026-11-22T09:00:00.000Z',
        updatedAt: '2026-11-22T09:00:00.000Z',
      },
    ]);

    let capturedSignal: AbortSignal | undefined;
    let capturedOnToken: ((delta: string) => void) | undefined;
    const streamSpy = vi
      .spyOn(aiClient, 'streamJarvisVoice')
      .mockImplementation(async ({ signal, handlers }) => {
        capturedSignal = signal;
        capturedOnToken = handlers?.onToken;
        return new Promise<void>(() => undefined);
      });

    const SessionSwitchButton = () => {
      const { refetch } = useCurrentUser();
      return (
        <button type="button" onClick={() => void refetch()}>
          세션 전환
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

    const input = screen.getByPlaceholderText(
      '메시지를 입력하거나 후속 질문을 보내세요...',
    );
    fireEvent.change(input, { target: { value: '세션 가드 질문' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(streamSpy).toHaveBeenCalledTimes(1);
    });
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '세션 전환' }));

    await waitFor(() => {
      expect(capturedSignal?.aborted).toBe(true);
    });

    capturedOnToken?.('이전 세션 지연 토큰');
    await Promise.resolve();
    expect(screen.queryByText(/이전 세션 지연 토큰/)).toBeNull();
  });
});
