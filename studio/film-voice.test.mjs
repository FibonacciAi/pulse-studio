import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readdir, readFile, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spoken, voiceKey, synthesize, voiceStatus} from './film-voice.mjs'

const project = {
  voice:'af_heart', speed:1.03,
  lines:[{text:'What does abc mean?'},{text:'Leave this line alone.'},{text:'Count each prime once.'}]
}
const dict = {abc:'A, B, C', 'abc conjecture':'the A, B, C conjecture',
  'C++':'C plus plus', C:'Sea', '3.0':'three point zero', 'M&S':'M and S'}

test('replace whole terms once, longest first, without interpreting regex characters', () => {
  assert.equal(spoken('C++ abc123, abc! xyzabc abc conjecture 3.0 390 M&S ABC C. élèveabc',dict),
    'C plus plus abc123, A, B, C! xyzabc the A, B, C conjecture three point zero 390 M and S ABC Sea. élèveabc')
  assert.equal(spoken('The abc conjecture.', {abc:'A, B, C'}), 'The A, B, C conjecture.')
  assert.throws(() => spoken('Zero', {'':'empty'}))
})

test('only a changed pronunciation, spoken line or narrator setting invalidates a take', () => {
  const [intro,,end] = project.lines
  const key = voiceKey(project,end,dict)
  assert.equal(key,voiceKey(project,end,{}))
  assert.equal(key,voiceKey(project,{...end,heading:'A visual edit'},dict))
  assert.notEqual(key,voiceKey({...project,speed:1},end,dict))
  assert.notEqual(key,voiceKey({...project,voice:'mac'},end,dict))
  assert.notEqual(voiceKey(project,intro,dict),voiceKey(project,intro,{}))
  assert.throws(() => voiceKey({...project,speed:42},end,dict))
})

test('reject out-of-bounds indices before writing anything', async () => {
  await assert.rejects(synthesize(project,dict,[0,99],null), /existing line/)
})

// Run with PULSE_TEST_SPEECH=1 on a Mac with local Speech setup.
test('generate sparse PCM takes and regenerate only one', {skip:process.env.PULSE_TEST_SPEECH!=='1'}, async () => {
  const status = await voiceStatus()
  assert.ok(status.kokoro,status.message)
  const dir = await mkdtemp(join(tmpdir(),'pulse-voice-test-'))
  try {
    await synthesize(project,dict,[0,2],dir)
    assert.deepEqual((await readdir(dir)).sort(),['0.wav','2.wav'])
    const intro = await readFile(join(dir,'0.wav'))
    const end = await readFile(join(dir,'2.wav'))
    assert.equal(intro.readUInt32LE(24),24000)
    assert.equal(intro.readUInt16LE(22),1)
    assert.equal(intro.readUInt16LE(34),16)
    await synthesize({...project,voice:status.mac?'mac':'am_michael'},dict,[2],dir)
    assert.deepEqual(intro,await readFile(join(dir,'0.wav')))
    assert.notDeepEqual(end,await readFile(join(dir,'2.wav')))
  } finally {
    await rm(dir,{recursive:true,force:true})
  }
})
