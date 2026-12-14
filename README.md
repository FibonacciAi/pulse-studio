<img src="Identity/Pulse-Studio.png" width="112" alt="Orange television with a pulse on its screen">

# Pulse Studio

[Download Pulse Studio for Mac](https://github.com/FibonacciAi/pulse-studio/releases/latest/download/Pulse-Studio-Mac-arm64.zip) · [Releases and checksums](https://github.com/FibonacciAi/pulse-studio/releases) · [Animated logo](Identity/Pulse-motion.svg)

Make narrated demos, explainers and news videos on your Mac. Pick brand guides, fix pronunciations, regenerate individual lines and export three cuts. Connect Codex or another local MCP client from **Connect an agent**. [Film and agent guide](FILMS.md).

A local campaign studio for Apple silicon. Start with a brief or research a story, revise the script in chat, render video for X, TikTok and YouTube, then export a ZIP with the cuts, captions, copy and source notes. Delivery prepares local handoffs. You publish from your own accounts.

## Start on a Mac

1. Install [Homebrew](https://brew.sh) and unzip the download. Keep the setup script next to the app.
2. Review and run **Setup on another Mac.command** in Terminal. It installs missing Python 3.12, FFmpeg, Chrome and Ollama components through Homebrew, starts Ollama and downloads qwen3:1.7b and installs Kokoro in a Speech folder beside the app. Keep them together. Allow at least 15 GiB free for rendering. Allow space for the model. This release is ad hoc signed and has no Apple notarization. macOS may block downloaded software. Build from source below if you prefer.
3. Open Pulse Studio. The Pulse menu opens Films or the campaign workspace in your browser at http://127.0.0.1:48961. Quit from the menu bar.
4. Choose **Explainer** and render the editable sample, or open campaign chat and try a brief like “Launch a Saturday printmaking workshop for beginners. Show the first ink roll, the press, then the print. Invite people to reserve a spot.” Review the draft, edit the scenes, then choose **Render three cuts**. Play each clip and check claims, rights and audio before exporting.

## Local data

Campaign files and SQLite live in ~/Library/Application Support/Pulse Studio Local. No account, Codex or production archive is required. Research contacts external sites. The browser reader is restricted to supported pages. Review generated claims against the sources. Local speech uses the Samantha voice when available.

To link an existing compatible AI Signal archive, put its absolute directory path on one line in archive-path.txt in the data folder, then restart. Import reads edition metadata and links local media. This distribution includes selected AI Signal research, timing, audio and quality tools. Scheduled publishing, account sessions and production data are excluded.

## Build from source

Use an Apple silicon Mac with Xcode Command Line Tools, Node 24 arm64, npm, Homebrew and Python 3.12. Run these commands from the repository root. The build uses the Node executable on your PATH. Use the official standalone Node distribution.

```sh
./build.command
cd dist
./"Setup on another Mac.command"
```

For a local server check, run the built app's Contents/Resources/studio/boot with the --test flag. It binds port 48962 and uses a separate Pulse Local Checks folder. GET /local-health returns the runtime version.

Third-party software retains its own licenses. The release includes Node's license and dependency notices in the app resources.

## Film studio

Open [Film studio](http://127.0.0.1:48961/films) while the app is running. [Modes, speech, agent configuration and delivery](FILMS.md).
