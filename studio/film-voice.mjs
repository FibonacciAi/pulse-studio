import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir, mkdtemp, rename, rm, stat} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))
const worker = join(here, 'film_voice.py')
const voices = new Set(['af_heart','am_michael','bf_emma','mac'])
const version = 'pulse-voice-v1:kokoro-1.0-fp16:samantha-166:pcm24k'
const setup = 'Kokoro is unavailable. Run Setup on another Mac.command beside Pulse Studio or select the macOS voice.'

// Resolve all matches against the original line. Never feed a replacement
// back through the dictionary or change the displayed text and captions.
export function spoken(text, dictionary = {}) {
  if (typeof text !== 'string' || !dictionary || typeof dictionary !== 'object' || Array.isArray(dictionary))
    throw new Error('Provide text and a pronunciation dictionary.')
  const entries = Object.entries(dictionary)
  if (entries.length > 1000) throw new Error('Use at most 1,000 pronunciation entries.')
  const lookup = new Map()
  for (const [key, value] of entries) {
    if (!key.trim() || typeof value !== 'string' || !value.trim() || key.length > 200 || value.length > 500)
      throw new Error('Each pronunciation needs a term and a short spoken replacement.')
    lookup.set(key.trim(), value.trim())
  }
  if (!lookup.size) return text
  const alternatives = Array.from(lookup.keys()).sort((a,b) => b.length-a.length)
    .map(key => key.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'))
  const re = new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{M}\\p{N}_])', 'gu')
  return text.replace(re, term => lookup.get(term))
}

function settings(project) {
  const {voice, speed = 1} = project
  if (!voices.has(voice)) throw new Error('Select a supported narrator.')
  if (!Number.isFinite(speed) || speed < 0.85 || speed > 1.15) throw new Error('Set narration speed between 0.85 and 1.15.')
  return {voice, speed}
}

export function voiceKey(project, line, dictionary) {
  const {voice, speed} = settings(project)
  const input = [version, voice, speed, spoken(line.text,dictionary)]
  return createHash('sha256').update(JSON.stringify(input)).digest('hex')
}

async function speechFolder() {
  for (const root of [
    ...(here.endsWith('.app/Contents/Resources/studio') ? [resolve(here,'../../../../Speech')] : []),
    resolve(here, '../Speech'),
    join(homedir(), 'Documents', 'Pulse Studio Standalone', 'Speech')
  ]) {
    const files = ['venv/bin/python', 'kokoro-v1.0.fp16.onnx', 'voices-v1.0.bin']
    const available = await Promise.all(files.map(f => stat(join(root,f)).catch(() => null)))
    if (available.every(f => f?.isFile() && f.size > 0)) return root
  }
}

async function run(voice, input, dir) {
  const mac = voice === 'mac'
  const root = mac ? '' : await speechFolder()
  if (!mac && !root) throw new Error(setup)
  const python = mac ? 'python3.12' : join(root,'venv/bin/python')
  const help = mac ? 'macOS speech is unavailable. Check Samantha, Python 3.12 and FFmpeg.' : setup
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-I','-B',worker,root,dir || ''], {
      stdio:['pipe','ignore','ignore'], timeout:dir ? 300000 : 10000, killSignal:'SIGKILL'
    })
    child.once('error', () => reject(new Error(help)))
    child.once('close', (code, signal) => {
      if (signal) return reject(new Error('Narration timed out or was stopped. Retry fewer lines.'))
      if (code === 2) return reject(new Error('No usable speech was produced. Check the line and its pronunciation.'))
      if (code !== 0) return reject(new Error(help))
      resolve(true)
    })
    child.stdin.on('error', () => {}) // An early startup failure is reported on close.
    child.stdin.end(JSON.stringify(input))
  })
}

export async function voiceStatus() {
  const [kokoro, mac] = await Promise.all(['af_heart','mac'].map(voice => run(voice,{voice}).catch(() => false)))
  return {kokoro, mac, message:kokoro ? 'Kokoro is ready on this Mac.' : mac ? setup : 'No narrator is available. Check Speech setup and Python 3.12.'}
}

export async function synthesize(project, dictionary, indices, dir) {
  const {voice, speed} = settings(project)
  const lines = Array.from(new Set(indices)).map(index => {
    if (!Number.isSafeInteger(index) || index < 0 || !project.lines[index]) throw new Error('Select an existing line.')
    const text = spoken(project.lines[index].text, dictionary)
    if (!text.trim() || text.length > 2400) throw new Error('Line ' + (index+1) + ' needs 1–2,400 spoken characters.')
    return {index,text}
  })
  if (!lines.length) return
  await mkdir(dir,{recursive:true, mode:0o700})
  const stage = await mkdtemp(join(dir,'.retake-'))
  try {
    await run(voice,{voice,speed,lines},stage)
    // Never truncate a previous render, even if it shares a hard-linked take.
    for (const {index} of lines) await rename(join(stage,index+'.wav'),join(dir,index+'.wav'))
  } finally {
    await rm(stage,{recursive:true,force:true})
  }
}
