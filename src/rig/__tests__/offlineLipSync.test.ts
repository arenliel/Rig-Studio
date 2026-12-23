import assert from 'node:assert/strict';
import test from 'node:test';
import { synthesizeDemoSpeechWav } from '../audioLipSyncProbe';
import { parseElevenLabsJson } from '../elevenLabsParser';
import {
  extractOfflineLipSync,
  mergeOfflineLipSyncWithTranscript,
} from '../offlineLipSync';

test('offlineLipSync: empty pcm returns safe empty transcript structure', () => {
  const result = extractOfflineLipSync(new Float32Array(0), 16000);
  assert.equal(result.sourceFormat, 'plain_text');
  assert.equal(result.phonemes.length, 0);
  assert.equal(result.words.length, 0);
  assert.equal(result.segments.length, 0);
});

test('offlineLipSync: detects silence, onsets, and vowel/fricative visemes from audio PCM', () => {
  const demo = synthesizeDemoSpeechWav();
  const transcript = extractOfflineLipSync(demo.pcm, demo.sampleRate);

  assert.ok(transcript.durationSec > 4, 'Duration should reflect demo audio length');
  assert.ok(transcript.phonemes.length > 5, 'Should detect multiple speech phonemes');
  assert.ok(transcript.words.length > 0, 'Should cluster speech bursts into word blocks');

  // Verify all produced visemes are within the canonical A..H set
  const validLetters = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  for (const p of transcript.phonemes) {
    assert.ok(validLetters.has(p.v as string), `Viseme ${p.v} should be a valid mouth letter`);
    assert.ok(p.endSec > p.startSec, 'Phoneme duration must be positive');
  }

  // The loud burst section (around 2.95s to 3.8s in demo) should contain open wide vowels (D or C)
  const loudSpanPhonemes = transcript.phonemes.filter(
    (p) => p.startSec >= 2.9 && p.endSec <= 3.8
  );
  assert.ok(loudSpanPhonemes.length > 0, 'Should detect phonemes in the loud burst span');
  assert.ok(
    loudSpanPhonemes.some((p) => p.v === 'D' || p.v === 'C' || p.v === 'E'),
    'Loud emphatic section should contain prominent open vowel shapes'
  );

  // Verify every phoneme points to a valid word and matches word.phonemes consistently
  assert.ok(transcript.words.length >= 2, 'Demo speech pauses should yield multiple word bursts');
  for (const p of transcript.phonemes) {
    assert.ok(p.wordIndex >= 0 && p.wordIndex < transcript.words.length, 'wordIndex must stay within bounds');
  }
  const countedInWords = transcript.words.reduce((sum, w) => sum + w.phonemes.length, 0);
  assert.equal(countedInWords, transcript.phonemes.length, 'Every extracted phoneme must belong to its word.phonemes list');

  // Initial silence (before 0.14s) should not have spoken phonemes
  const preSpeechPhonemes = transcript.phonemes.filter((p) => p.endSec < 0.12);
  assert.equal(preSpeechPhonemes.length, 0, 'Silence before speech onset should produce no active phonemes');
});

test('offlineLipSync: high-frequency noise creates fricative viseme G', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 0.5); // 0.5s of high frequency hiss /s/
  for (let i = 0; i < pcm.length; i++) {
    // Alternating sign every 2 samples => 4000 Hz / high zero crossing rate
    pcm[i] = 0.3 * (i % 2 === 0 ? 1 : -1) * (0.8 + 0.2 * Math.sin(i * 0.05));
  }

  const transcript = extractOfflineLipSync(pcm, sr);
  assert.ok(transcript.phonemes.length > 0);
  assert.ok(
    transcript.phonemes.some((p) => p.v === 'G'),
    'High zero-crossing rate noise must trigger fricative viseme G'
  );
});

test('mergeOfflineLipSyncWithTranscript: preserves written words and remaps wordIndex consistently', () => {
  const demo = synthesizeDemoSpeechWav();
  const offline = extractOfflineLipSync(demo.pcm, demo.sampleRate);

  const mockElevenLabsJson = {
    language_code: 'spa',
    segments: [
      {
        text: 'Hola Andrea, ¿cómo estás hoy?',
        start_time: 0.1,
        end_time: 4.2,
        words: [
          { text: 'Hola', start_time: 0.1, end_time: 0.5 },
          { text: 'Andrea,', start_time: 0.5, end_time: 1.2 },
          { text: '¿cómo', start_time: 1.3, end_time: 1.8 },
          { text: 'estás', start_time: 1.8, end_time: 2.4 },
          { text: 'hoy?', start_time: 2.4, end_time: 3.0 },
        ],
      },
    ],
  };
  const external = parseElevenLabsJson(mockElevenLabsJson);

  // Merge preferring acoustic timing
  const merged = mergeOfflineLipSyncWithTranscript(offline, external, { preferAcousticPhonemes: true });

  assert.equal(merged.words.length, 5, 'Should preserve the 5 written words from the external script');
  assert.equal(merged.words[0].text, 'Hola');
  assert.equal(merged.words[1].text, 'Andrea,');
  assert.equal(merged.segments[0].text, 'Hola Andrea, ¿cómo estás hoy?');
  assert.equal(merged.phonemes.length, offline.phonemes.length, 'Should preserve acoustic phonemes count');
  assert.deepEqual(
    merged.phonemes.map((p) => ({ v: p.v, startSec: p.startSec, endSec: p.endSec })),
    offline.phonemes.map((p) => ({ v: p.v, startSec: p.startSec, endSec: p.endSec }))
  );
  for (const p of merged.phonemes) {
    assert.ok(p.wordIndex >= 0 && p.wordIndex < merged.words.length);
  }
  const mergedWordPhonemeCount = merged.words.reduce((acc, w) => acc + w.phonemes.length, 0);
  assert.equal(mergedWordPhonemeCount, merged.phonemes.length);

  // Merge preferring external phonemes
  const mergedExternal = mergeOfflineLipSyncWithTranscript(offline, external, { preferAcousticPhonemes: false });
  assert.deepEqual(mergedExternal.phonemes, external.phonemes);
});

test('parseElevenLabsJson: applies English consonant and vowel rules when language_code is eng', () => {
  const enTranscript = parseElevenLabsJson({
    language_code: 'eng',
    segments: [
      {
        text: 'phone shoe love make see moon',
        start_time: 0,
        end_time: 3,
        words: [
          { text: 'phone', start_time: 0.0, end_time: 0.5 },
          { text: 'shoe', start_time: 0.5, end_time: 1.0 },
          { text: 'love', start_time: 1.0, end_time: 1.5 },
          { text: 'make', start_time: 1.5, end_time: 2.0 },
          { text: 'see', start_time: 2.0, end_time: 2.5 },
          { text: 'moon', start_time: 2.5, end_time: 3.0 },
        ],
      },
    ],
  });

  assert.equal(enTranscript.words[0].phonemes[0]?.v, 'G', '"ph" in "phone" should map to G');
  assert.equal(enTranscript.words[1].phonemes[0]?.v, 'G', '"sh" in "shoe" should map to G');
  assert.ok(enTranscript.words[2].phonemes.some((p) => p.v === 'G'), '"v" in "love" should map to G');
  assert.notEqual(
    enTranscript.words[3].phonemes[enTranscript.words[3].phonemes.length - 1]?.v,
    'E',
    'Silent trailing "e" in "make" should not force an open E vowel'
  );
  assert.ok(enTranscript.words[4].phonemes.some((p) => p.v === 'B'), '"ee" in "see" should map to B');
  assert.ok(enTranscript.words[5].phonemes.some((p) => p.v === 'F'), '"oo" in "moon" should map to F');
});

test('offlineLipSync: sub-threshold micro-glitches produce no orphan phonemes bleeding into later words', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 1.2);
  // Short 25ms click at t = 0.05s (< minWordFrames)
  const clickStart = Math.floor(0.05 * sr);
  const clickLen = Math.floor(0.025 * sr);
  for (let i = 0; i < clickLen; i++) {
    pcm[clickStart + i] = 0.25 * Math.sin(2 * Math.PI * 300 * (i / sr));
  }
  // Real spoken tone burst at 0.70s..1.05s
  const wordStart = Math.floor(0.7 * sr);
  const wordEnd = Math.floor(1.05 * sr);
  for (let i = wordStart; i < wordEnd; i++) {
    pcm[i] = 0.35 * Math.sin(2 * Math.PI * 220 * (i / sr));
  }

  const transcript = extractOfflineLipSync(pcm, sr);
  assert.equal(transcript.words.length, 1);
  assert.ok(
    transcript.phonemes.every((p) => p.startSec >= 0.6),
    'Sub-threshold micro-glitch at 0.05s must not emit orphan phonemes before real speech'
  );
});

test('parseElevenLabsJson: propagates language_code for ElevenLabs TTS character alignment', () => {
  const chars = ['p', 'h', 'o', 'n', 'e'];
  const starts = [0.0, 0.08, 0.16, 0.24, 0.32];
  const ends = [0.08, 0.16, 0.24, 0.32, 0.42];
  const tts = parseElevenLabsJson({
    language_code: 'eng',
    alignment: {
      characters: chars,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
  });

  assert.equal(tts.languageCode, 'eng');
  assert.equal(tts.words[0].phonemes[0]?.v, 'G', 'TTS English "ph" in "phone" must map to G');
});


