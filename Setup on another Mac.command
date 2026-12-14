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
speech="${0:A:h}/Speech"
mkdir -p "$speech"
python3.12 -m venv "$speech/venv"
"$speech/venv/bin/python" -m pip install 'kokoro-onnx==0.6.1'
function fetch_pulse_model() {
  local file="$speech/$1" checksum="$2"
  if [[ -f "$file" && "$(shasum -a 256 "$file" | cut -d' ' -f1)" == "$checksum" ]]; then return 0; fi
  curl -fsSL --retry 2 "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$1" -o "$file.part"
  [[ "$(shasum -a 256 "$file.part" | cut -d' ' -f1)" == "$checksum" ]] || { echo "Checksum mismatch for $1"; return 1; }
  mv "$file.part" "$file"
}
fetch_pulse_model kokoro-v1.0.fp16.onnx c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204
fetch_pulse_model voices-v1.0.bin bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d
open "${0:A:h}/Pulse Studio.app"
