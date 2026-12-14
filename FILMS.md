## Film studio on this Mac

Open Pulse Studio and choose Demo, Explainer or News. The local editor is at http://127.0.0.1:48961/films while Pulse is running. It's separate from the shorter campaign editor. Saved film projects, per-line recordings and exports live under the local app data folder in films/. Keep backups of that folder and keep local access private. A workspace export from the older campaign editor does not include Films.

- **Demo** starts with a disposable sample inbox. Record it or import a steps JSON with a local URL and a steps array. One scene label per line. For example, use {"url":"sample","steps":[{"scene":"Inbox","wait":3800},{"scene":"Priority","click":"#priority","after":3800},{"scene":"Resolve","click":"#resolve","after":3800}]}. Use synthetic data only. Steps run real actions and are saved in the film draft. Never type credentials or use a live account. The recorder confines requests to a single loopback origin. WebSockets and external assets are blocked. Review the footage before rendering.
- **Explainer** starts with an editable abc example. Paste paragraphs or use a brief and local Ollama with qwen3:1.7b. Choose titles, quotes, a number, comparison bars, a short sequence or the specific abc prime diagram. Use Sum=128|Radical=30 for bars, and First|Next|Last for a sequence.
- **News** uses feed discovery, manual primary sources and the local AI Signal archive. Discovery candidates and older scripts need checking. Confirm the date, source and material claims before rendering. The scheduled newsroom operates separately.

Use **Record line** to audition a single scene. The pronunciation dictionary is shared and case-sensitive. For example, enter abc on the left and A, B, C on the right. Apply changes and regenerate one line to listen. The written words stay in captions. Render reuses matching takes. The voice may sound the same on a retake with no edits because synthesis can be deterministic. Changes to speed or narrator affect every line.

Render creates a local MP4 with captions. Review exact spoken words, scene timing, pronunciation, music and layout. Subtitle cues within a line are estimates. Choose **Prepare channel exports** to compose wide YouTube, square X and portrait TikTok versions, then select each cut or ZIP. Save versions you want to keep before rendering again. This is a handoff, with no social posting, accounts, payment or scheduling.

### Connect an agent

Keep the app open. Choose **Connect an agent** for local stdio MCP configuration, the Codex CLI command and direct command-line examples. Only use a trusted agent. It has access to local film projects, source reading, the shared dictionary and renders. Cloud-only agents cannot access this loopback server. The local app and Kokoro do not charge per generation. Your agent or any optional cloud services may have their own fees.

In a new Codex session after adding the server, try “Call film_status and film_list. Create a 20 second Explainer on why our product matters. Use Kokoro Heart and three scenes. Save, render and give me the preview link. Do not publish.”

For development, studio/bin/pulse-films help lists the tools. The wrapper runs without arguments as an MCP stdio server. Run it with a tool name and a JSON object on stdin for direct calls. Scene indices start at zero. To render a saved project, pass its current id, version and dictionary revision. For example, use film_get before film_retake or film_render. film_deliver prepares packages for review. Real browser recordings require explicit interaction in the local UI. The adapter can record the built-in sample. A render needs FFmpeg, the bundled Python packages and at least 15 GiB of free space. Kokoro uses the Speech folder next to the app. If unavailable, select macOS Samantha.

## Brand guides


Open **Brand guides** in any film. Choose one or more files to save their extracted text to this Mac. Supported files include searchable PDF, DOCX, Markdown, JSON and plain text, up to 5 MiB and 120,000 characters each. Scanned images need a text version. Select up to eight guides, choose **Use selection**, then save the draft. The first hex color in selection order supplies the accent. Local Qwen drafts use a limited excerpt of each guide. Fonts, logos and full layouts need separate design work.

A connected agent can read saved guides. Only connect clients you trust with their text. Try asking “List my guides with film_brands. Read the launch and editorial guides with film_brand, then attach both to this film with film_save. Keep the script unchanged and show me the result.” Use an empty brandIds list to detach all guides from a draft.
