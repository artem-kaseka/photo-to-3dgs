#!/usr/bin/env bash
set -euo pipefail

# Install real directory copies of photo-3dgs-fluid-demo into every global agent
# skills directory on this machine. Real copies avoid cross-workspace symlink
# blocks (e.g. Antigravity denying reads that resolve into another repo).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_SRC="$(cd "${SCRIPT_DIR}/.." && pwd)"
SKILL_NAME="$(basename "${SKILL_SRC}")"

# Core global skill directories (created if missing)
CORE_TARGETS=(
  "${HOME}/.agents/skills"
  "${HOME}/.gemini/config/skills"
  "${HOME}/.claude/skills"
  "${HOME}/.codex/skills"
  "${HOME}/.pi/agent/skills"
)

# Additional agent directories (installed if the parent agent config exists)
OPTIONAL_TARGETS=(
  "${HOME}/.gemini/skills"
  "${HOME}/.gemini/antigravity/skills"
  "${HOME}/.config/opencode/skills"
  "${HOME}/.cursor/skills"
  "${HOME}/.grok/skills"
  "${HOME}/.hermes/skills"
  "${HOME}/.kiro/skills"
  "${HOME}/.windsurf/skills"
)

TARGETS=("${CORE_TARGETS[@]}")
for base in "${OPTIONAL_TARGETS[@]}"; do
  parent="$(dirname "${base}")"
  if [ -d "${base}" ] || [ -d "${parent}" ]; then
    TARGETS+=("${base}")
  fi
done

for base in "${TARGETS[@]}"; do
  mkdir -p "${base}"
  dest="${base}/${SKILL_NAME}"
  rm -rf "${dest}"
  mkdir -p "${dest}"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --exclude='__pycache__' --exclude='*.pyc' "${SKILL_SRC}/" "${dest}/"
  else
    cp -a "${SKILL_SRC}/." "${dest}/"
    find "${dest}" -name '__pycache__' -type d -exec rm -rf {} + 2>/dev/null || true
    find "${dest}" -name '*.pyc' -type f -delete 2>/dev/null || true
  fi
  echo "Installed: ${dest}"
done
