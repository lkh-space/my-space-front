#!/usr/bin/env node

/**
 * SonarQube Scanner Helper Script for my-space-frontend
 *
 * - .env 파일에서 SONAR_HOST_URL 및 SONAR_TOKEN 로드
 * - 사설 루트 CA(homelab-root-ca.crt) 자동 감지 및 Node/Java SSL 신뢰 주입
 * - Node.js 24+ --use-system-ca 플래그 자동 승격으로 인증서 에러 방지
 * - macOS 환경: Java SonarScanner JRE를 위해 KeychainStore JVM 옵션 주입
 * - @sonar/scan을 통한 정적 코드 분석 및 커버리지 업로드 실행
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// Node.js는 프로세스 기동(부팅) 시점에 CA 인증서를 로드하므로,
// 만약 --use-system-ca 없이 일반 node로 직접 실행된 경우 플래그를 붙여 자동 재실행(Self-spawn)합니다.
if (
  !process.execArgv.includes('--use-system-ca') &&
  !process.env._SPAWNED_WITH_SYSTEM_CA
) {
  const defaultCaPath =
    '/Users/limkeunhyeok/workspace/homelab-infra/certs/homelab-root-ca.crt';
  const caEnv =
    process.env.NODE_EXTRA_CA_CERTS ||
    (fs.existsSync(defaultCaPath) ? defaultCaPath : undefined);

  const env = { ...process.env, _SPAWNED_WITH_SYSTEM_CA: '1' };
  if (caEnv) {
    env.NODE_EXTRA_CA_CERTS = caEnv;
  }

  const result = spawnSync(
    process.execPath,
    ['--use-system-ca', ...process.execArgv, ...process.argv.slice(1)],
    {
      stdio: 'inherit',
      env,
    },
  );
  process.exit(result.status ?? 0);
}

import { scan } from '@sonar/scan';

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, 'utf-8');
  const env = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

async function main() {
  const rootDir = process.cwd();
  const envFile = path.resolve(rootDir, '.env');
  const envVars = loadEnvFile(envFile);

  // 1. 서버 주소 및 토큰 결정
  const serverUrl =
    process.env.SONAR_HOST_URL ||
    envVars.SONAR_HOST_URL ||
    'https://sonarqube.homelab.local';

  const token = process.env.SONAR_TOKEN || envVars.SONAR_TOKEN;

  if (!token) {
    console.error('❌ [SonarQube] SONAR_TOKEN이 설정되지 않았습니다.');
    console.error(
      '   .env 파일에 SONAR_TOKEN=<your_token>을 지정하거나 환경변수로 주입해 주세요.',
    );
    process.exit(1);
  }

  // 2. 홈랩 사설 루트 CA 인증서 확인 및 SSL 신뢰 주입
  const defaultCaPath =
    '/Users/limkeunhyeok/workspace/homelab-infra/certs/homelab-root-ca.crt';
  const caPath =
    process.env.SONAR_ROOT_CA_PATH ||
    envVars.SONAR_ROOT_CA_PATH ||
    defaultCaPath;

  const jvmOptions = [];

  if (fs.existsSync(caPath)) {
    console.log(`🔒 [SonarQube] 홈랩 사설 루트 CA 감지: ${caPath}`);

    // macOS 환경인 경우 시스템 키체인(System.keychain)을 Java Truststore로 연동
    if (process.platform === 'darwin') {
      jvmOptions.push('-Djavax.net.ssl.trustStoreType=KeychainStore');
    }
  } else {
    console.warn(`⚠️ [SonarQube] 사설 CA 파일을 찾을 수 없습니다: ${caPath}`);
  }

  console.log(
    `🚀 [SonarQube] 스캔 시작: ${serverUrl} (Project: my-space-frontend)`,
  );

  try {
    await scan({
      serverUrl,
      token,
      jvmOptions,
      options: {
        'sonar.host.url': serverUrl,
        'sonar.token': token,
      },
    });
    console.log(
      '✅ [SonarQube] 스캔 및 분석 리포트 업로드가 성공적으로 완료되었습니다.',
    );
  } catch (error) {
    console.error(
      '❌ [SonarQube] 스캔 실행 중 오류가 발생했습니다:',
      error.message || error,
    );
    process.exit(1);
  }
}

main();
