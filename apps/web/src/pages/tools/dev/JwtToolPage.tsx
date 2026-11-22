import React, { useMemo, useState } from 'react';
import {
  SAMPLE_JWT_SECRET,
  SAMPLE_JWT_TOKEN,
  decodeJwtToken,
  verifyJwtHmacSignature,
  type JwtSignatureVerificationResult,
} from '../../../features/dev-tools';
import {
  Button,
  InlineCallout,
  StatusBadge,
  TextInput,
  Textarea,
  useToast,
} from '../../../shared/ui';
import './dev-tools.css';

export const JwtToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [token, setToken] = useState(SAMPLE_JWT_TOKEN);
  const [secret, setSecret] = useState('');
  const [verifyResult, setVerifyResult] =
    useState<JwtSignatureVerificationResult | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const decoded = useMemo(() => decodeJwtToken(token), [token]);

  const headerJson = useMemo(
    () => (decoded.header ? JSON.stringify(decoded.header, null, 2) : ''),
    [decoded.header],
  );
  const payloadJson = useMemo(
    () => (decoded.payload ? JSON.stringify(decoded.payload, null, 2) : ''),
    [decoded.payload],
  );

  const handleCopyJson = async (label: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      showToast({
        message: `${label} JSON을 클립보드에 복사했습니다.`,
        variant: 'success',
      });
    } catch {
      showToast({
        message: '클립보드 복사에 실패했습니다.',
        variant: 'danger',
      });
    }
  };

  const handleVerifySignature = async () => {
    setIsVerifying(true);
    try {
      const result = await verifyJwtHmacSignature(token, secret);
      setVerifyResult(result);
    } finally {
      setIsVerifying(false);
    }
  };

  const validityVariant =
    decoded.validityStatus === 'valid'
      ? 'success'
      : decoded.validityStatus === 'expired'
      ? 'danger'
      : decoded.validityStatus === 'not_yet_valid'
      ? 'warning'
      : 'neutral';

  return (
    <div className="dev-tool-page">
      <header className="dev-tool-header">
        <div className="dev-tool-heading">
          <div className="dev-tool-title-row">
            <h1 className="dev-tool-title">JWT 디코더·검증</h1>
            <StatusBadge variant="success" icon="shield_lock">
              100% 로컬 디코딩 · 서버 전송 없음
            </StatusBadge>
          </div>
          <p className="dev-tool-subtitle">
            JWT 토큰을 외부 서버로 전송하지 않고 Header·Payload 구조와 만료
            여부, HMAC 서명을 브라우저 내부에서 검증합니다.
          </p>
        </div>

        <div className="dev-tool-header-actions">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setToken(SAMPLE_JWT_TOKEN);
              setSecret('');
              setVerifyResult(null);
            }}
          >
            샘플 토큰 불러오기
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setToken('');
              setSecret('');
              setVerifyResult(null);
            }}
          >
            초기화
          </Button>
        </div>
      </header>

      {/* 1. JWT 토큰 입력 */}
      <section className="dev-panel" aria-label="JWT 토큰 입력">
        <Textarea
          label="Encoded JWT 토큰"
          monospace
          rows={4}
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            setVerifyResult(null);
          }}
          placeholder="header.payload.signature 형식의 JWT를 붙여넣으세요"
          errorMessage={decoded.valid ? undefined : decoded.errorMessage}
        />
      </section>

      {decoded.valid && (
        <>
          {/* 2. Header & Payload JSON 2열 */}
          <div className="dev-two-col">
            <section className="dev-panel" aria-label="Decoded Header">
              <div className="dev-panel-header">
                <div className="dev-tool-title-row">
                  <h2 className="dev-panel-title">Header (Algorithm &amp; Type)</h2>
                  {decoded.algorithm && (
                    <StatusBadge variant="info" icon="tag">
                      {decoded.algorithm}
                    </StatusBadge>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopyJson('Header', headerJson)}
                >
                  복사
                </Button>
              </div>
              <pre className="dev-code-box">{headerJson}</pre>
            </section>

            <section className="dev-panel" aria-label="Decoded Payload">
              <div className="dev-panel-header">
                <div className="dev-tool-title-row">
                  <h2 className="dev-panel-title">Payload (Claims)</h2>
                  <StatusBadge variant={validityVariant}>
                    {decoded.validitySummaryKo}
                  </StatusBadge>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopyJson('Payload', payloadJson)}
                >
                  복사
                </Button>
              </div>
              <pre className="dev-code-box">{payloadJson}</pre>
            </section>
          </div>

          {/* 3. 만료(exp) / 발급(iat) / 유효 시작(nbf) 분석 카드 (DESIGN.md §6.2) */}
          <section className="dev-panel" aria-label="토큰 시간 클레임 분석">
            <div className="dev-panel-header">
              <h2 className="dev-panel-title">시간 클레임 및 발급자 분석</h2>
              <StatusBadge variant={validityVariant}>
                {decoded.validitySummaryKo}
              </StatusBadge>
            </div>

            <div className="dev-kv-grid">
              <div className="dev-kv-card">
                <span className="dev-kv-label">만료 일시 (exp)</span>
                <span className="dev-kv-value">
                  {decoded.expInfo ? decoded.expInfo.kstText : '미지정'}
                </span>
                {decoded.expInfo && (
                  <span className="dev-kv-sub">
                    {decoded.expInfo.utcText} (Epoch {decoded.expInfo.unixSeconds})
                  </span>
                )}
              </div>

              <div className="dev-kv-card">
                <span className="dev-kv-label">발급 일시 (iat)</span>
                <span className="dev-kv-value">
                  {decoded.iatInfo ? decoded.iatInfo.kstText : '미지정'}
                </span>
                {decoded.iatInfo && (
                  <span className="dev-kv-sub">
                    {decoded.iatInfo.utcText} (Epoch {decoded.iatInfo.unixSeconds})
                  </span>
                )}
              </div>

              <div className="dev-kv-card">
                <span className="dev-kv-label">유효 시작 (nbf)</span>
                <span className="dev-kv-value">
                  {decoded.nbfInfo ? decoded.nbfInfo.kstText : '미지정'}
                </span>
                {decoded.nbfInfo && (
                  <span className="dev-kv-sub">
                    {decoded.nbfInfo.utcText} (Epoch {decoded.nbfInfo.unixSeconds})
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* 4. 서명 검증 영역 (DESIGN.md §6.2) */}
          <section className="dev-panel" aria-label="로컬 HMAC 서명 검증">
            <div className="dev-panel-header">
              <h2 className="dev-panel-title">서명 검증 (Web Crypto API)</h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSecret(SAMPLE_JWT_SECRET);
                  setVerifyResult(null);
                }}
              >
                샘플 시크릿 채우기
              </Button>
            </div>

            <div className="dev-form-row">
              <div className="dev-form-grow">
                <TextInput
                  label="HMAC 시크릿 키"
                  isPasswordToggleable
                  value={secret}
                  onChange={(e) => {
                    setSecret(e.target.value);
                    setVerifyResult(null);
                  }}
                  placeholder="서명 검증용 시크릿 키를 입력하세요 (HS256/384/512)"
                  helperText="입력한 시크릿 키는 메모리에서만 사용되며 네트워크로 전송되지 않습니다."
                />
              </div>
              <Button
                variant="primary"
                isLoading={isVerifying}
                onClick={() => void handleVerifySignature()}
              >
                서명 검증
              </Button>
            </div>

            {verifyResult && (
              <InlineCallout
                variant={
                  verifyResult.status === 'verified'
                    ? 'success'
                    : verifyResult.status === 'invalid' ||
                      verifyResult.status === 'error'
                    ? 'danger'
                    : 'warning'
                }
              >
                {verifyResult.message}
              </InlineCallout>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default JwtToolPage;
