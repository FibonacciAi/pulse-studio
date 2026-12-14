import { cardSVG } from '../public/card-art.js';
import { find, text, requireThat, id, stamp, hash, receipt, publicProject, primaryURL, esc, lines, FORMATS } from './core.mjs';

// Content packs are unscheduled editorial drafts. News editions keep their
// separate, stricter evidence and production contract.
export function contentProject(s, projectId) {
  const p = find(s, 'projects', projectId);
  requireThat(p.identity_lane !== 'professional' || p.research_gate === 'reported_to_owner', 'Present the LinkedIn audience research report before creating professional drafts.');
  return p;
}
export function normalizePack(input, p) {
  const title = text(input.title, 100);
  const copy = {};
  requireThat(input.platform_copy && typeof input.platform_copy === 'object' && !Array.isArray(input.platform_copy), 'Supply at least one platform version.');
  const channels = Object.keys(input.platform_copy);
  requireThat(channels.length > 0 && channels.every(c => p.channels.includes(c)), 'Content versions must stay in this project’s identity lane.');
  for (const c of channels) {
    copy[c] = text(input.platform_copy[c], c === 'x' ? 280 : c === 'farcaster' ? 320 : 3000);
    requireThat(!/https?:\/\//i.test(copy[c]), 'Put source links in the separate source reply.');
  }
  const script = input.script ? text(input.script, 5000) : '';
  requireThat(!/https?:\/\//i.test(script), 'Keep source links out of narration.');
  const cards = input.cards || [];
  requireThat(Array.isArray(cards) && cards.length >= 1 && cards.length <= 6, 'Supply one to six visual cards.');
  const normalized = cards.map(c => ({ heading: text(c.heading, 60), body: text(c.body, 180), accent: ['orange', 'violet', 'mint'].includes(c.accent) ? c.accent : 'orange' }));
  const urls = input.source_urls || [];
  requireThat(Array.isArray(urls) && urls.length <= 10, 'Supply at most ten public primary-source links.');
  const source_urls = [...new Set(urls.map(primaryURL))];
  const publicText = JSON.stringify({ title, copy, script, cards: normalized }).toLowerCase();
  requireThat(!['whitespace', 'dimitri', ...(p.blocked_public_terms || [])].some(term => publicText.includes(term.toLowerCase())), 'Public copy contains a private owner or project term.');
  return { title, platform_copy: copy, script, cards: normalized, source_urls, content_type: 'evergreen_commentary', facts: 'not_verified', publication: 'not_performed' };
}
export async function createContentRequest(s, args) {
  const p = contentProject(s, args.project_id), topic = text(args.topic, 1200);
  requireThat(['post', 'video', 'pack'].includes(args.format), 'Choose post, video script or full pack.');
  s.content_requests ||= [];
  const key = await hash({ project_id: p.id, topic, format: args.format });
  const existing = s.content_requests.find(r => r.key === key && r.status === 'awaiting_editor');
  if (existing) return { request: existing, reused: true };
  requireThat(s.content_requests.length < 100, 'Request allowance exceeded.');
  const request = { id: id(), key, project_id: p.id, topic, format: args.format, status: 'awaiting_editor', created_at: stamp() };
  s.content_requests.unshift(request);
  receipt(s, 'content_request_created', { request_id: request.id, schedule: 'unchanged', spend: 0 });
  return { request, reused: false };
}
export function contentBrief(s, requestId) {
  const r = find(s, 'content_requests', requestId), p = contentProject(s, r.project_id);
  return { contract: 'pulse-content.v1', request: r, project: publicProject(p), recent_drafts: (s.content_packs || []).filter(d => d.project_id === p.id).slice(0, 5).map(d => ({ title: d.title, platform_copy: d.platform_copy })), instructions: 'Write original evergreen commentary for the requested idea, tailored to this project’s channels and voice. Do not fabricate current releases, numbers, personal experience, or research verification. If the topic requires news research, use the existing evidence-verified edition workflow instead. Keep private owner names and unreleased projects out of all copy. Source links belong in source_urls, never the main post. The host finishes video production locally and attaches the encoded MP4 with pulse_attach_video; saving a script alone is not a finished video. Save via pulse_save_content_pack. No paid production, schedules or publication.', output: { title: 'Concrete idea', platform_copy: Object.fromEntries(p.channels.map(c => [c, 'Channel-specific copy'])), script: 'Optional short narration', cards: [{ heading: 'A readable hook', body: 'One useful point.', accent: 'orange' }], source_urls: [] } };
}
export async function saveContentPack(s, args) {
  const r = args.request_id ? find(s, 'content_requests', args.request_id) : null;
  const p = contentProject(s, args.project_id || r?.project_id);
  requireThat(!r || r.project_id === p.id, 'Request belongs to another project.');
  const data = normalizePack(args.draft, p), fingerprint = await hash(data);
  s.content_packs ||= [];
  if (r?.pack_id) {
    const saved = find(s, 'content_packs', r.pack_id);
    requireThat(saved.fingerprint === fingerprint, 'This request is already completed. Edit the saved draft instead.', 409);
    return { pack: saved, reused: true };
  }
  const matching = s.content_packs.find(d => d.project_id === p.id && d.fingerprint === fingerprint);
  if (matching) { if (r) Object.assign(r, { status: 'draft_ready', pack_id: matching.id }); return { pack: matching, reused: true }; }
  requireThat(s.content_packs.length < 100, 'Draft allowance exceeded.');
  const pack = { id: id(), project_id: p.id, request_id: r?.id || null, ...data, fingerprint, revision: 1, status: 'draft', created_at: stamp(), updated_at: stamp(), history: [] };
  s.content_packs.unshift(pack);
  if (r) Object.assign(r, { status: 'draft_ready', pack_id: pack.id });
  receipt(s, 'content_draft_saved', { pack_id: pack.id, fingerprint, publication: 'not_performed', spend: 0 });
  return { pack, reused: false };
}
export async function updateContentPack(s, args) {
  const pack = find(s, 'content_packs', args.pack_id), p = contentProject(s, pack.project_id);
  requireThat(pack.fingerprint === args.fingerprint, 'This draft changed in another window. Reload before saving.', 409);
  const data = normalizePack(args.draft, p), fingerprint = await hash(data);
  if (fingerprint === pack.fingerprint) return pack;
  pack.history = [{ revision: pack.revision, fingerprint: pack.fingerprint, title: pack.title, platform_copy: pack.platform_copy, script: pack.script, cards: pack.cards, source_urls: pack.source_urls, generated_assets: pack.generated_assets || [], at: pack.updated_at }, ...(pack.history || [])].slice(0, 10);
  Object.assign(pack, data, { fingerprint, revision: pack.revision + 1, status: 'draft', review: null, generated_assets: [], updated_at: stamp() });
  receipt(s, 'content_draft_updated', { pack_id: pack.id, fingerprint, revision: pack.revision });
  return pack;
}
export function reviewContentPack(s, args) {
  const pack = find(s, 'content_packs', args.pack_id);
  contentProject(s, pack.project_id);
  requireThat(pack.fingerprint === args.fingerprint, 'Draft changed: save and reload before reviewing.', 409);
  requireThat(args.copy_checked === true, 'Check every platform version before marking it ready.');
  pack.status = 'ready'; pack.review = { at: stamp(), fingerprint: pack.fingerprint, kind: 'owner_copy_review', facts: 'not_verified' };
  return receipt(s, 'content_copy_reviewed', { pack_id: pack.id, fingerprint: pack.fingerprint, publication: 'not_performed' });
}
export const packArtwork = (card, channel, index = 0, count = 1) => cardSVG(card, channel, index, count);
export function exportContentPack(s, args) {
  const pack = find(s, 'content_packs', args.pack_id), p = find(s, 'projects', pack.project_id);
  const files = { 'draft.json': JSON.stringify(pack, null, 2), 'narration.txt': pack.script, 'sources-reply.txt': pack.source_urls.join('\n'), 'READ-ME.txt': 'Evergreen commentary draft. Copy review is separate from factual verification. Source links are unverified unless checked separately. This pack includes artwork and a script; it does not contain a rendered video. No publication or scheduled run has occurred.' };
  for (const c of Object.keys(pack.platform_copy)) { files[`${c}-copy.txt`] = pack.platform_copy[c]; pack.cards.forEach((card, i) => { files[`${c}-card-${i + 1}.svg`] = packArtwork(card, c, i, pack.cards.length); }); }
  return { contract: 'pulse-content-export.v1', pack, project: publicProject(p), files };
}
