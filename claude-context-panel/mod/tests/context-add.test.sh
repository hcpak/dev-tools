#!/usr/bin/env bash
# Checks of bin/context-add against a throwaway HOME: bash plugins/context-pane/tests/context-add.test.sh
set -uo pipefail
cli="$(cd "$(dirname "$0")/.." && pwd)/bin/context-add"
export HOME; HOME=$(mktemp -d); export CLAUDE_CODE_SESSION_ID=test-session
file="$HOME/.claude/tasks/test-session/.panel-context"
fail=0
check() { if [[ "$2" -eq 0 ]]; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi; }
archived() { cut -f2- "$file.archive" 2>/dev/null; }

"$cli" --todo "보고서 보내기" >/dev/null
"$cli" --add "초안 https://x.test/1" >/dev/null
"$cli" --done "보고서" >/dev/null
archived | grep -qx $'완료\ttodo: 보고서 보내기'; check "--done keeps the finished todo in the archive, marked 완료" $?
"$cli" --rm 1 >/dev/null
archived | grep -qx $'삭제\t초안 https://x.test/1'; check "--rm keeps the removed line in the archive, marked 삭제" $?
[[ ! -s "$file" ]]; check "both lines left the panel" $?
cut -f1 "$file.archive" | grep -qE '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$'; check "each archive line starts with its time" $?

CONTEXT_TODO_MAX=1 "$cli" --todo a >/dev/null; CONTEXT_TODO_MAX=1 "$cli" --todo b >/dev/null
archived | grep -qx $'밀려남\ttodo: a'; check "a line pushed out by the cap is marked 밀려남" $?

"$cli" --done "없는 것" >/dev/null 2>&1
[[ $(wc -l < "$file.archive") -eq 3 ]]; check "a refused removal archives nothing" $?

# Two removals at once (two quick presses, a hook and the person) must not lose a line:
# every line is either still in the panel or in the archive, never both, never neither.
lost=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
    rm -f "$file" "$file.archive"
    for t in aaa bbb ccc; do "$cli" --todo "$t" >/dev/null; done
    "$cli" --done 1 >/dev/null 2>&1 & "$cli" --done 2 >/dev/null 2>&1 & wait
    left=$(sed 's/^todo: //' "$file"); gone=$(cut -f3 "$file.archive" | sed 's/^todo: //')
    all=$(printf '%s\n%s\n' "$left" "$gone" | sed '/^$/d' | sort | tr '\n' ' ')
    [[ "$all" == "aaa bbb ccc " ]] || lost=$((lost + 1))
done
[[ $lost -eq 0 ]]; check "two removals at once lose nothing ($lost of 10 runs did)" $?

# --now replaces all earlier now lines: the new ones take the first one's place.
rm -f "$file" "$file.archive"
"$cli" --add "pin one" >/dev/null
"$cli" --now "first try" >/dev/null
"$cli" --todo "todo one" >/dev/null
"$cli" --now "writing tests" >/dev/null
[[ $(grep -c '^now:' "$file") -eq 1 ]] && grep -qx 'now: writing tests' "$file"; check "--now replaces the earlier now line" $?
[[ $(sed -n 2p "$file") == "now: writing tests" ]]; check "the new value takes the old line's place, so other numbers stay" $?
[[ ! -e "$file.archive" ]]; check "a replaced now value is not archived (the archive puts back todos and pins)" $?
"$cli" | grep -qx '2  now: writing tests'; check "the bare listing shows the now line" $?
[[ $("$cli" --now) == "지금: writing tests" ]]; check "a bare --now prints the current value" $?
"$cli" --rm "writing" >/dev/null 2>&1
grep -qx 'now: writing tests' "$file"; check "--rm does not reach the now line" $?
CONTEXT_PIN_MAX=1 "$cli" --add "pin two" >/dev/null
grep -qx 'now: writing tests' "$file" && ! grep -qx 'pin two' "$file.archive" 2>/dev/null; check "the now line does not count toward the pin cap" $?
"$cli" --now "" >/dev/null
! grep -q '^now:' "$file"; check '--now "" clears the now line' $?
[[ $("$cli" --now) == "(지금 하는 것 없음)" ]]; check "a bare --now with nothing set says so" $?
"$cli" --now a --todo b >/dev/null 2>&1; [[ $? -ne 0 ]] && ! grep -q '^now:' "$file"; check "--now refuses another action flag" $?

# Up to three now lines, one per argument, kept together where the first now line stood.
rm -f "$file" "$file.archive"
"$cli" --add "pin one" >/dev/null
"$cli" --now "first try" >/dev/null
"$cli" --todo "todo one" >/dev/null
"$cli" --now "began A" "then B" "now C" >/dev/null
[[ $(grep -c '^now:' "$file") -eq 3 && $(sed -n 2,4p "$file" | tr '\n' '|') == "now: began A|now: then B|now: now C|" ]]; check "--now with three arguments writes three lines in the first one's place" $?
[[ $("$cli" --now) == $'지금: began A\n      then B\n      now C' ]]; check "a bare --now prints every line" $?
"$cli" --now "only one" >/dev/null
[[ $(grep -c '^now:' "$file") -eq 1 ]] && [[ $(sed -n 2p "$file") == "now: only one" ]]; check "a shorter --now replaces all of the earlier lines" $?
"$cli" --now a b c d >/dev/null 2>&1; [[ $? -ne 0 ]] && grep -qx 'now: only one' "$file"; check "--now refuses more than three lines and keeps the old value" $?

# A pin whose URL or absolute path is already on the panel is not added again: the
# auto-pin hooks and a manual context-add used to leave the same task pinned twice.
rm -f "$file" "$file.archive"
"$cli" --add "#101 원문 제목 https://x.test/tasks/1" >/dev/null
out=$("$cli" --add "#101 다른 라벨 https://x.test/tasks/1"); rc=$?
[[ $rc -eq 0 && $(grep -c 'https://x.test/tasks/1' "$file") -eq 1 ]]; check "a second pin with the same URL is skipped without error" $?
[[ "$out" == *"이미 핀"* ]]; check "the skip is reported" $?
grep -qx '#101 원문 제목 https://x.test/tasks/1' "$file"; check "the first pin keeps its label" $?
"$cli" "안내서 /tmp/x/guide.md" >/dev/null; "$cli" --add "가이드 /tmp/x/guide.md" >/dev/null
[[ $(grep -c '/tmp/x/guide.md$' "$file") -eq 1 ]]; check "a second pin with the same absolute path is skipped (bare form too)" $?
"$cli" --add "백업 /tmp/x/guide.md.bak" >/dev/null
grep -qx '백업 /tmp/x/guide.md.bak' "$file"; check "a path that only starts with a pinned path is still added" $?
"$cli" --add "메모 한 줄" >/dev/null; "$cli" --add "메모 한 줄" >/dev/null
[[ $(grep -cx '메모 한 줄' "$file") -eq 1 ]]; check "an identical plain pin is skipped" $?
"$cli" --todo "보고서 보내기" >/dev/null; "$cli" --todo "보고서 보내기" >/dev/null
[[ $(grep -cx 'todo: 보고서 보내기' "$file") -eq 1 ]]; check "an identical todo is skipped" $?

rm -rf "$HOME"
exit $fail
