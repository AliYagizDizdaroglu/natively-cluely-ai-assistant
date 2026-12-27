#!/bin/bash
# Land the Haiku shadow key fix (user-approved 2026-11-03 22:1x: "do as recommended") onto MAIN's flight branch: fast-forward
# fix/coding-style-suffix-all-gemini c8cf7c1b -> b3cd1b9f (2 commits: c4bab4d3 key fallback + b3cd1b9f test isolation), local only,
# no push. Same recipe as land-haiku-shadow.sh: refuse unless every precondition holds; check out the paths FIRST, then a
# compare-and-swap ref update; prove nothing else changed.
set -euo pipefail
fail() { echo "REFUSED: $*"; exit 1; }
MAIN="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant"
[ -d "$MAIN/.git" ] || fail "MAIN not found at $MAIN"
cd "$MAIN" || fail "cannot enter $MAIN"
[ "$(cd "$(git rev-parse --show-toplevel)" && pwd)" = "$(pwd)" ] || fail "git does not see $MAIN as the checkout root"
OLD=c8cf7c1baeb9e4490621014cee60f249b35ddc16
NEW=b3cd1b9fcdc9415bffc5b8879626d22da279206a
BR=fix/coding-style-suffix-all-gemini
PATHS=(electron/LLMHelper.haikuShadow.test.ts electron/LLMHelper.ts electron/llm/haikuShadow.ts electron/vitest.setup.ts vitest.config.ts)

[ "$(git symbolic-ref --short HEAD)" = "$BR" ] || fail "MAIN is not on $BR"
[ "$(git rev-parse HEAD)" = "$OLD" ] || fail "MAIN HEAD is not $OLD (a peer committed?)"
[ "$(git rev-parse "$NEW~2")" = "$OLD" ] || fail "$NEW is not two commits on top of $OLD"
[ "$(git diff --name-only "$OLD" "$NEW" | sort | tr '\n' ' ')" = "$(printf '%s\n' "${PATHS[@]}" | sort | tr '\n' ' ')" ] || fail "the commits touch other paths than the five expected"
for p in "${PATHS[@]}"; do
    if git cat-file -e "$OLD:$p" 2>/dev/null; then
        [ -z "$(git status --porcelain -- "$p")" ] || fail "$p is modified or staged in MAIN"
    else
        [ ! -e "$p" ] || fail "$p is new in the commit but already exists in MAIN's tree"
    fi
done
[ -z "$(git diff --cached --name-only)" ] || fail "MAIN has staged changes (a peer is mid-commit)"
BEFORE="$(git status --porcelain)"

git checkout "$NEW" -- "${PATHS[@]}"
git update-ref -m "land: haiku shadow key fallback + test isolation (c4bab4d3, b3cd1b9f)" "refs/heads/$BR" "$NEW" "$OLD"

[ "$(git rev-parse HEAD)" = "$NEW" ] || fail "HEAD is not $NEW after the update"
[ -z "$(git status --porcelain -- "${PATHS[@]}")" ] || fail "the five paths are not clean after landing"
[ "$(git status --porcelain)" = "$BEFORE" ] || fail "other status lines changed"
echo "LANDED: $BR is now $NEW; the five paths are clean; every other status line is unchanged."
git log --oneline -4
