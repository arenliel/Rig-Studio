import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessAiTranscriptHealth,
  mergeChunkedAiTranscripts,
  planAudioChunksForLipSync,
  recoverAiWordsOntoAcousticBursts,
  snapWordsToAudio,
} from '../acousticAlign';
import { computeFullClipRmsEnvelope } from '../audioLipSyncProbe';
import { parseElevenLabsJson, type TimedPhoneme } from '../elevenLabsParser';
import { BASE_SCENE_FPS, normalizePhonemesForLimited } from '../limitedAnimation';
import { extractOfflineLipSync } from '../offlineLipSync';
import {
  autoDirectSceneFromTranscript,
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
} from '../sceneDirector';
import type { RigCapabilities } from '../../types/rig';

function fillTone(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  amp: number,
  freqHz = 220
) {
  const s = Math.max(0, Math.floor(startSec * sampleRate));
  const e = Math.min(pcm.length, Math.ceil(endSec * sampleRate));
  for (let i = s; i < e; i++) {
    pcm[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
}

test('snapWordsToAudio: recovers +150 ms drifted words within 1 frame while preserving closures', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 2.5);
  // Real speech bursts at:
  // "hola" -> 0.30..0.60
  // "pelota" -> 0.80..1.25
  // "buena" -> 1.45..1.85
  fillTone(pcm, sr, 0.30, 0.60, 0.45, 210);
  fillTone(pcm, sr, 0.80, 1.25, 0.50, 225);
  fillTone(pcm, sr, 1.45, 1.85, 0.48, 200);

  // LLM transcript drifted +150 ms forward
  const drifted = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'hola pelota buena',
        start_time: 0.45,
        end_time: 2.0,
        words: [
          { text: 'hola', start_time: 0.45, end_time: 0.75 },
          { text: 'pelota', start_time: 0.95, end_time: 1.40 },
          { text: 'buena', start_time: 1.60, end_time: 2.00 },
        ],
      },
    ],
  });

  const snapped = snapWordsToAudio(drifted, pcm, sr);
  assert.ok(snapped.adjustedCount >= 2, 'Should report adjusted words');
  assert.equal(snapped.lowConfidenceCount, 0);

  const oneFrame = 1 / BASE_SCENE_FPS; // ~0.0417 s
  const w0 = snapped.transcript.words[0];
  const w1 = snapped.transcript.words[1];
  const w2 = snapped.transcript.words[2];
  assert.ok(Math.abs(w0.startSec - 0.30) <= oneFrame, `w0 start ${w0.startSec} should recover to ~0.30`);
  assert.ok(Math.abs(w1.startSec - 0.80) <= oneFrame, `w1 start ${w1.startSec} should recover to ~0.80`);
  assert.ok(Math.abs(w2.startSec - 1.45) <= oneFrame, `w2 start ${w2.startSec} should recover to ~1.45`);

  // Phonemes rebuilt within adjusted word bounds and preserve A closures
  assert.ok(w1.phonemes.some((p) => p.v === 'A'), 'p closure in pelota must be kept');
  assert.ok(w2.phonemes.some((p) => p.v === 'A'), 'b closure in buena must be kept');
  assert.ok(
    Math.abs(w1.phonemes[0].startSec - w1.startSec) < 1e-3,
    'Rebuilt phoneme start must match adjusted word start'
  );
});

test('snapWordsToAudio: marks word sitting on silence as lowConfidence and does not move it blindly', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 3.0);
  // Real speech at 0.20..0.55; pure silence around 1.80..2.20
  fillTone(pcm, sr, 0.20, 0.55, 0.45, 220);

  const transcript = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'hola fantasma',
        start_time: 0.20,
        end_time: 2.20,
        words: [
          { text: 'hola', start_time: 0.20, end_time: 0.55 },
          { text: 'fantasma', start_time: 1.80, end_time: 2.20 },
        ],
      },
    ],
  });

  const res = snapWordsToAudio(transcript, pcm, sr);
  assert.equal(res.lowConfidenceCount, 1);
  assert.equal(res.transcript.words[0].lowConfidence, false);
  assert.equal(res.transcript.words[1].lowConfidence, true);
  assert.equal(res.transcript.words[1].startSec, 1.8);
  assert.equal(res.transcript.words[1].endSec, 2.2);
});

test('snapWordsToAudio: leaves elevenlabs_tts_alignment transcripts identical & preserves customOverride on Scribe', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 1.5);
  fillTone(pcm, sr, 0.4, 1.0, 0.5, 220);

  const tts = parseElevenLabsJson({
    alignment: {
      characters: ['h', 'o', 'l', 'a'],
      character_start_times_seconds: [0.05, 0.12, 0.20, 0.30],
      character_end_times_seconds: [0.12, 0.20, 0.30, 0.45],
    },
  });
  const ttsRes = snapWordsToAudio(tts, pcm, sr);
  assert.deepEqual(ttsRes.transcript.phonemes, tts.phonemes);
  assert.equal(ttsRes.adjustedCount, 0);

  // Scribe transcript with manual customOverride preserves override after alignment
  const scribe = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'mamá',
        start_time: 0.5,
        end_time: 1.05,
        words: [{ text: 'mamá', start_time: 0.5, end_time: 1.05 }],
      },
    ],
  });
  scribe.words[0].phonemes[1].customOverride = 'E';
  const scribeRes = snapWordsToAudio(scribe, pcm, sr);
  assert.equal(
    scribeRes.transcript.words[0].phonemes[1].customOverride,
    'E',
    'Manual phoneme override must survive acoustic re-alignment'
  );
});

test('snapWordsToAudio: anchors bilabial A inside word toward energy valley', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 1.0);
  // Word "ama" from 0.20..0.70 with loud vowels and a clear bilabial dip at 0.49..0.53 (shifted right of center)
  fillTone(pcm, sr, 0.20, 0.48, 0.65, 220);
  fillTone(pcm, sr, 0.48, 0.54, 0.08, 160);
  fillTone(pcm, sr, 0.54, 0.70, 0.65, 220);

  const scribe = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'ama',
        start_time: 0.2,
        end_time: 0.7,
        words: [{ text: 'ama', start_time: 0.2, end_time: 0.7 }],
      },
    ],
  });

  const beforeMid = (() => {
    const phA = scribe.words[0].phonemes.find((p) => p.v === 'A')!;
    return (phA.startSec + phA.endSec) * 0.5;
  })();
  const res = snapWordsToAudio(scribe, pcm, sr);
  const phAAfter = res.transcript.words[0].phonemes.find((p) => p.v === 'A')!;
  const afterMid = (phAAfter.startSec + phAAfter.endSec) * 0.5;

  assert.ok(
    Math.abs(afterMid - 0.51) < Math.abs(beforeMid - 0.51),
    `Bilabial A center (${afterMid.toFixed(3)}s) should move closer to energy valley (0.510s) vs ${beforeMid.toFixed(3)}s`
  );
});

test('assessAiTranscriptHealth & recoverAiWordsOntoAcousticBursts detect excessive silence drift and recover text onto bursts', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 3.0);
  fillTone(pcm, sr, 0.20, 0.60, 0.45, 210);
  fillTone(pcm, sr, 0.80, 1.30, 0.48, 225);

  // Completely wrong LLM timestamps at 2.0..2.9 (pure silence)
  const badAi = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'hola ¡amigo!',
        start_time: 2.0,
        end_time: 2.9,
        words: [
          { text: 'hola', start_time: 2.0, end_time: 2.4 },
          { text: '¡amigo!', start_time: 2.45, end_time: 2.9 },
        ],
      },
    ],
  });

  const health = assessAiTranscriptHealth(badAi, pcm, sr);
  assert.equal(health.hasRealSpeechInAudio, true);
  assert.equal(health.exceedsSilenceThreshold, true);

  const offline = extractOfflineLipSync(pcm, sr);
  const recovered = recoverAiWordsOntoAcousticBursts(badAi, offline, pcm, sr);
  assert.equal(recovered.words.length, 2);
  assert.equal(recovered.words[1].text, '¡amigo!');
  assert.ok(recovered.words[0].startSec >= 0.1 && recovered.words[0].endSec <= 0.75);
  assert.ok(recovered.words[1].startSec >= 0.7 && recovered.words[1].endSec <= 1.4);

  // Mismatched word count (3 words over 2 bursts)
  const badAiThree = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'hola mi amigo',
        start_time: 2.0,
        end_time: 2.9,
        words: [
          { text: 'hola', start_time: 2.0, end_time: 2.3 },
          { text: 'mi', start_time: 2.3, end_time: 2.5 },
          { text: 'amigo', start_time: 2.55, end_time: 2.9 },
        ],
      },
    ],
  });
  const recoveredThree = recoverAiWordsOntoAcousticBursts(badAiThree, offline, pcm, sr);
  assert.equal(recoveredThree.words.length, 3);
  assert.ok(recoveredThree.words.every((w) => w.endSec > w.startSec && w.startSec >= 0.1 && w.endSec <= 1.45));
});

test('planAudioChunksForLipSync & mergeChunkedAiTranscripts cut at silence and keep legitimate repeated words', () => {
  const sr = 16000;
  const totalSec = 52;
  const pcm = new Float32Array(sr * totalSec);
  // Active speech everywhere except quiet pause at 39.2..39.8
  fillTone(pcm, sr, 0.5, 39.0, 0.35, 220);
  fillTone(pcm, sr, 40.0, 51.0, 0.35, 220);

  const chunks = planAudioChunksForLipSync(pcm, sr);
  assert.equal(chunks.length, 2, 'Audio > 40 s should split into 2 chunks');
  assert.ok(
    chunks[0].coreEndSec >= 38.8 && chunks[0].coreEndSec <= 40.1,
    `Cut boundary (${chunks[0].coreEndSec}s) should pick the quiet silence pocket around 39.5s`
  );
  assert.ok(chunks[1].chunkStartSec < chunks[1].coreStartSec, 'Second chunk includes 1.5s overlap lead-in');

  // Simulate repeated real words ("no" "no") across overlap boundary without dropping either!
  const boundary = chunks[0].coreEndSec;
  const c0Transcript = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'digo no no',
        start_time: boundary - 1.2,
        end_time: boundary + 0.6,
        words: [
          { text: 'digo', start_time: boundary - 1.2, end_time: boundary - 0.7 },
          { text: 'no', start_time: boundary - 0.5, end_time: boundary - 0.1 },
          { text: 'no', start_time: boundary + 0.1, end_time: boundary + 0.5 }, // beyond coreEnd, owned by chunk 1
        ],
      },
    ],
  });
  const c1LocalOffset = chunks[1].chunkStartSec;
  const c1Transcript = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'no no nunca',
        start_time: boundary - 0.5 - c1LocalOffset,
        end_time: boundary + 1.2 - c1LocalOffset,
        words: [
          { text: 'no', start_time: boundary - 0.5 - c1LocalOffset, end_time: boundary - 0.1 - c1LocalOffset }, // before coreStart, owned by chunk 0
          { text: 'no', start_time: boundary + 0.1 - c1LocalOffset, end_time: boundary + 0.5 - c1LocalOffset },
          { text: 'nunca', start_time: boundary + 0.6 - c1LocalOffset, end_time: boundary + 1.1 - c1LocalOffset },
        ],
      },
    ],
  });

  const merged = mergeChunkedAiTranscripts(
    [
      {
        chunkStartSec: chunks[0].chunkStartSec,
        coreStartSec: chunks[0].coreStartSec,
        coreEndSec: chunks[0].coreEndSec,
        transcript: c0Transcript,
      },
      {
        chunkStartSec: chunks[1].chunkStartSec,
        coreStartSec: chunks[1].coreStartSec,
        coreEndSec: chunks[1].coreEndSec,
        transcript: c1Transcript,
      },
    ],
    totalSec
  );

  assert.deepEqual(
    merged.words.map((w) => w.text),
    ['digo', 'no', 'no', 'nunca'],
    'Midpoint stitching must remove overlap duplicate while keeping genuine repeated word "no no"'
  );
});

test('offlineLipSync 10ms resolution detects 55 ms bilabial closure A and filters quiet breaths from G', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 1.4);
  // 0.10..0.35: quiet high-ZCR breath (amp 0.014) -> must NOT become G
  for (let i = Math.floor(0.1 * sr); i < Math.floor(0.35 * sr); i++) {
    pcm[i] = 0.014 * (i % 2 === 0 ? 1 : -1);
  }
  // 0.50..0.75: loud vowel (0.55)
  fillTone(pcm, sr, 0.50, 0.75, 0.55, 220);
  // 0.75..0.805: 55 ms bilabial M/B/P closure dip (0.04, low freq) -> 10 ms step MUST catch A!
  fillTone(pcm, sr, 0.75, 0.805, 0.04, 150);
  // 0.805..1.10: loud vowel (0.55)
  fillTone(pcm, sr, 0.805, 1.10, 0.55, 220);

  const res = extractOfflineLipSync(pcm, sr);
  assert.ok(
    res.phonemes.some((p) => p.v === 'A' && p.startSec >= 0.70 && p.endSec <= 0.86),
    '10 ms offline engine must detect 55 ms bilabial closure dip A'
  );
  assert.equal(
    res.phonemes.some((p) => p.v === 'G' && p.endSec <= 0.42),
    false,
    'Quiet high-ZCR breath must not emit fricative G'
  );
});

test('compatibility: fluida, limitada (default 1s mouth), and audioSpeechRate reduction all coexist cleanly', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 1.2);
  // Three distinct syllable peaks at 0.2, 0.45, 0.75 -> audio syllable rate measured
  fillTone(pcm, sr, 0.14, 0.28, 0.45, 220);
  fillTone(pcm, sr, 0.38, 0.54, 0.50, 220);
  fillTone(pcm, sr, 0.66, 0.86, 0.48, 220);

  const env = computeFullClipRmsEnvelope(pcm, sr, 0.01);
  assert.ok(env.syllableRatePerSec > 0, 'Audio syllable rate must be positive for voiced peaks');

  const baseTranscript = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'pelota de todo',
        start_time: 0.14,
        end_time: 0.88,
        words: [
          { text: 'pelota', start_time: 0.14, end_time: 0.36 },
          { text: 'de', start_time: 0.38, end_time: 0.54 },
          { text: 'todo', start_time: 0.66, end_time: 0.88 },
        ],
      },
    ],
  });
  const aligned = snapWordsToAudio(baseTranscript, pcm, sr).transcript;
  aligned.audioSyllableRatePerSec = env.syllableRatePerSec;

  // Fluida preserves all phonemes cleanly
  const sceneFluida = createDefaultSceneProject();
  sceneFluida.animationStyle = 'fluida';
  sceneFluida.durationSec = 1.2;
  sceneFluida.transcript = aligned;
  const fFluida = evaluateSceneFrame(sceneFluida, 0.2, DEFAULT_GESTURES, undefined);
  assert.ok(fFluida.expr.mouthMode !== 'rest');

  // Limitada (default 1s mouth) preserves consonants & applies 1f lead cleanly
  const sceneLim = createDefaultSceneProject();
  sceneLim.animationStyle = 'limitada';
  sceneLim.durationSec = 1.2;
  sceneLim.transcript = aligned;
  const fLim = evaluateSceneFrame(sceneLim, 0.15, DEFAULT_GESTURES, undefined);
  assert.ok(fLim.expr.mouthMode !== 'rest');

  // Custom limited cadence (boca.cadence > 1) honors audioSpeechRate while always preserving A/G
  const fastReduced = normalizePhonemesForLimited(aligned.phonemes, 2, {
    cadence: 2,
    phase: 0,
    applyMixedCadence: true,
    audioSpeechRate: 5.5,
  });
  assert.ok(fastReduced.some((p: TimedPhoneme) => p.v === 'A'), 'Critical closure A preserved with audioSpeechRate');
});

test('monolithic AI/TTS transcripts auto-segment at pauses, punctuation, and vocal tags while honoring emotion_hint & pace_hint', () => {
  // Single monolithic AI segment containing 3 distinct phrases + [risa] tag + sarcastic emotion_hint
  const rawAi = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'Qué bien te quedó esto... [risa] ¡No me digas que fue fácil!',
        start_time: 0.1,
        end_time: 6.2,
        emotion_hint: 'ironic',
        pace_hint: 'normal',
        words: [
          { text: 'Qué', start_time: 0.1, end_time: 0.35 },
          { text: 'bien', start_time: 0.36, end_time: 0.65 },
          { text: 'te', start_time: 0.66, end_time: 0.85 },
          { text: 'quedó', start_time: 0.86, end_time: 1.2 },
          { text: 'esto...', start_time: 1.21, end_time: 1.65 },
          { text: '[risa]', start_time: 2.0, end_time: 2.75 },
          { text: '¡No', start_time: 3.15, end_time: 3.4 },
          { text: 'me', start_time: 3.41, end_time: 3.6 },
          { text: 'digas', start_time: 3.61, end_time: 4.05 },
          { text: 'que', start_time: 4.06, end_time: 4.25 },
          { text: 'fue', start_time: 4.26, end_time: 4.55 },
          { text: 'fácil!', start_time: 4.56, end_time: 5.2 },
        ],
      },
    ],
  });

  assert.ok(rawAi.segments.length >= 3, `Expected monolithic AI segment to split into >=3 phrases, got ${rawAi.segments.length}`);
  assert.equal(rawAi.segments[0].emotionHint, 'ironic');
  assert.ok(rawAi.segments.some((s) => s.text.includes('[risa]')));

  const caps: RigCapabilities = {
    hasFront: true,
    hasQ3: true,
    hasProfile: false,
    hasBack34: false,
    hasBack0: false,
    availableHeadSlots: [],
    availableBodySlots: [],
    eyeStates: ['Open', 'Lower-Lifted', 'Wide-Open', 'Narrowed', 'Closed', 'Tightly-Closed', 'Softly-Closed'],
    closedEyeStates: ['Closed', 'Tightly-Closed', 'Softly-Closed'],
    browStates: ['Neutral', 'Upward', 'Raised', 'Furrowed', 'Downward'],
    restingMouths: ['Neutral', 'Smirk', 'Downturn-Pouting', 'Wide-Open'],
    mouthCharts: ['Neutral', 'Smirk', 'Downward', 'Wide-open', 'teeth'],
    mouthLetters: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    pupilTypes: ['Pupils', 'Thin-Pupils', 'Thin-Pupils-2'],
    hasSeparatePupils: false,
    hasSmallTears: true,
    hasBigTears: true,
    armPosesRight: [],
    armPosesLeft: [],
    hasSplitArmsRight: false,
    hasSplitArmsLeft: false,
    handsRight: [],
    handsLeft: [],
    reactions: [],
    hasBrows: true,
    hasNose: true,
    hasEars: true,
    hasSideHair: true,
    hasCloak: false,
    hasLegsFront: true,
    hasLegsQ3: true,
    hasLegsSide: false,
    customSlots: [],
  };

  // Mark one loud peak word as audio emphasis +1
  rawAi.words[rawAi.words.length - 1].emphasis = 1;

  const directed = autoDirectSceneFromTranscript(rawAi, caps, DEFAULT_GESTURES);
  assert.ok(directed.gestureBeats.length >= 3, `Expected >=3 expressive gesture beats, got ${directed.gestureBeats.length}`);
  assert.ok(
    directed.gestureBeats.some((gb) => gb.gestureId === 'smirk_confiado' || gb.overrides?.browR === 'Upward'),
    'First beat should capture ironic vocal emotion_hint even without explicit sarcastic text'
  );
  assert.ok(
    directed.accents.some((a) => a.kind === 'animated_gesture' && a.gesturePresetId === 'risa'),
    'Ambient [risa] tag should schedule a Workshop risa animated gesture'
  );
  assert.ok(
    directed.viewBeats.length >= 2,
    `Expected dynamic camera/view cuts across expressive phrases, got ${directed.viewBeats.length}`
  );
});

