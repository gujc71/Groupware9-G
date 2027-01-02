# Groupware9-G

> 본 프로젝트는 기존에 개발한 그룹웨어([Groupware9-N](https://github.com/gujc71/Groupware9-N))를 문서화한 뒤, 해당 문서를 바탕으로 **Google AI Studio**를 활용해 재개발한 웹 애플리케이션입니다.

사내 협업, 전자결재, 일정·자원 예약, 근태·휴가, 프로젝트 관리, 실시간 메신저, 메일, 주소록 및 시스템 관리를 하나로 통합한 **한국어 엔터프라이즈 그룹웨어** 웹 애플리케이션입니다.

클래식 **Groupware 9 (SB Admin 2)** 스타일의 담백하고 직관적인 UI를 바탕으로 React + Vite + Express + TypeScript 풀스택 구조로 구성되어 있습니다.

다음 접속 정보를 이용하여 Groupware9을 사용해 볼 수 있습니다.

- **서버**: [groupware9-g.ai.studio](https://groupware9-g.ai.studio)
- **계정**: `demo_emp_01` ~ `demo_emp_20`
- **비밀번호**: 계정과 동일

---

## 주요 기능

- **대시보드 (메인 홈)**
  - 최근 공지·게시글, 결재 대기 현황, 일정·근태 요약 및 빠른 이동 제공
- **게시판**
  - 계층형 게시판 그룹 트리 지원
  - 게시글 작성/수정/삭제, 임시저장, 필독 공지 알림, 조회수
  - 계층형 댓글·답글 (부모-자식 트리 정렬)
- **전자결재**
  - 기안 양식 선택 및 기안 작성
  - 결재 문서함, 기안 문서함, 참조·공람함, 수신 문서함, 부서 문서함
  - 부재·대결 설정 및 관리자 전체 문서 관리
- **일정관리 & 자원 예약**
  - 개인/공유 일정 등록 및 알림 스케줄링
  - 회의실·차량 등 사내 자원 예약 관리
- **근태·휴가**
  - 내 근태 현황 및 출퇴근 기록
  - 연차·휴가 신청 및 현황 관리
  - 부서장·근태 관리자용 부서 근태 현황
- **프로젝트**
  - 프로젝트 목록 및 템플릿 관리
  - 본문 인라인 상세 화면에서 **칸반 보드 · 리스트 · 간트(일정) 뷰** 지원
  - 일감(Task) CRUD, 담당자/상태/진행률 관리 및 **내 업무** 모아보기
- **실시간 메신저**
  - WebSocket(`/messengerWs`) 기반 실시간 메시징 및 접속 상태(온라인/자리비움/회의/휴가 등) 표시
  - 예약 메시지 발송 백그라운드 스케줄러
  - 플로팅 채팅 창 및 전체 메신저 화면 지원
- **메일**
  - 데모 데이터 미포함 — 개인 **IMAP/SMTP 계정 등록 후** 활성화
  - 메일 계정 비밀번호 암호화 저장, 서버 주소/포트 검증, 로그아웃 시 삭제 옵션 지원
- **주소록 & 사용자 조회**
  - 사내 조직/사용자 검색 및 외부 연락처 관리
- **관리자 센터**
  - 운영·결재·근태·자원·보안 통계 (Chart.js)
  - 부서 트리 및 사용자 관리 (RBAC 권한: 조직 `O`, 게시판 `B`, 결재 `S`, 근태 `T`, 자원 `R`)
  - 게시판 그룹, 결재 양식, 연차·근무시간, 자원, 공휴일 관리
  - 감사 로그, 메신저 관리, 보안 설정(OTP 등), 화면/메뉴 설정, 시연 데이터 관리

> 상세 사용 방법은 [사용자 매뉴얼](./docs/user-manual.md) 및 [관리자 매뉴얼](./docs/admin-manual.md)에서 확인할 수 있습니다.

---

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Chart.js, DOMPurify |
| **Backend** | Node.js, Express 4, `ws` (WebSocket), `tsx` |
| **Data Storage** | 로컬 JSON 파일 기반 (`data/groupware9.json`, `data/sessions.json`) |

---

## 프로젝트 구조

```text
.
├── server.ts                 # Express + Vite 미들웨어 + WebSocket 서버 진입점
├── server/
│   ├── crypto.ts             # 암호화 및 호스트 검증 유틸리티
│   ├── dates.ts              # 날짜/시간 헬퍼
│   ├── store.ts              # JSON 저장소 및 세션(SHA-256 해시) 관리
│   ├── types.ts              # 백엔드 공용 타입 정의
│   ├── ws.ts                 # /messengerWs WebSocket 서버 및 상태 브로드캐스트
│   └── routes/               # 모듈별 REST API 라우터
│       ├── admin.ts
│       ├── attend.ts
│       ├── auth.ts
│       ├── board.ts
│       ├── common.ts         # 인증/세션 쿠키·CSRF 검증 미들웨어
│       ├── contact.ts
│       ├── mail.ts
│       ├── messenger.ts
│       ├── project.ts
│       ├── schedule.ts
│       └── sign.ts
├── src/
│   ├── api.ts                # API 클라이언트 및 WebSocket 연결 헬퍼
│   ├── App.tsx               # 인증 복원, 해시 라우팅 및 메인 레이아웃 연결
│   ├── i18n.ts               # 다국어 텍스트 헬퍼
│   ├── index.css             # Tailwind v4 전역 테마 토큰 및 기본 스타일
│   ├── types.ts              # 프론트엔드 공용 타입
│   └── components/           # 도메인별 UI 컴포넌트
│       ├── admin/
│       ├── attend/
│       ├── auth/
│       ├── board/
│       ├── contact/
│       ├── dashboard/
│       ├── layout/
│       ├── mail/
│       ├── messenger/
│       ├── project/
│       ├── schedule/
│       ├── sign/
│       └── ui/
├── data/                     # 런타임 데이터 파일 저장 디렉터리
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 시작하기

### 1. 요구 사항

- **Node.js** 18 이상 권장 (ES Module, `tsx` 지원)
- npm (또는 Bun)

### 2. 설치

```bash
npm install
```

### 3. 환경 변수 설정

`.env.example`을 복사하여 `.env` 파일을 생성하고 필요한 값을 설정합니다.

```bash
cp .env.example .env
```

| 변수명 | 설명 | 필수 여부 |
| --- | --- | --- |
| `PORT` | 서버 실행 포트 (기본값: `3000`) | 선택 |
| `APP_URL` | 서비스 배포 URL | 선택 |
| `APP_SECRET` | 민감 정보(OTP 시크릿, 메일 비밀번호 등) 암호화 키 (미설정 시 런타임 임시 키 자동 생성) | 권장(운영) |
| `GEMINI_API_KEY` | 서버 측 Gemini API 연동 시 사용 | 선택 |

> 운영 환경에서는 재시작 후에도 암호화된 데이터가 유지되도록 `APP_SECRET`을 고정된 임의 문자열로 설정하는 것을 권장합니다.

### 4. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 `http://localhost:3000`으로 접속합니다.

### 5. 프로덕션 빌드 및 실행

```bash
npm run build
NODE_ENV=production npm run start
```

### 6. 타입 검사

```bash
npm run lint
```

---

## 사용 가능한 스크립트

| 명령어 | 설명 |
| --- | --- |
| `npm run dev` | `tsx server.ts`로 개발 서버(Express + Vite 미들웨어 + WebSocket) 실행 |
| `npm run build` | Vite 프로덕션 번들 빌드 (`dist/`) |
| `npm run start` | 서버 실행 (`tsx server.ts`) |
| `npm run preview` | 빌드 결과 미리보기 (`vite preview`) |
| `npm run lint` | TypeScript 타입 검사 (`tsc --noEmit`) |
| `npm run clean` | `dist` 및 `server.js` 삭제 |

---

## 인증 및 보안 설계

- **세션 관리**: `HttpOnly; Secure; SameSite=None; Partitioned` 쿠키(`gw9_sid`) 기반 인증 및 새로고침(F5) 세션 복원
- **세션 저장**: 원본 토큰이 아닌 **SHA-256 해시 키**로 `data/sessions.json`에 저장
- **CSRF 방어**: 쿠키 인증 상태 변경 요청에 대한 `X-Requested-With` 등 CSRF 검증 적용
- **WebSocket 인증**: `/messengerWs` 연결 시 세션 쿠키 또는 토큰 검증, 다른 경로의 WebSocket 업그레이드 요청과는 `noServer` 필터링으로 분리
- **XSS 방어**: 사용자 HTML 콘텐츠는 `DOMPurify`를 통해 정제하여 렌더링
- **접근 제어**: 관리자 메뉴 및 API에 대한 역할(`userRole`) 및 세부 권한(`adminPerm`) 검증

---

## 참고 사항

- **Git 커밋 주의**: `data/groupware9.json`과 `data/sessions.json`에는 운영 데이터 및 세션 해시가 저장됩니다. 공개 저장소 배포 시 민감한 운영 데이터나 세션 파일이 커밋되지 않도록 `.gitignore`에 추가하는 것을 권장합니다.
- **로컬 HTTPS 환경**: 세션 쿠키에 `Secure` 속성이 적용되어 있으므로, 일반 HTTP `localhost` 이외의 환경에서는 HTTPS(리버스 프록시 등) 구성을 권장합니다.
- **메일 기능**: 메일 메뉴는 데모 데이터를 제공하지 않으며, 사용자가 개인 IMAP/SMTP 계정을 등록해야 동작합니다.
