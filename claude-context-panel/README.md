# claude-context-panel

Claude Code 세션의 **할 일 · 참조 링크 · 산출물 파일**을 터미널 한쪽에 실시간으로 띄우는 패널.

세션이 길어지면 앞에서 정한 것들이 스크롤 위로 밀려 올라간다. 아까 받은 링크, 지금 손대는 파일이
대화 어딘가에 있긴 한데 찾으려면 한참 올려야 한다. 세션을 여러 개 띄우면 그게 세션 수만큼 늘어난다.
이 패널은 그 둘만 뽑아 아래쪽 몇 줄에 고정해둔다.

할 일은 **직접 적은 것만** 다룬다. Claude Code 의 세션 태스크는 읽지 않는다 — 그쪽은 자체 요약이
터미널에 뜨므로 중복이다. 대신 배포 반영 확인처럼 **다음 세션까지 남아야 하는 것**을 여기 적어둔다.

```
CONTEXT  할 일 2  핀 3 · 파일 2 · a3f21c8e · 17:33:09
── 할 일 ─────────────────────────────────────────
☐ 배포 반영 확인 — 8/18 까지 안 들어가면 재검증 불가
☐ 값 체계 결정 — 문서 담당 협의 선행
── 핀 ────────────────────────────────────────────
▸ #1114 로거가 트래픽 방향을 반대로 기록함   https://tracker.example.com/tasks/1114
▸ #1120 캐시가 안 갱신돼 값이 어긋남         https://tracker.example.com/tasks/1120
▸ 초안 #1114 회신 댓글   /tmp/scratch/draft-1114-comment.md
── 파일 ──────────────────────────────────────────
✎ collector/receiver.py
✎ tests/test_receiver.py
```

링크와 파일은 **`Cmd`(또는 `Ctrl`) + 클릭으로 바로 열린다.** OSC 8 하이퍼링크라 화면에는 짧은 이름만
보이고 전체 경로는 링크에 숨어 있어서, 패널이 좁아도 레이아웃이 깨지지 않는다.

## 상한

패널은 한 화면에 들어가야 읽힌다. 그래서 `context-add` 는 쓸 때마다 개수를 재고, **핀 12줄 · 할 일 8줄**을
넘기면 가장 오래된 줄(맨 위 줄)을 `.panel-context.archive` 로 옮기고 그 사실을 출력한다. 지워지는 것이
아니라 밀려나는 것이고, `context-add --archive` 로 언제든 본다. 상한은 `CONTEXT_PIN_MAX`·`CONTEXT_TODO_MAX`
환경변수로 바꾼다. "언제 마지막으로 봤나"는 알 수 없으므로 기준은 오래된 순서 하나다.
archive 는 `--clear` 로도 지워지지 않는다. 되돌리려면 archive 에서 줄을 복사해 다시 `context-add` 한다.

## Claude Code mod 로 띄우기 (권장)

`mod/` 는 같은 화면을 Claude Code 입력창 바로 위 band 로 그리는 Claude Code mod 다. Claude Code 프로세스 안에서
그리므로 탭과 세션을 잇는 링크가 필요 없고, 터미널 분할이나 SessionStart 훅도 필요 없다. 할 일과 핀은
`context-add` 가 쓰는 같은 `.panel-context` 를 읽고, 파일 칸은 도구 호출을 받아 채운다(세션을 재개하면
대화 기록에서 다시 만든다). 고르는 규칙은 아래 「파일」 절을 따르되, mod 는 셸 명령에서 **써지는 곳**(`>` 대상,
`cp`·`mv` 목적지, `tee`·`touch` 인자)만 잡고 같은 명령의 `cd` 경로나 입력 파일, 폴더는 뺀다.

```
claude plugin marketplace add <이 레포>/claude-context-panel/mod
claude plugin install context-pane@context-panel --scope user
```

`/ctx` 를 누를 때마다 펼침 → 접힘(머리줄 한 줄만) → 숨김 순서로 바뀐다. 머리줄 맨 앞의 `▾ 접기`/`▸ 펼치기` 는 펼침과
접힘만 오간다(클릭은 `tui` 가 `fullscreen` 일 때). 섹션마다 머리줄(`▾ ── 할 일 ──`)도 접기 버튼이라, 누르면 그 섹션만
`▸ 핀 (7)` 처럼 한 줄로 접히고 남은 줄은 펼친 섹션이 나눠 갖는다. 새 band 는 상황·할 일만 펼치고 핀·파일은 접힌 채 시작한다(`CONTEXT_PANEL_FOLDED=pin,file` 이 기본, 빈 값이면 전부 펼침). 키보드로는 `/ctx todo`·`/ctx pin`·`/ctx file` 이
그 섹션을 접고 펼친다(기본 화면에서 버튼은 `ctrl+x tab` 으로 band 에 포커스를 준 뒤 Enter). 전체가 접혀 있으면 섹션
상태와 무관하게 머리줄만 보이고, 다시 펼치면 섹션은 접어 둔 그대로다.

머리줄 바로 아래에는 「상황」 섹션(`▾ ── 상황 ──` 아래 `▶ 테스트 작성 중`)으로 세션이 **지금까지 무엇을 해 왔는지** 최대 3줄이 뜬다(첫 줄에 `▶`). 다른 섹션처럼 머리줄을 누르거나 `/ctx now` 로 접고(`▸ 상황`), 전체가 접혀 있으면 머리줄 끝에 붙는다.
`context-add --now "<시작>" "<진행>" "<지금>"`(인자 하나가 한 줄, 3줄까지)이나 한 줄짜리 `/now <문구>` 로 정하고(문구 없이 치면
현재 값을 보여 준다), `context-add --now ""` 로 지운다. Claude 는 `context_add` 도구의 `now` action 으로 정한다(text 의 줄마다
한 줄, 빈 text 면 지움). `.panel-context` 의 `now:` 줄들로 저장되며, 새 값은 첫 `now:` 줄 자리에 들어가고 나머지 옛 줄은 빠진다. 핀 상한·`--rm`·고르기 목록·archive
에는 들어가지 않는다. 인자 없는 `context-add` 목록에는 번호와 함께 보이지만 `--rm` 으로는 지울 수 없다.

할 일과 핀은 `/todo`·`/done`·`/pin`·`/unpin` 커맨드로 직접 넣고 빼며,
Claude 는 `context_add` 도구로 같은 일을 한다. 내용 없이 `/done`·`/unpin` 을 치면 band 가 고르기 모드가 되어 줄을
누르거나 `a`~`l` 키로 지운다. 지운 줄은 `.panel-context.archive` 에 남고, 고르기 모드의 `[ 지운 것 ]` 에서 되살린다.
둘 다 `mod/bin/context-add`(이 폴더 `context-add` 로의 링크)를 부른다.
폴더에서 바로 읽으므로 코드를 고친 뒤 `/reload-plugins` 하면 반영된다.
테스트는 `claude plugin test claude-context-panel/mod` 와 `bash claude-context-panel/mod/tests/context-add.test.sh`.

## 요구 사항

- Python 3.7+ (표준 라이브러리만 사용)
- Claude Code — 세션 디렉토리(`~/.claude/tasks/`)와 트랜스크립트(`~/.claude/projects/`)를 읽는다
- 링크 클릭은 OSC 8을 지원하는 터미널에서 동작한다. 미지원 터미널에서도 화면은 정상이고 클릭만 안 된다

## 설치

```bash
git clone https://github.com/hcpak/dev-tools.git ~/dev-tools
mkdir -p ~/bin
for f in context-panel context-panel-split context-panel-ensure context-panel-link context-add; do
  ln -sf ~/dev-tools/claude-context-panel/$f ~/bin/$f
done
```

`~/bin` 이 `PATH` 에 없다면 추가한다.

## 사용법

### 패널 띄우기

```bash
context-panel                  # 이 탭의 세션을 따라간다 (context-panel-link 훅 필요)
context-panel --session <id>   # 특정 세션에 고정 (id 앞부분만 써도 된다)
context-panel --once           # 한 번만 출력하고 종료
context-panel -i 3             # 갱신 주기(초), 기본 5
```

스크립트를 고치면 **실행 중인 패널이 스스로 재시작한다.** 다시 띄울 필요가 없다.

### 링크·메모 꽂기

```bash
context-add "#1114 로거 방향 오분류  https://tracker.example.com/tasks/1114"
context-add --add  "초안  /tmp/scratch/draft.md"
context-add --todo "배포 반영 확인 — 8/18 까지"
context-add                                  # 현재 목록 (번호와 함께)
context-add --done "배포 반영"                # 끝난 할 일을 지운다
context-add --rm   2                          # 핀·파일 줄을 지운다
context-add --now  "시작" "진행" "지금"      # 상황 최대 3줄 (앞의 값을 대체, "" 면 지움)
context-add --clear
```

`--todo` 는 `할 일` 칸에 `☐` 로, 나머지는 `핀` 칸에 `▸` 로 붙는다.
(내부적으로는 줄 앞에 `todo:` 를 붙여 구분한다 — `.panel-context` 를 직접 편집할 때도 같다.) URL은 폭이 모자라도 **잘리지 않는다** — 대신 설명을 버린다.
링크 끝이 한 글자만 날아가도 다른 페이지로 가버리기 때문이다.

**넣은 것은 되돌릴 수 있어야 한다.** 할 일은 끝나는데, 지울 방법이 없으면 패널에 끝난 일이 쌓이고
그러면 패널을 안 보게 된다. `--done` 과 `--rm` 은 인자 없이 실행했을 때 나오는 **번호**나 **부분
문자열**로 한 줄을 지목한다. 못 찾거나 둘 이상에 걸리면 지우지 않고 후보를 보여준다 — 무엇을 지울지
추측하지 않는다.

한 번의 실행은 한 줄만 쓴다. `--add A --add B` 처럼 여러 개를 붙여 보내면 예전에는 전부 한 줄로
이어져 읽을 수 없는 항목이 됐다. 지금은 거부한다. 모르는 옵션도 마찬가지다 — `--help` 오타가
컨텍스트로 기록되지 않는다.

### 파일

세션에서 다룬 파일이 올라오는데, **만든 것과 열어본 것을 기호로 구분한다.**

| 기호 | 뜻 | 언제 |
| --- | --- | --- |
| `✎` | 만들거나 고침 | Write·Edit, 그리고 `cp`·`mv`·`touch`·`tee`·리다이렉션 같은 **파일을 만드는 명령** |
| `👁` | 열어서 봄 | Read — 결과를 확인하거나 참고로 붙든 파일 |

같은 파일을 만들고 나서 확인차 다시 열었으면 `✎` 로 남는다. 만든 사실이 먼저다.
한 디렉토리 안에서는 만든 것이 위, 열어본 것이 아래로 붙는다.

⚠️ **`cat`·`grep`·`sed -n` 같은 조회 명령에 나온 경로는 안 잡는다.** 환경 파일을 매번 읽는 것처럼
스쳐 지나가는 참조가 대부분이라, 그것까지 담으면 목록이 재료로 가득 찬다. Read 는 파일 하나를
지목해서 여는 행위라 성격이 다르다.

나머지는 이렇게 거른다.

| 거르는 것 | 방법 |
| --- | --- |
| 홈 밖 · 임시 디렉토리 | 홈 아래 경로만 수집 |
| 어시스턴트 내부 파일 | `~/.claude/`, `~/bin/` 제외 |
| 저장소 부속 파일 | `README.md`, `LICENSE`, `CHANGELOG.md`, `.gitignore` 제외 |

같은 디렉토리의 파일은 한 덩어리로 모이고, 덩어리 순서와 그 안의 순서는 최근에 만진 순이다.
`posts/` 와 `images/` 가 줄마다 번갈아 나오면 훑기 어렵지만, 블록으로 뭉치면 한눈에 들어온다.

파일이 많아도 **핀과 할 일을 밀어내지 않는다.** 각 칸은 화면 높이를 나눠 갖고, 살아남은 칸은
최소 한 줄을 보장받는다. 다 못 보여주는 칸은 제목에 `파일 3/12` 처럼 몇 개 중 몇 개인지 적는다.

⚠️ **셸로 파일을 만들 때는 변수 없는 리터럴 절대 경로를 쓴다.** 상대 경로(`out.png`)는 물론이고
**셸 변수를 낀 경로(`$PWD/out.png`, `$DIR/x.md`)도 안 잡힌다** — 기록에는 변수가 풀리기 전
문자열이 남기 때문이다. `mv`·`git mv` 로 이름을 바꾸는 경우도 같은 함정이다: 옛 경로는 파일이
사라져 목록에서 빠지고, 새 경로를 리터럴로 적지 않으면 등록이 안 된다. 놓쳤다면
`touch /절대/경로` 로 재등록하면 된다.

## 설정

| 환경 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `CONTEXT_PANEL_PIN_LABEL` | `핀` | 첫 칸 제목. 쓰는 이슈 트래커 이름 등으로 바꾼다 |
| `CONTEXT_PANEL_UTC_OFFSET` | `9` | "오늘" 판정에 쓰는 시간대 offset |

## 터미널 분할해서 띄우기 (선택)

`context-panel-split` 은 [Orca](https://orca.computer) 터미널에서 현재 pane 을 나눠 아래쪽에 패널을 띄운다.

```bash
context-panel-split
```

다른 터미널을 쓴다면 이 스크립트 대신 **직접 창을 나눈 뒤 `context-panel` 을 실행**하면 된다.
패널 본체는 특정 터미널에 의존하지 않는다.

### 슬래시 커맨드로 쓰기 (선택)

[`commands/context-split.md`](commands/context-split.md) 를 `~/.claude/commands/` 에 복사하면
Claude Code 안에서 `/context-split` 으로 패널을 붙일 수 있다.

### 세션을 시작하면 알아서 뜨게 하기 (선택)

훅 두 개를 걸어두면 손으로 띄울 일이 없어진다. `~/.claude/settings.json` 에 추가한다.

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [
        { "type": "command", "command": "$HOME/bin/context-panel-link" },
        { "type": "command", "command": "$HOME/bin/context-panel-ensure" }
      ]}
    ]
  }
}
```

`context-panel-link` 는 지금 세션을 이 탭에 기록한다. `--session` 없이 띄운 패널이 이 링크를 보고
탭의 세션을 따라간다.

`context-panel-ensure` 는 패널을 **그 세션에 고정해서**(`--session`) 띄우고, **없거나 다른 세션에
고정돼 있을 때만** 창을 나눈다. 세션을 다시 시작할 때마다 pane 이 쌓이면 안 되므로 살아 있는
패널을 먼저 확인하고, 같은 세션이면 그대로 두고 다른 세션이면 닫은 뒤 새로 띄운다. Orca 를 쓸 수
없는 환경에서는 조용히 아무것도 하지 않는다 — 패널 때문에 세션 시작이 막히면 안 되기 때문이다.

고정하는 이유는 **탭 링크가 조용히 낡기 때문**이다. Orca 를 업데이트하면 앱이 탭을 다시 만들고,
그 사이 링크가 남의 세션을 가리키게 되면 탭을 따라가는 패널은 **옆 세션의 핀을 내 것처럼**
멀쩡히 보여준다. 고정하면 그 오표시 대신 pane 을 다시 나누는 비용을 치른다. 헤더 오른쪽에 늘
세션 ID 앞 8자가 찍히므로, 내 세션이 맞는지는 거기서 확인한다.

## 잘 안 될 때

**「세션 미상」 이라고만 뜬다**

이 탭이 어느 세션 것인지 몰라서 **일부러 아무것도 안 보여주는 상태**다. 탭 링크가 없고
`--session` 도 안 준 경우인데, 이때 가장 최근 세션으로 대신 채우면 **옆 세션의 핀이 내 것처럼
보인다.** 맞아 보이는데 틀린 화면이 빈 화면보다 나쁘므로 폴백하지 않는다.

`context-panel-link` 훅을 걸거나(아래 참고), `context-panel --session <세션 id>` 로 직접 지정한다.

**칸이 하나도 안 보인다**

빈 칸은 아예 그리지 않는다. 꽂은 핀도 없고 만든 파일도 없으면 `(기록된 것 없음)` 만 뜨는 게 정상이다.
그런데도 뭔가 빠진 것 같다면 순서대로 본다.

1. `context-add` 를 인자 없이 실행해 현재 목록을 확인한다. 여기 있는데 화면에 없으면 렌더링 문제다
2. 목록도 비어 있으면 **패널이 보는 세션이 내 세션이 아닐 수 있다.** 대화가 백그라운드 작업으로
   넘어가면 세션 ID가 바뀐다. `context-panel --session <현재 세션 id>` 로 확인해본다
3. 그래도 비어 있으면 `context-panel --once` 로 렌더링 자체를 확인한다

**파일 칸에 방금 만든 파일이 없다**

셸에서 상대 경로로 만들었을 가능성이 높다. 위 「파일」 절의 주의를 참고한다.
읽기만 한 파일과 구분하려고 **파일을 만드는 것처럼 보이는 명령**에서만 경로를 줍기 때문에,
출력 경로를 플래그로 넘기는 낯선 도구는 놓칠 수 있다.

**패널이 여러 개 쌓인다**

`context-panel-ensure` 대신 `context-panel-split` 을 훅에 걸면 세션을 시작할 때마다 창이 나뉜다.
훅에는 `ensure` 를 쓴다.

**링크를 눌렀는데 다른 페이지가 열린다**

패널 폭이 너무 좁아 URL이 잘렸을 때 생기던 문제로, 지금은 그런 경우 설명을 버리고 URL을 남긴다.
그래도 발생하면 pane 을 조금 넓혀본다.

## 라이선스

MIT
