#!/bin/zsh
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin"
[[ $(uname -m) == arm64 ]] || { echo 'Apple silicon required.'; exit 1; }
if ! command -v brew >/dev/null; then echo 'Install Homebrew using https://brew.sh first.'; exit 1; fi
command -v python3.12 >/dev/null || brew install python@3.12
command -v ffmpeg >/dev/null || brew install ffmpeg
[[ -d "/Applications/Google Chrome.app" ]] || brew install --cask google-chrome
if ! command -v ollama >/dev/null && [[ ! -d /Applications/Ollama.app ]]; then brew install --cask ollama-app; fi
if [[ -d /Applications/Ollama.app ]]; then open -gj -a Ollama; else brew services start ollama; fi
for n in {1..30}; do curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1 && break; sleep 1; done
if command -v ollama >/dev/null; then ollama pull qwen3:1.7b; else /Applications/Ollama.app/Contents/Resources/ollama pull qwen3:1.7b; fi
open "${0:A:h}/Pulse Studio.app"
