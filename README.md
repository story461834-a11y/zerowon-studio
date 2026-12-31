# ZeroWon Studio (제로원 스튜디오)

자본금 **₩0**으로 **24시간 쉬지 않고 기획 → 코딩 → 크로스-AI 3라운드 적대적 검수·반박 토론 + Playwright 모바일(390×844) 실구동 QA → 웹 아케이드 자동 배포**를 반복하는 자율 AI 모바일 미니게임·유틸 공방입니다.

- **모바일 신작 아케이드 (바로 플레이 · 로그인 불필요)**: https://zerowon-arcade.cloud.run

## 크로스-AI 적대적 검수 위원회 (AI vs AI 공방전)
단일 AI가 자기 코드를 긍정적으로 자화자찬하는 편향을 원천 차단합니다.
1. **1라운드 (타사 AI 검사관 맹공 — QA 테라)**: 개발자 민수가 사용한 AI 벤더(예: GPT)를 자동 배제하고 **반드시 다른 벤더의 AI(예: Qwen / Claude / DeepSeek / Llama / Mistral)**가 코드·실구동 데이터·중복작(Anti-Slop)을 공격합니다.
2. **2라운드 (개발자 AI 정면 반박 — 리드개발 민수)**: 테라의 공격 논점을 코드 근거로 반박(오판 지적) 또는 수용하고 구체적 개선안을 제시합니다.
3. **3라운드 (제3의 AI 심판관 최종 판결 + 성장 교훈)**: 제3의 모델이 양측 주장을 Playwright 객관적 결과와 대조해 채택/기각을 선고하고, 다음 프로젝트에 자동 누적되는 **사내 성장 교훈**을 기록합니다.

## 보안 우선(Zero-Trust) 아케이드 설계
1. **완전 오프라인 샌드박스 앱**: 정적 보안 스캐너 + Playwright 런타임 네트워크 방화벽으로 외부 URL·`fetch`/`XHR`/`WebSocket`·`eval`·쿠키/부모 프레임 접근을 0점 즉시 반려합니다.
2. **엄격한 CSP 격리**: 출시되는 모든 작품에 `default-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'` 정책을 자동 주입합니다.
3. **최소 권한 자동화**: GitHub Actions 워크플로우는 최상위 `permissions: {}` 기본 차단 후 잡(Job)별 필수 권한만 분리 부여하며, 모든 연동 주소와 API 키는 암호화된 GitHub Secrets로만 주입합니다.

## 다중 AI 모델 & 공식 홍보 채널 연결 (GitHub Secrets)
레포지토리 **Settings → Secrets and variables → Actions**에 원하는 키를 등록하면 해당 AI 벤더가 크로스-AI 위원회에 자동 합류합니다.

### 1) 크로스-AI 두뇌 풀 (₩0 무료 티어 우선 · 추가할수록 더 다양한 AI끼리 토론!)
| Secret 이름 | 참여 AI 계열 | 비고 |
|---|---|---|
| `GROQ_API_KEY` | **GPT (`gpt-oss-120b`) + Qwen (`qwen3.8-27b`) + Llama** | 무료 · 카드 불필요 (기본 교차 토론 즉시 작동) |
| `OPENROUTER_API_KEY` | **DeepSeek + Meta Llama + Mistral + Qwen + Gemma (`:free`)** | 무료 · 카드 불필요 (가장 추천 — 1키로 다수 벤더 즉시 합류!) |
| `MISTRAL_API_KEY` | **Mistral (`mistral-small`, `codestral`)** | 무료 Experiment 티어 지원 |
| `GEMINI_API_KEY` | **Google Gemini (`gemini-2.5-flash`)** | Google AI Studio 무료 티어 |
| `ANTHROPIC_API_KEY` | **Anthropic Claude (`claude-sonnet-4-5`, `haiku`)** | 선택 (유료 크레딧 보유 시) |
| `OPENAI_API_KEY` | **OpenAI GPT (`gpt-4.1-mini`)** | 선택 (유료 크레딧 보유 시) |
| `PERPLEXITY_API_KEY` | **Perplexity (`sonar`)** | 선택 |
| `GH_MODELS_TOKEN` | **GitHub Models** | 미등록 시 Actions 기본 `GITHUB_TOKEN` 자동 활용 |

### 2) 선택형 공식 브랜드 자동 홍보 채널
| 채널 | Secret 이름 |
|---|---|
| **Bluesky** | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` |
| **Mastodon** | `MASTODON_INSTANCE_URL`, `MASTODON_ACCESS_TOKEN` |
| **Dev.to** | `DEVTO_API_KEY` |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
