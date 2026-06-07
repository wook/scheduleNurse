# 슬기로운 수간호사 생활

병동 수간호사가 팀원 근무표를 작성하는 웹 애플리케이션 MVP입니다.

## 기능 (MVP)

- 이메일 / 비밀번호 회원가입 · 로그인
- Excel 업로드 → **01~06월 참고 + 7월_working, 8월_working 자동 편성**
- 웹에서 2개월 근무표 확인·수정
- Excel 다운로드 (`_working` 시트에 편성 결과 반영) → 구글 시트 확인

### 편성 규칙 (자동)

- **W**: Off 희망일 → 가능하면 Off 배정
- **Off Count**: 해당 월 공휴일(토·일·국경일) 수만큼 팀원별 Off 배정
- **E→D, N→D, N-Off-D** 패턴 금지
- **Day 3명 / Evening 3명 / Night 2명** (A·B·C 조별 배정)
- **HN**: M(주간) 또는 Off만
- **Night**: 월 최대 6회, 2일 연속(3일 연속 불가), 전월 마지막 N 이어서 편성
- **Evening**: 2~3일 연속 블록

## 로컬 실행 방법

### 1. 의존성 설치

```bash
npm install
cd server && npm install
cd ../client && npm install
cd ..
```

또는 루트에서:

```bash
npm install
npm install --prefix server
npm install --prefix client
```

### 2. 개발 서버 실행

```bash
npm run dev
```

- 프론트엔드: http://localhost:5173
- API 서버: http://localhost:3001

브라우저에서 **http://localhost:5173** 으로 접속하세요.

### 3. 사용 흐름

1. **회원가입** → **로그인**
2. 구글 시트에서 Excel(.xlsx)로 다운로드
3. **Excel 업로드 · 자동 편성** 클릭
4. 웹에서 7·8월 근무표 확인·수정 후 **저장**
5. **Excel 다운로드** → 구글 시트에 업로드해 확인

## Excel 시트 구조

| 시트명 | 내용 |
|--------|------|
| 01월 ~ 06월 | 기존 편성 (참고용) |
| 7월_working, 8월_working | 편성 대상 (W=Off희망, Off Count=공휴일 수) |

각 시트: 이름·조(A/B/C/HN) + 1~31일 열, 마지막 행 **Off Count**

## 기술 스택

- **Frontend**: React, TypeScript, Vite
- **Backend**: Express, TypeScript
- **DB**: JSON 파일 (로컬 `server/data/store.json`)

## 이후 배포 시

- `npm run build` 후 `npm start`로 프로덕션 서버 실행
- 환경 변수 `JWT_SECRET` 설정 권장
- 클라우드(DB, 호스팅)로 확장 가능
