#!/bin/bash
# Land the Haiku shadow leg (approved by the user 2026-11-03) onto MAIN's flight branch: fast-forward
# fix/coding-style-suffix-all-gemini 8e82d225 -> c8cf7c1b (2 commits: 24d0f756 + c8cf7c1b), local only, no push.
# Whole-file variant of the shared-index recipe: refuse unless every precondition holds; check out the 4 paths FIRST,
# then a compare-and-swap ref update; then prove nothing else in the checkout changed.
set -euo pipefail
fail() { echo "REFUSED: $*"; exit 1; }
MAIN="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant"
[ -d "$MAIN/.git" ] || fail "MAIN not found at $MAIN"
cd "$MAIN" || fail "cannot enter $MAIN"
[ "$(git rev-parse --show-toplevel)" = "$MAIN" ] || [ "$(cd "$(git rev-parse --show-toplevel)" && pwd)" = "$(pwd)" ] || fail "git does not see $MAIN as the checkout root"
OLD=8e82d2251646b2e3dd2fbf22bb1831b8bfac9232
NEW=c8cf7c1baeb9e4490621014cee60f249b35ddc16
BR=fix/coding-style-suffix-all-gemini
PATHS=(.gitignore electron/LLMHelper.haikuShadow.test.ts electron/LLMHelper.ts electron/llm/haikuShadow.ts)

[ "$(git symbolic-ref --short HEAD)" = "$BR" ] || fail "MAIN is not on $BR"
[ "$(git rev-parse HEAD)" = "$OLD" ] || fail "MAIN HEAD is not $OLD (a peer committed?)"
[ "$(git rev-parse "$NEW~2")" = "$OLD" ] || fail "$NEW is not two commits on top of $OLD"
[ "$(git diff --name-only "$OLD" "$NEW" | sort | tr '\n' ' ')" = "$(printf '%s\n' "${PATHS[@]}" | sort | tr '\n' ' ')" ] || fail "the commits touch other paths than the four expected"
[ -z "$(git status --porcelain -- "${PATHS[@]}")" ] || fail "one of the four paths is modified or staged in MAIN"
[ -z "$(git diff --cached --name-only)" ] || fail "MAIN has staged changes (a peer is mid-commit)"
BEFORE="$(git status --porcelain)"

git checkout "$NEW" -- "${PATHS[@]}"
git update-ref -m "land: haiku shadow leg (24d0f756 + c8cf7c1b)" "refs/heads/$BR" "$NEW" "$OLD"

[ "$(git rev-parse HEAD)" = "$NEW" ] || fail "HEAD is not $NEW after the update"
[ -z "$(git status --porcelain -- "${PATHS[@]}")" ] || fail "the four paths are not clean after landing"
[ "$(git status --porcelain)" = "$BEFORE" ] || fail "other status lines changed"
echo "LANDED: $BR is now $NEW; the four paths are clean; every other status line is unchanged."
git log --oneline -3
