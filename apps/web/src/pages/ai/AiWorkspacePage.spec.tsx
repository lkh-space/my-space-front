import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthProvider, CurrentUser } from '../../entities/auth';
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
  });

  it('페이지 마운트 시 신경망 코어와 우측 트랜스크립트 패널이 정상 렌더링되어야 한다', () => {
    render(<AiWorkspacePage />);

    // 좌측 코어 스테이지
    expect(screen.getByText('J.A.R.V.I.S. Core (Active)')).toBeTruthy();
    expect(screen.getByText('Neural Stream: Online')).toBeTruthy();
    expect(screen.getByText('Holographic Synthesis')).toBeTruthy();
    expect(screen.getByText('98.4% SYNAPSE')).toBeTruthy();

    // 오디오 컨트롤 및 PTT
    expect(screen.getByText('PTT: Hold Space')).toBeTruthy();
    expect(screen.getByText('Mute Mic')).toBeTruthy();
    expect(screen.getByText('Interrupt Speech')).toBeTruthy();

    // 우측 패널
    expect(screen.getByRole('heading', { name: 'J.A.R.V.I.S.' })).toBeTruthy();
    expect(screen.getByText('Opus')).toBeTruthy();
    expect(screen.getByPlaceholderText('Reply or ask follow-up...')).toBeTruthy();
  });

  it('후속 질문 전송 시 메시지 목록에 추가되고 스트리밍 응답이 표출되어야 한다', () => {
    render(<AiWorkspacePage />);

    const input = screen.getByPlaceholderText('Reply or ask follow-up...');
    fireEvent.change(input, { target: { value: 'Analyze thread stalls' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(screen.getByText('Analyze thread stalls')).toBeTruthy();
  });

  it('Alt+M 단축키 입력 시 마이크 음소거가 토글되어야 한다', () => {
    render(<AiWorkspacePage />);

    expect(screen.getByText('Mute Mic')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', altKey: true });
    expect(screen.getByText('Unmute Mic')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', altKey: true });
    expect(screen.getByText('Mute Mic')).toBeTruthy();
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
      expect(screen.getByText('Sandbox Mock: Ready')).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();

      // 질문 전송 -> 인메모리 사전 정의 모의 응답 출력
      const input = screen.getByPlaceholderText('Reply or ask follow-up...');
      fireEvent.change(input, { target: { value: '노트 관리 방법 알려줘' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

      expect(screen.getByText('노트 관리 방법 알려줘')).toBeTruthy();
      expect(
        screen.getByText(/인메모리 샌드박스 노트에 임시 저장/),
      ).toBeTruthy();

      // Save to Markdown -> GuestSandboxStore.notes에 저장되고 localStorage는 비어 있어야 함
      const saveButtons = screen.getAllByRole('button', {
        name: /Save to Markdown/i,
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
});
