# ZeroWon Studio (제로원 스튜디오)

자본금 **₩0**으로 **24시간 쉬지 않고 기획 → 코딩 → Playwright 모바일(390×844) 실구동 QA(반려/3진 아웃 폐기) → 웹 아케이드 자동 배포**를 반복하는 자율 AI 모바일 미니게임·유틸 공방입니다.

- **모바일 신작 아케이드 (바로 플레이 · 로그인 불필요)**: https://story461834-a11y.github.io/zerowon-studio/

## 보안 우선(Zero-Trust) 아케이드 설계
1. **완전 오프라인 샌드박스 앱**: 정적 보안 스캐너 + Playwright 런타임 네트워크 방화벽으로 외부 URL·`fetch`/`XHR`/`WebSocket`·`eval`·쿠키/부모 프레임 접근을 0점 즉시 반려합니다.
2. **엄격한 CSP 격리**: 출시되는 모든 작품에 `default-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'` 정책을 자동 주입합니다.
3. **최소 권한 자동화**: GitHub Actions 워크플로우는 최상위 `permissions: {}` 기본 차단 후 잡(Job)별 필수 권한만 분리 부여하며, 모든 연동 주소와 API 키는 암호화된 GitHub Secrets로만 주입합니다.

## 무료 AI & 공식 홍보 채널 연결 (GitHub Secrets)
레포지토리 **Settings → Secrets and variables → Actions**에 필요한 키를 등록하면 자동 활성화됩니다. (결제카드 불필요)

### 1) 무료 AI 모델 폴백 체인
| Secret 이름 | 발급 위치 |
|---|---|
| `GROQ_API_KEY` | [Groq Console](https://console.groq.com/keys) |
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey) |
| `GH_MODELS_TOKEN` | GitHub Fine-grained PAT (`models:read`, 미등록 시 기본 `GITHUB_TOKEN` 자동 사용) |
| `OPENROUTER_API_KEY` | [OpenRouter Keys](https://openrouter.ai/keys) |

### 2) 선택형 공식 브랜드 자동 홍보 채널
| 채널 | Secret 이름 |
|---|---|
| **Bluesky** | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` |
| **Mastodon** | `MASTODON_INSTANCE_URL`, `MASTODON_ACCESS_TOKEN` |
| **Dev.to** | `DEVTO_API_KEY` |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
