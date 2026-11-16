# dooray-session-refresh

[dooray-cli](https://www.npmjs.com/package/@bifos/dooray-cli) 를 웹 로그인 세션 방식(`auth-mode web`)으로 쓸 때,
Dooray Messenger 데스크톱 앱이 가진 `SESSION` 쿠키를 CLI 에 넣는다.

웹 세션 방식은 API 키 대신 브라우저 로그인 쿠키로 인증한다. 쿠키는 세션이 끝나면 바뀌어서 그때마다 다시 넣어야
하는데, 개발자 도구에서 손으로 복사하면 클립보드와 화면을 거친다. 이 스크립트는 Messenger 앱의 쿠키 DB 에서
값을 읽어 `dooray config set session-cookie -` 의 표준 입력으로 바로 넘긴다. 값은 화면, 명령 인자, 셸 기록 어디에도
남지 않고 CLI 가 macOS 키체인에 저장한다.

## 요구 사항

- macOS, `sqlite3`
- `dooray` CLI (`npm install -g @bifos/dooray-cli`)
- Dooray Messenger 앱이 켜져 있고 로그인돼 있을 것 — 앱을 끄면 그 세션도 끝난다

## 사용

처음 한 번은 테넌트(Dooray 웹 주소 `https://<테넌트>.dooray.com` 의 앞부분)를 같이 넘긴다.

```bash
DOORAY_TENANT=<테넌트> dooray-session-refresh
```

그다음부터는 저장된 테넌트를 그대로 쓴다. `dooray` 명령이 종료 코드 2(세션 만료)로 끝나면 다시 돌린다.

```bash
dooray-session-refresh
```

| 종료 코드 | 뜻 |
| --- | --- |
| 0 | 쿠키를 넣었다 |
| 2 | 테넌트가 설정돼 있지 않다 — `DOORAY_TENANT` 를 주고 다시 실행 |
| 3 | 쿠키가 없다 — Messenger 앱이 꺼져 있거나 로그아웃 상태 |

## 함정 (실측)

- **Messenger 앱이 쿠키 DB 를 잠그고 있다.** 원본을 바로 읽지 않고 `sqlite3 .backup` 으로 복사본을 만들어 읽는다.
- **`dooray config get` 은 `tenant-name` 을 읽지 못한다**(dooray-cli 0.33.1). 테넌트 설정 여부는
  `~/.dooray/config.json` 의 `tenantName` 으로 본다.
- `SESSION` 쿠키는 로그인한 계정의 모든 권한을 가진다. 출력하거나 파일로 남기지 않는다.
