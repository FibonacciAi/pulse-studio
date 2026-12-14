import { zipFiles } from './zip.js';
import { cardSVG, CARD_SIZES as sizes } from './card-art.js';

const names = { x: 'X', youtube: 'YouTube', tiktok: 'TikTok', farcaster: 'Farcaster', zora: 'Zora', linkedin: 'LinkedIn' };
const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const example = {
  id: 'example', title: 'The handoff is the hard part', example: true,
  platform_copy: {
    x: 'An agent can finish a task and still leave you with work.\n\nWhat changed? Where is the result? What failed? Can I undo it?\n\nA useful agent makes the handoff as clear as the execution.',
    youtube: 'The handoff is the hard part. A short explainer on four things an AI agent should leave behind: a result, a record of changes, any limits, and a way to recover. Which one do your tools miss?',
    tiktok: 'Your AI agent says “done.” Now what? Look for the result, what changed, what failed, and a way back. A useful handoff should answer all four.',
    farcaster: 'A useful agent handoff: the result, what changed, what failed, and a way back. “Done” is a status. Those four things let someone actually use the work. What would you add?',
    zora: 'The handoff is the hard part. An editorial card series about making agent work inspectable, usable and recoverable.'
  },
  script: 'An AI agent says the task is done. But what does that leave you with?\n\nMaybe the file is somewhere you cannot find. Maybe it changed a setting without explaining why. Maybe one step failed and the final message skipped over it.\n\nI would judge the handoff with four questions. Can I find the result? Can I see what changed? Do I know the limits? And if something went wrong, can I recover?\n\nThose questions are useful even for a small task. A spreadsheet should come with the assumptions behind its numbers. A code change should point to the behavior it fixes and the checks it passed. A draft should make its sources easy to inspect.\n\nThe handoff is part of the work. “Done” becomes useful when the next person can understand the result and decide what to do with it.',
  cards: [
    { heading: 'The handoff is the hard part.', body: 'An agent’s work is useful when someone can understand and use the result.', accent: 'orange' },
    { heading: 'Four questions after “done.”', body: 'Where is the result? What changed? What are the limits? Can I recover?', accent: 'violet' },
    { heading: 'Make the next step clear.', body: 'A result. An explanation. The limits. A way back.', accent: 'mint' }
  ], source_urls: [], status: 'example'
};
let selected, selectedProject, activeChannel = 'x', cardIndex = 0, editing, editFingerprint, dirty = false, toolStatus = 'unavailable';
let deskContext;
const draftChannels = (c, d) => (c.p?.channels || Object.keys(d.platform_copy)).filter(ch => Object.hasOwn(d.platform_copy, ch));
const getPacks = c => (c.state.content_packs || []).filter(p => p.project_id === c.p?.id);
function selectedDraft(c) {
  if (selectedProject !== c.p?.id) { selectedProject = c.p?.id; selected = getPacks(c).find(p=>p.id===new URLSearchParams(location.search).get('pack'))?.id || getPacks(c)[0]?.id || 'example'; editing = null; dirty = false; }
  const saved = getPacks(c).find(p => p.id === selected) || example;
  if (saved.example) return saved;
  if (!editing || editing.id !== saved.id || !dirty) { editing = structuredClone(saved); editFingerprint = saved.fingerprint; }
  return editing;
}
export function deskMarkup(c) {
  deskContext = c;
  const packs = getPacks(c), d = selectedDraft(c), latestQuality=(c.state.quality_reviews||[]).find(q=>q.content_id===d.id&&q.fingerprint===d.fingerprint), gated = c.p?.identity_lane === 'professional' && c.p.research_gate !== 'reported_to_owner';
  if(!c.anonymous&&!c.p)return `${c.head}<section class="panel"><span class="eyebrow">YOUR STUDIO</span><h2>Choose what you want to create.</h2><p>Create a project to save drafts, choose your voice and destinations, then ask Codex or your preferred agent to research and build the content.</p><button id="first-project" data-desk="first-project">Create my first project</button><button class="quiet" data-view="agents">Connect an agent</button></section>`;
  if (gated) return `${c.head}<section class="panel professional-locked"><span class="eyebrow">PROFESSIONAL PROFILE</span><h2>Research the audience before we write.</h2><p>Your LinkedIn drafts have their own voice and review queue. The audience report needs to be presented first.</p><button data-desk="professional-request">Copy audience research request</button><button class="quiet" data-view="research">Open research</button></section>`;
  if (!Object.hasOwn(d.platform_copy, activeChannel)) activeChannel = draftChannels(c, d)[0];
  cardIndex = Math.min(cardIndex, d.cards.length - 1);
  const requests = (c.state.content_requests || []).filter(r => r.project_id === c.p?.id && r.status === 'awaiting_editor');
  const video = (d.generated_assets||[]).find(a=>a.kind==='video'&&a.channel===activeChannel&&a.fingerprint===d.fingerprint);
  const label = d.example ? 'Example · evergreen commentary' : d.status === 'ready' ? 'Copy reviewed · ready to export' : 'Draft · review before posting';
  return `${c.head}
    ${c.anonymous?'<section class="panel welcome-studio"><span class="eyebrow">YOUR CONTENT. YOUR STUDIO.</span><h2>Start your own studio.</h2><p>Research an idea, shape it for your audience, and export versions for your channels. Sign in with your own ChatGPT account to save projects and drafts.</p><a class="button" href="/signin-with-chatgpt?return_to=%2Fstudio" target="_top">Sign in with ChatGPT</a><p class="micro">New here? Signing in starts your own workspace. The sample below is a preview; it does not belong to another user.</p></section>':''}
    <section class="create-desk panel">
      <div class="compose-intro"><span class="eyebrow">MAKE SOMETHING WORTH SHARING</span><h2>What should we make?</h2><p class="muted">Start with an idea. GPT writes the versions; you shape the result.</p></div>
      <form id="content-request-form"><label for="content-idea">Your idea or angle</label><textarea id="content-idea" name="topic" required maxlength="1200" placeholder="e.g. Explain why an AI agent’s handoff matters more than another flashy demo"></textarea><div class="compose-controls"><div><label for="content-format">Make a</label><select id="content-format" name="format"><option value="pack">Post + short video script + visual cards</option><option value="post">Social post</option><option value="video">Short video script & storyboard</option></select></div><button type="submit" ${c.anonymous || !c.p ? 'disabled' : ''}>Prepare for GPT <span aria-hidden="true">↗</span></button></div></form>
      <div class="compose-alternatives"><button class="text-button" data-desk="write" ${c.anonymous ? 'disabled' : ''}>Write a post yourself</button><button class="text-button" data-desk="example">Explore a finished example</button><button class="text-button" data-view="research">Research a fresh news story</button><button class="text-button" data-view="agents">Use Codex or another agent →</button></div>
      <p class="micro compose-note">${c.anonymous ? 'Sign in to save your own drafts. The example and its downloads work now.' : 'Drafts save to your studio. GPT runs through this chat; unattended generation needs a server model connection.'}</p>
    </section>
    ${requests.length ? `<section class="request-queue" aria-label="Requests for GPT"><div><span class="status-dot"></span><strong>${requests.length === 1 ? 'Your GPT request is ready' : `${requests.length} requests waiting for GPT`}</strong><p>In this chat, say: <strong>“Write my Pulse Studio request.”</strong> GPT can read the request and save the draft here.</p></div><div class="actions"><button class="quiet" data-desk="copy-request">Copy request for GPT</button><button class="quiet" data-desk="refresh">Refresh drafts</button></div><small>${escape(requests[0].topic)}</small></section>` : ''}
    <div class="desk-workspace">
      <section class="panel draft-editor"><div class="panel-head"><div><span class="eyebrow">${escape(label)}</span><h2 class="draft-title">${escape(d.title)}</h2></div><span class="pill">${d.example ? 'Try it' : `Revision ${d.revision}`}</span></div>
        <div class="copy-tabs" role="group" aria-label="Platform versions">${draftChannels(c, d).map(ch => `<button data-desk-channel="${ch}" class="${activeChannel === ch ? 'selected' : ''}">${names[ch]}</button>`).join('')}</div>
        <div class="version-meta"><label for="draft-copy">${names[activeChannel]} ${['youtube', 'tiktok'].includes(activeChannel) ? 'caption / description' : 'post text'}</label><span id="copy-count" class="micro">${d.platform_copy[activeChannel].length}${activeChannel === 'x' ? ' / 280' : activeChannel === 'farcaster' ? ' / 320' : ''}</span></div>
        <textarea id="draft-copy" class="copy-editor" ${d.example ? 'readonly' : ''} maxlength="${activeChannel === 'x' ? 280 : activeChannel === 'farcaster' ? 320 : 3000}">${escape(d.platform_copy[activeChannel])}</textarea>
        <div class="actions"><button data-desk="copy">Copy ${names[activeChannel]} text</button>${d.example ? '<button class="quiet" data-desk="use-example">Save an editable copy</button>' : '<button class="quiet" data-desk="save" id="save-copy">Save changes</button>'}</div>
        <details class="narration-details"><summary>Short video script ${d.script ? '· included' : '· add your narration'}</summary><label class="sr-only" for="draft-script">Narration script</label><textarea id="draft-script" ${d.example ? 'readonly' : ''} maxlength="5000">${escape(d.script)}</textarea><p class="micro">Script and storyboard only. Rendered video requires the local production runtime.</p></details>
        <details class="source-details"><summary>Source reply ${d.source_urls.length ? `· ${d.source_urls.length} links` : '· no external claims sourced'}</summary><div class="channel-copy">${escape(d.source_urls.join('\n') || 'This is evergreen commentary. It does not report a new release or verified benchmark.')}</div>${d.source_urls.length ? '<button class="quiet" data-desk="copy-sources">Copy source reply</button><p class="micro">Check each source before posting. Links are separate from the main copy.</p>' : ''}</details>
      </section>
      <section class="panel visual-editor">${video ? `<div class="panel-head"><div><span class="eyebrow">FINISHED VIDEO · REVIEW BEFORE POSTING</span><h2>Watch the result</h2></div></div><video controls playsinline preload="metadata" class="finished-video" src="/api/assets/${escape(video.id)}" aria-label="${escape(d.title)}"></video><p class="micro">${video.audio_present ? 'Narrated video' : 'Silent captioned video'} · ${Math.round(video.duration_seconds)} seconds · ${video.width} × ${video.height}. Saved privately. Publication is separate.</p><a class="button" href="/api/assets/${escape(video.id)}" download="pulse-${activeChannel}.mp4">Download finished ${names[activeChannel]} video</a><details><summary>Visual cards and storyboard</summary>` : ''}<div class="panel-head"><div><span class="eyebrow">VISUAL CARDS · NO IMAGE MODEL NEEDED</span><h2>Your visual version</h2></div><span class="micro">${sizes[activeChannel].join(' × ')}</span></div><div class="card-preview"><img id="draft-card" alt="${escape(d.cards[cardIndex].heading)} — editorial card preview"></div><div class="scene-tabs">${d.cards.map((_, i) => `<button data-desk-card="${i}" class="${cardIndex === i ? 'selected' : ''}" aria-label="Visual card ${i + 1}">${i + 1}</button>`).join('')}</div>
        ${!d.example ? `<details class="card-edit"><summary>Edit this card</summary><label for="card-heading">Card heading</label><input id="card-heading" maxlength="60" value="${escape(d.cards[cardIndex].heading)}"><label for="card-body">Card body</label><textarea id="card-body" maxlength="180">${escape(d.cards[cardIndex].body)}</textarea></details>` : ''}
        <div class="actions"><button class="quiet" data-desk="download-card">Download this card · PNG</button><button class="quiet" data-desk="download-pack">Download full pack</button></div><p class="micro export-note">Includes platform text, PNG + SVG cards, narration and a separate source reply. Your agent handles production and delivery.</p>${video ? '</details>' : ''}
      </section>
    </div>
    <section class="panel saved-drafts"><div class="panel-head"><h2>Your saved drafts</h2><span class="micro">${packs.length} saved</span></div>${packs.length ? `<div class="draft-shelf">${packs.map(pack => `<button class="draft-tile ${pack.id === selected ? 'selected' : ''}" data-desk-pack="${escape(pack.id)}"><span class="tile-accent ${escape(pack.cards[0].accent)}"></span><strong>${escape(pack.title)}</strong><small>${draftChannels(c, pack).map(ch => names[ch]).join(' · ')}</small><span class="micro">${pack.status === 'ready' ? 'Copy reviewed' : 'Needs review'}</span></button>`).join('')}</div>` : '<p class="muted">Your first draft will appear here. Start with GPT above, write a post, or save an editable copy of the example.</p>'}${!d.example ? `<div class="review-bar"><p><strong>Happy with every version?</strong><br><span class="micro">Mark the copy reviewed before you use the pack. Posting is still your decision.</span></p><button class="quiet" data-desk="review" ${d.status === 'ready' ? 'disabled' : ''}>${d.status === 'ready' ? 'Copy reviewed' : 'Mark copy reviewed'}</button></div>` : ''}</section>
    ${!d.example?`<section class="panel"><span class="eyebrow">FOCUSED QUALITY REVIEW</span><h2>A stronger angle, with evidence.</h2><p>Review one selected card and its ${names[activeChannel]} version. Your agent gets a compact brief, recent titles, and four questions: grounding, audience fit, originality and finish.</p><label for="quality-perspective">Perspective</label><select id="quality-perspective"><option value="explain">Explain it clearly</option><option value="challenge">Challenge the weak claims</option><option value="practical">Make it useful in practice</option></select><button class="quiet" data-desk="quality-brief">Copy focused review request</button><p class="micro">Uses your selected card. No camera, private context or paid model call.</p>${latestQuality?`<div class="quality-result"><p><strong>${escape(latestQuality.routing.replaceAll('_',' '))}</strong> · ${latestQuality.score===null?'Incomplete — unknown answers remain':latestQuality.score+' / 100'} · host editorial judgment</p>${latestQuality.answers.map(a=>`<div class="receipt"><strong>${escape(a.lens)} · ${escape(a.answer)}</strong><span>${escape(a.reason)}</span></div>`).join('')}<p class="micro">Quality signals do not mark copy approved or authorize posting.</p></div>`:''}</section>`:''}<div class="readiness-strip"><span><i class="status-dot"></i> Editing & exports ready</span><span id="page-tool-status">${toolStatus === 'ready' ? 'GPT can use this page through chat' : 'GPT: use the copied request'}</span><span>Auto-posting off · schedules unchanged</span></div>
    <details class="advanced-workflow"><summary>Advanced: research editions, models and automation</summary><p class="muted">Use verified sources for news. Existing production tools are available separately.</p><div class="actions"><button class="quiet" data-view="editions">Open media library</button><button class="quiet" data-view="brains">Model connections</button><button class="quiet" data-view="schedules">Schedule settings</button><button class="quiet" data-act="decision">Import researched edition JSON</button></div></details>`;
}
function paintCard() { const d = selectedDraft(deskContext), image = document.querySelector('#draft-card'); if (image) image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSVG(d.cards[cardIndex], activeChannel, cardIndex, d.cards.length)); }
function change(field, value) { const d = selectedDraft(deskContext); if (d.example) return; field(d, value); dirty = true; const b = document.querySelector('#save-copy'); if (b) b.textContent = 'Save changes •'; }
export function mountDesk(c) {
  deskContext = c; paintCard();
  document.querySelector('#content-request-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const button = event.target.querySelector('button[type="submit"]'); button.disabled = true;
    try { const values = Object.fromEntries(new FormData(event.target)); await c.action('pulse_create_content_request', { project_id: c.p.id, ...values }); c.notify('Request saved. Ask GPT in this chat to write your Pulse Studio request.'); }
    catch (error) { c.notify(error.message, true); } finally { button.disabled = false; }
  });
  document.querySelector('#draft-copy')?.addEventListener('input', event => { change((d, v) => { d.platform_copy[activeChannel] = v; }, event.target.value); document.querySelector('#copy-count').textContent = event.target.value.length + (activeChannel === 'x' ? ' / 280' : activeChannel === 'farcaster' ? ' / 320' : ''); });
  document.querySelector('#draft-script')?.addEventListener('input', event => change((d, v) => { d.script = v; }, event.target.value));
  document.querySelector('#card-heading')?.addEventListener('input', event => { change((d, v) => { d.cards[cardIndex].heading = v; }, event.target.value); paintCard(); });
  document.querySelector('#card-body')?.addEventListener('input', event => { change((d, v) => { d.cards[cardIndex].body = v; }, event.target.value); paintCard(); });
}
export async function saveDeskEdits(c) { return saveChanges(c); }
async function saveChanges(c) {
  const d = selectedDraft(c); if (d.example || !dirty) return d;
  const updated = await c.api('/api/action', { action: 'pulse_update_content_pack', args: { pack_id: d.id, fingerprint: editFingerprint, draft: d } });
  dirty = false; editing = updated; editFingerprint = updated.fingerprint; await c.refresh(); return updated;
}
function writeDialog(c) {
  c.dialog('Write your first post', `<div class="field"><label for="manual-title">Draft title</label><input id="manual-title" name="title" maxlength="100" required></div><div class="field"><label for="manual-channel">Destination</label><select id="manual-channel" name="channel">${c.p.channels.map(ch => `<option value="${ch}">${names[ch]}</option>`).join('')}</select></div><div class="field"><label for="manual-copy">Post text</label><textarea id="manual-copy" name="copy" maxlength="3000" required></textarea></div><div class="field"><label for="manual-heading">Visual card heading</label><input id="manual-heading" name="heading" maxlength="60" required></div><div class="field"><label for="manual-body">Visual card body</label><textarea id="manual-body" name="body" maxlength="180" required></textarea></div>`, async values => {
    const result = await c.api('/api/action', { action: 'pulse_save_content_pack', args: { project_id: c.p.id, draft: { title: values.title, platform_copy: { [values.channel]: values.copy }, cards: [{ heading: values.heading, body: values.body, accent: 'orange' }], script: '', source_urls: [] } } });
    selected = result.pack.id; selectedProject = c.p.id; editing = null; dirty = false; activeChannel = values.channel; await c.refresh(); c.notify('Draft saved. Edit the text, download its card, or ask GPT to expand it.');
  }, 'Save an evergreen commentary draft. Source-based news belongs in the research workflow.', 'Save draft');
}
async function pngFor(svg, ch) {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const [w, h] = sizes[ch], canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; canvas.getContext('2d').drawImage(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Artwork export failed.')), 'image/png'));
}
export async function handleDeskClick(b, c) {
  deskContext = c;
  if (b.dataset.deskPack) { await saveChanges(c); selected = b.dataset.deskPack; editing = null; dirty = false; cardIndex = 0; c.render(); return true; }
  if (b.dataset.deskChannel) { activeChannel = b.dataset.deskChannel; c.render(); return true; }
  if (b.dataset.deskCard !== undefined) { cardIndex = Number(b.dataset.deskCard); c.render(); return true; }
  const kind = b.dataset.desk; if (!kind) return false;
  try {
    let d = selectedDraft(c);
    if(kind==='first-project'){document.querySelector('#new-project').click();}
    if (kind === 'example') { await saveChanges(c); selected = 'example'; editing = null; dirty = false; cardIndex = 0; c.render(); }
    if (kind === 'write') { await saveChanges(c); writeDialog(c); }
    if (kind === 'use-example') {
      if (c.anonymous) throw new Error('Sign in to save an editable copy. The example downloads work without signing in.');
      const result = await c.api('/api/action', { action: 'pulse_save_content_pack', args: { project_id: c.p.id, draft: example } });
      selected = result.pack.id; selectedProject = c.p.id; editing = null; dirty = false; await c.refresh(); c.notify('Your editable copy is saved. Change any version, then export it.');
    }
    if(kind==='quality-brief'){const perspective=document.querySelector('#quality-perspective').value;d=await saveChanges(c);const brief=await c.api('/api/action',{action:'pulse_get_quality_brief',args:{content_kind:'pack',content_id:d.id,fingerprint:d.fingerprint,channel:activeChannel,focus_index:cardIndex,perspective}});await navigator.clipboard.writeText('Review this bounded Pulse quality brief. Record attributed yes/no/unknown answers with pulse_record_quality_review. Do not approve, publish or spend.\n'+JSON.stringify(brief,null,2));c.notify('Focused review request copied for your agent.');}
    if (kind === 'copy') { await navigator.clipboard.writeText(d.platform_copy[activeChannel]); c.notify(names[activeChannel] + ' text copied.'); }
    if (kind === 'copy-sources') { await navigator.clipboard.writeText(d.source_urls.join('\n')); c.notify('Source reply copied.'); }
    if (kind === 'save') { await saveChanges(c); c.notify('Changes saved.'); }
    if (kind === 'refresh') await c.refresh();
    if (kind === 'copy-request') {
      const r = (c.state.content_requests || []).find(r => r.project_id === c.p.id && r.status === 'awaiting_editor');
      if (!r) throw new Error('Prepare a request first.');
      const brief = await c.api('/api/action', { action: 'pulse_get_content_brief', args: { request_id: r.id } });
      await navigator.clipboard.writeText(`Write my Pulse Studio request: ${r.topic}\n\nUse the Pulse Studio page tools to read request ${r.id} and save the finished pack. Keep it an evergreen draft; do not publish or spend money. If page tools are unavailable, write the platform versions and storyboard here.\n\n${JSON.stringify(brief, null, 2)}`); c.notify('Request copied. Paste it into your preferred GPT chat.');
    }
    if (kind === 'professional-request') { await navigator.clipboard.writeText('Research what works for a professional LinkedIn audience interested in context and agentic systems. Use current public primary sources, report your recommendations before drafting, and keep unreleased projects and private work out of it. Do not post or enable a schedule.'); c.notify('Audience research request copied.'); }
    if (kind === 'review') {
      d = await saveChanges(c); c.dialog('Review your platform copy', `<p>Check every version of “${escape(d.title)}” before marking it ready.</p><label class="check-label"><input name="checked" type="checkbox" required> I checked all platform text and visual cards.</label>`, async () => { await c.action('pulse_review_content_pack', { pack_id: d.id, fingerprint: d.fingerprint, copy_checked: true }); c.notify('Copy reviewed. The pack is ready for your export and posting decision.'); }, 'This records copy review. It does not verify external facts or publish anything.', 'Mark reviewed');
    }
    if (kind === 'download-card' || kind === 'download-pack') {
      if (!d.example) d = await saveChanges(c); c.notify('Preparing your artwork…');
      if (kind === 'download-card') { const svg = cardSVG(d.cards[cardIndex], activeChannel, cardIndex, d.cards.length); c.saveBlob(`${activeChannel}-card-${cardIndex + 1}.png`, await pngFor(svg, activeChannel)); c.notify('PNG downloaded.'); }
      else {
        const files = [['draft.json', JSON.stringify(d, null, 2)], ['narration.txt', d.script], ['sources-reply.txt', d.source_urls.join('\n')], ['READ-ME.txt', `${d.example ? 'Example evergreen commentary. ' : ''}Review copy and facts before posting. Cards are editorial illustrations. This pack includes artwork and a script, not a rendered video. No publication, scheduled run or paid production has occurred.`]];
        for (const ch of Object.keys(d.platform_copy)) { files.push([`${ch}-copy.txt`, d.platform_copy[ch]]); for (let i = 0; i < d.cards.length; i++) { const svg = cardSVG(d.cards[i], ch, i, d.cards.length); files.push([`${ch}-card-${i + 1}.svg`, svg], [`${ch}-card-${i + 1}.png`, await (await pngFor(svg, ch)).arrayBuffer()]); } }
        c.saveBlob('pulse-content-pack.zip', zipFiles(files)); c.notify('Content pack downloaded with platform text, PNG cards and the script.');
      }
    }
  } catch (error) { c.notify(error.message, true); }
  return true;
}
export async function registerDeskTools(getContext) {
  if (!document.modelContext?.registerTool) return;
  const lifecycle = new AbortController();
  try {
    const {tools} = await getContext().api('/api/agent-tools');
    for (const tool of tools) {
      await document.modelContext.registerTool({name:tool.name,title:tool.name.replaceAll('_',' '),description:tool.description,inputSchema:tool.inputSchema,annotations:{readOnlyHint:tool.annotations.readOnlyHint,untrustedContentHint:true,consequentialHint:tool.annotations.destructiveHint||['pulse_checkout','pulse_run_brain','pulse_produce_media'].includes(tool.name)},async execute(input){
        const c=getContext();
        if(c.anonymous&&!['pulse_status','pulse_open_studio','pulse_agent_guide'].includes(tool.name))throw new Error('Sign in to use your private Studio.');
        const result=await c.api('/api/action',{action:tool.name,args:input});
        if(!tool.annotations.readOnlyHint){
          if(tool.name==='pulse_save_content_pack'){
            selectedProject=result.pack.project_id;selected=result.pack.id;editing=null;dirty=false;activeChannel=Object.hasOwn(result.pack.platform_copy,'x')?'x':Object.keys(result.pack.platform_copy)[0];cardIndex=0;
            await c.openDraftProject(result.pack.project_id);
          }else await c.refresh();
        }
        return result;
      }},{signal:lifecycle.signal});
    }
    toolStatus='ready';getContext().render();
  }catch{toolStatus='unavailable';lifecycle.abort();}
  window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
}

export const deskToolsReady=()=>toolStatus==='ready';
