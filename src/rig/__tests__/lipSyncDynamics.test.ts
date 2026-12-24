import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMouthEmphasis,
  applyWordEmphasisToTranscript,
  clearWordEmphasisFromTranscript,
  computeWordEmphasis,
} from '../audioEmphasis';
import { analyzeAudioDynamicsForAi } from '../audioLipSyncProbe';
import { parseElevenLabsJson, type TimedPhoneme } from '../elevenLabsParser';
import {
  BASE_SCENE_FPS,
  computeMouthEvaluationTimeSec,
  normalizePhonemesForLimited,
} from '../limitedAnimation';
import { LIP_SYNC_CONFIG } from '../lipSyncConfig';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
} from '../sceneDirector';

test('Paso 1: TTS with-timestamps uses exact character start/end times for "pelota"', () => {
  const chars = ['p', 'e', 'l', 'o', 't', 'a'];
  const starts = [0.05, 0.11, 0.22, 0.29, 0.44, 0.51];
  const ends = [0.11, 0.22, 0.29, 0.44, 0.51, 0.68];

  const parsed = parseElevenLabsJson({
    alignment: {
      characters: chars,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
  });

  assert.equal(parsed.sourceFormat, 'elevenlabs_tts_alignment');
  assert.equal(parsed.phonemes.length, 6);
  assert.deepEqual(
    parsed.phonemes.map((p) => [p.txt, p.v, p.startSec, p.endSec]),
    [
      ['p', 'A', 0.05, 0.11],
      ['e', 'C', 0.11, 0.22],
      ['l', 'H', 0.22, 0.29],
      ['o', 'E', 0.29, 0.44],
      ['t', 'B', 0.44, 0.51],
      ['a', 'D', 0.51, 0.68],
    ]
  );
});

test('Paso 1: Scribe syllable distribution gives more duration to stressed vowel than unstressed vowels', () => {
  const parsed = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: 'pelota',
        start_time: 0.0,
        end_time: 0.6,
        words: [{ text: 'pelota', start_time: 0.0, end_time: 0.6 }],
      },
    ],
  });

  // In "pelota" (pe-LO-ta), 'o' is the tonic stressed vowel
  const ePh = parsed.phonemes.find((p) => p.txt === 'e');
  const oPh = parsed.phonemes.find((p) => p.txt === 'o');
  const aPh = parsed.phonemes.find((p) => p.txt === 'a');
  assert.ok(ePh && oPh && aPh);
  const durE = ePh.endSec - ePh.startSec;
  const durO = oPh.endSec - oPh.startSec;
  const durA = aPh.endSec - aPh.startSec;
  assert.ok(durO > durE, `Expected stressed 'o' (${durO}) > unstressed 'e' (${durE})`);
  assert.ok(durO > durA, `Expected stressed 'o' (${durO}) > unstressed 'a' (${durA})`);
});

test('Paso 2: priority reducer preserves all critical closures in "pelota", "mamá", and "hola buenos días"', () => {
  const phrases: Array<{ text: string; expectedA: number }> = [
    { text: 'pelota', expectedA: 1 }, // p
    { text: 'mamá', expectedA: 2 },   // m, m
    { text: 'hola buenos días', expectedA: 1 }, // b
  ];

  for (const { text, expectedA } of phrases) {
    const words = text.split(' ');
    const parsed = parseElevenLabsJson({
      language_code: 'spa',
      segments: [
        {
          text,
          start_time: 0,
          end_time: words.length * 0.45,
          words: words.map((w, i) => ({
            text: w,
            start_time: i * 0.45,
            end_time: i * 0.45 + 0.38,
          })),
        },
      ],
    });
    const reduced = normalizePhonemesForLimited(parsed.phonemes, 2, {
      cadence: 2,
      phase: 0,
      applyMixedCadence: true,
    });
    const countA = reduced.filter((p) => p.v === 'A').length;
    assert.equal(countA, expectedA, `"${text}" should keep ${expectedA} A closures, got ${countA}`);
  }
});

test('Paso 2: short non-critical shape between two equal shapes is absorbed, except critical closures A/G', () => {
  const nonCriticalMid: TimedPhoneme[] = [
    { id: '0', wordIndex: 0, v: 'D', txt: 'a', startSec: 0.0, endSec: 0.16, role: 'vowel' },
    { id: '1', wordIndex: 0, v: 'B', txt: 't', startSec: 0.16, endSec: 0.20, role: 'consonant' },
    { id: '2', wordIndex: 0, v: 'D', txt: 'a', startSec: 0.20, endSec: 0.38, role: 'vowel' },
  ];
  const resNonCrit = normalizePhonemesForLimited(nonCriticalMid, 2);
  assert.equal(resNonCrit.length, 1);
  assert.equal(resNonCrit[0].v, 'D');

  const criticalMid: TimedPhoneme[] = [
    { id: '0', wordIndex: 0, v: 'D', txt: 'a', startSec: 0.0, endSec: 0.16, role: 'vowel' },
    { id: '1', wordIndex: 0, v: 'A', txt: 'm', startSec: 0.16, endSec: 0.20, role: 'critical' },
    { id: '2', wordIndex: 0, v: 'D', txt: 'a', startSec: 0.20, endSec: 0.38, role: 'vowel' },
  ];
  const resCrit = normalizePhonemesForLimited(criticalMid, 2);
  assert.ok(resCrit.some((p) => p.v === 'A'), 'Critical closure A between D..D must survive');
});

test('Paso 3: mixed cadence guarantees >=2 frames for normal shapes and preserves closures starting on odd real frames', () => {
  const input: TimedPhoneme[] = [
    { id: '0', wordIndex: 0, v: 'D', txt: 'a', startSec: 0.0, endSec: 5 / 24, role: 'vowel' },
    // Starts on odd real frame 5, duration 1 frame (would vanish on 2s cadence!)
    { id: '1', wordIndex: 0, v: 'A', txt: 'p', startSec: 5 / 24, endSec: 6 / 24, role: 'critical' },
    { id: '2', wordIndex: 0, v: 'C', txt: 'e', startSec: 6 / 24, endSec: 12 / 24, role: 'vowel' },
  ];
  const out = normalizePhonemesForLimited(input, 2, {
    cadence: 2,
    phase: 0,
    applyMixedCadence: true,
  });

  const closure = out.find((p) => p.v === 'A');
  assert.ok(closure, 'Critical closure on odd frame must not be skipped');
  const closureFrames = Math.round((closure.endSec - closure.startSec) * BASE_SCENE_FPS);
  assert.ok(closureFrames >= 2, `Closure must last >=2 frames, got ${closureFrames}`);
  assert.equal(Math.round(closure.startSec * BASE_SCENE_FPS), 5, 'Closure should start on real frame 5');

  const minNormalSec = 2 / BASE_SCENE_FPS - 1e-4;
  for (const p of out) {
    if (p.v !== 'A' && p.v !== 'G') {
      assert.ok(
        p.endSec - p.startSec >= minNormalSec,
        `Non-critical ${p.v} lasted ${(p.endSec - p.startSec) * BASE_SCENE_FPS}f (<2f)`
      );
    }
  }
});

test('Paso 4: fixed mouth lead advances limited mode by 1 frame and matches unshifted timing at 0', () => {
  assert.equal(LIP_SYNC_CONFIG.limitedLeadFrames, 1);
  const t = 10 / BASE_SCENE_FPS;
  assert.equal(computeMouthEvaluationTimeSec(t, true, 0), t);
  assert.ok(
    Math.abs(computeMouthEvaluationTimeSec(t, true, 1) - 11 / BASE_SCENE_FPS) < 1e-6
  );
  // Fluid mode never applies the limited lead offset
  assert.equal(computeMouthEvaluationTimeSec(t, false, 1), t);
});

test('Paso 5: fast speech reduces weak consonants more than slow speech while preserving all critical closures', () => {
  const buildPhrase = (scale: number) =>
    parseElevenLabsJson({
      language_code: 'spa',
      segments: [
        {
          text: 'hola pelota bonita',
          start_time: 0,
          end_time: 1.5 * scale,
          words: [
            { text: 'hola', start_time: 0.0 * scale, end_time: 0.45 * scale },
            { text: 'pelota', start_time: 0.45 * scale, end_time: 1.0 * scale },
            { text: 'bonita', start_time: 1.0 * scale, end_time: 1.5 * scale },
          ],
        },
      ],
    });

  const fastRaw = buildPhrase(0.45).phonemes;
  const slowRaw = buildPhrase(2.0).phonemes;

  const fastOut = normalizePhonemesForLimited(fastRaw, 2);
  const slowOut = normalizePhonemesForLimited(slowRaw, 2);

  const fastCrit = fastOut.filter((p) => p.v === 'A' || p.v === 'G').length;
  const slowCrit = slowOut.filter((p) => p.v === 'A' || p.v === 'G').length;
  assert.equal(fastCrit, 2, 'Fast phrase must keep both p and b closures');
  assert.equal(slowCrit, 2, 'Slow phrase must keep both p and b closures');
  assert.ok(
    fastOut.length < slowOut.length,
    `Expected fast (${fastOut.length}) to have fewer shapes than slow (${slowOut.length})`
  );
});

function makeSyntheticWords(texts: string[], wordDurSec = 0.25) {
  return texts.map((text, i) => ({
    id: `w_${i}`,
    index: i,
    text,
    cleanText: text.replace(/[^\p{L}\p{N}]/gu, ''),
    isAmbientTag: false,
    isWhitespace: false,
    startSec: i * wordDurSec,
    endSec: (i + 1) * wordDurSec,
    punctuation: text.match(/[¿¡?!.,…]+/g)?.join('') ?? '',
    phonemes: [],
  }));
}

function makeSinePcm(
  amplitudesPerWord: number[],
  wordDurSec = 0.25,
  sampleRate = 16000
): Float32Array {
  const totalSamples = Math.round(amplitudesPerWord.length * wordDurSec * sampleRate);
  const pcm = new Float32Array(totalSamples);
  const perWord = Math.round(wordDurSec * sampleRate);
  for (let w = 0; w < amplitudesPerWord.length; w++) {
    const amp = amplitudesPerWord[w];
    const start = w * perWord;
    const end = Math.min(totalSamples, start + perWord);
    for (let i = start; i < end; i++) {
      pcm[i] = amp * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
    }
  }
  return pcm;
}

test('Paso 6: computeWordEmphasis detects sustained loud (+1) and soft (-1) words relative to median with cap', () => {
  const texts = Array.from({ length: 10 }, (_, i) => `palabra${i}`);
  const words = makeSyntheticWords(texts, 0.25);
  // 8 words at 0.30, word 2 sustained loud (0.85), word 7 soft (0.08)
  const amps = [0.30, 0.30, 0.85, 0.30, 0.30, 0.30, 0.30, 0.08, 0.30, 0.30];
  // Use slightly varied baseline so dynamic range clearly reflects real voice
  amps[1] = 0.22;
  amps[4] = 0.38;
  const pcm = makeSinePcm(amps, 0.25, 16000);

  const emphasis = computeWordEmphasis(words, pcm, 16000);
  assert.equal(emphasis[2], 1, 'Sustained loud word must be marked +1');
  assert.equal(emphasis[7], -1, 'Clearly soft word must be marked -1');
  assert.equal(emphasis.filter((e) => e === 1).length, 1);
  assert.equal(emphasis.filter((e) => e === -1).length, 1);
});

test('Paso 6: uniform synthetic audio marks nothing without "!", and marks +1 with "!" / "¡"', () => {
  const plainWords = makeSyntheticWords(['hola', 'como', 'estas', 'hoy', 'amigo', 'bien'], 0.25);
  const exclWords = makeSyntheticWords(['hola', '¡corre!', 'estas', 'hoy', 'amigo', 'bien'], 0.25);
  const uniformPcm = makeSinePcm([0.35, 0.36, 0.35, 0.35, 0.36, 0.35], 0.25, 16000);

  const plainEmp = computeWordEmphasis(plainWords, uniformPcm, 16000);
  assert.deepEqual(plainEmp, [0, 0, 0, 0, 0, 0], 'Uniform audio without "!" must not mark emphasis');

  const exclEmp = computeWordEmphasis(exclWords, uniformPcm, 16000);
  assert.equal(exclEmp[1], 1, 'Exclamation word must get +1 even on uniform audio');
  assert.equal(exclEmp.filter((e) => e === -1).length, 0);
});

test('Paso 6: applyMouthEmphasis shifts only B-C-D, scales ±6%, leaves E/F/H/A/G and customOverride intact', () => {
  assert.deepEqual(applyMouthEmphasis('B', 1, false, true), { letter: 'C', mouthScale: 1.06 });
  assert.deepEqual(applyMouthEmphasis('C', 1, false, true), { letter: 'D', mouthScale: 1.06 });
  assert.deepEqual(applyMouthEmphasis('D', 1, false, true), { letter: 'D', mouthScale: 1.06 });
  assert.deepEqual(applyMouthEmphasis('E', 1, false, true), { letter: 'E', mouthScale: 1.06 });
  assert.deepEqual(applyMouthEmphasis('F', 1, false, true), { letter: 'F', mouthScale: 1.06 });
  assert.deepEqual(applyMouthEmphasis('H', 1, false, true), { letter: 'H', mouthScale: 1.06 });

  assert.deepEqual(applyMouthEmphasis('D', -1, false, true), { letter: 'C', mouthScale: 0.94 });
  assert.deepEqual(applyMouthEmphasis('C', -1, false, true), { letter: 'B', mouthScale: 0.94 });
  assert.deepEqual(applyMouthEmphasis('B', -1, false, true), { letter: 'B', mouthScale: 0.94 });

  // Critical closures A & G are never modified or scaled
  assert.deepEqual(applyMouthEmphasis('A', 1, false, true), { letter: 'A', mouthScale: 1 });
  assert.deepEqual(applyMouthEmphasis('G', -1, false, true), { letter: 'G', mouthScale: 1 });

  // Explicit customOverride and resting mouth are never modified or scaled
  assert.deepEqual(applyMouthEmphasis('B', 1, true, true), { letter: 'B', mouthScale: 1 });
  assert.deepEqual(applyMouthEmphasis('X', 1, false, false), { letter: 'X', mouthScale: 1 });
});

test('Paso 6: evaluateSceneFrame applies emphasis without altering mouthChart, and missing emphasis matches baseline identically', () => {
  const baseTranscript = parseElevenLabsJson({
    alignment: {
      characters: ['e', 'p', 'a'],
      character_start_times_seconds: [0.0, 0.2, 0.4],
      character_end_times_seconds: [0.2, 0.4, 0.6],
    },
  });
  const sceneNoEmphasis = createDefaultSceneProject();
  sceneNoEmphasis.animationStyle = 'fluida';
  sceneNoEmphasis.durationSec = 1;
  sceneNoEmphasis.transcript = baseTranscript;

  const baseFrameC = evaluateSceneFrame(sceneNoEmphasis, 0.05, DEFAULT_GESTURES, undefined);
  assert.equal(baseFrameC.expr.letter, 'C');
  assert.equal(baseFrameC.expr.mouthScale, undefined);

  const emphTranscript = {
    ...baseTranscript,
    words: baseTranscript.words.map((w) => ({ ...w, emphasis: 1 as const })),
  };
  const sceneWithEmphasis = { ...sceneNoEmphasis, transcript: emphTranscript };
  const emphFrameC = evaluateSceneFrame(sceneWithEmphasis, 0.05, DEFAULT_GESTURES, undefined);
  assert.equal(emphFrameC.expr.letter, 'D'); // C -> D on +1
  assert.equal(
    emphFrameC.expr.mouthScale,
    undefined,
    'Debe mantener escala 1:1 por defecto para evitar saltos de tamaño en picos'
  );
  assert.equal(emphFrameC.expr.mouthMode, baseFrameC.expr.mouthMode, 'Must never change mouth chart');

  // When enableAudioPeakMouthScale is explicitly enabled, it applies the dynamic scale
  const sceneWithPeakScale = { ...sceneWithEmphasis, enableAudioPeakMouthScale: true };
  const scaledFrameC = evaluateSceneFrame(sceneWithPeakScale, 0.05, DEFAULT_GESTURES, undefined);
  assert.equal(scaledFrameC.expr.mouthScale, 1.06, 'Debe aplicar escala dinámica al activar la opción');

  // Critical closure 'p' (A) stays untouched
  const emphFrameA = evaluateSceneFrame(sceneWithPeakScale, 0.25, DEFAULT_GESTURES, undefined);
  assert.equal(emphFrameA.expr.letter, 'A');
  assert.equal(emphFrameA.expr.mouthScale, undefined);

  // clearWordEmphasisFromTranscript removes emphasis cleanly
  const cleared = clearWordEmphasisFromTranscript(
    applyWordEmphasisToTranscript(baseTranscript, makeSinePcm([0.5], 0.6, 16000), 16000)
  );
  assert.equal(cleared.words[0].emphasis, undefined);
});

test('analyzeAudioDynamicsForAi detects impact spikes, sustained loud bursts, and quiet spans', () => {
  const sr = 16000;
  // Build 4.0s clip at 0.25s blocks:
  // 0.00-1.00: normal speech (~0.25)
  // 1.00-1.75: silence (0.0) -> quietSpan >= 0.4s
  // 1.75-2.00: sharp explosion spike (~0.95) with no speech word
  // 2.00-2.75: normal speech (~0.25)
  // 2.75-3.50: sustained loud shout (~0.88)
  // 3.50-4.00: normal speech (~0.22)
  const amps = [
    0.25, 0.24, 0.26, 0.23,
    0, 0, 0,
    0.95,
    0.25, 0.24, 0.26,
    0.88, 0.9, 0.85,
    0.22, 0.21,
  ];
  const pcm = makeSinePcm(amps, 0.25, sr);
  const words = [
    { text: 'hola', startSec: 0.1, endSec: 0.8 },
    { text: '¡cuidado!', startSec: 2.75, endSec: 3.45 },
  ];

  const dyn = analyzeAudioDynamicsForAi(pcm, sr, words);
  assert.equal(dyn.hasDynamicRange, true);
  assert.ok(dyn.peaks.length >= 2, `Expected at least 2 peaks, got ${dyn.peaks.length}`);

  const spike = dyn.peaks.find((p) => p.peakSec >= 1.7 && p.peakSec <= 2.05);
  assert.ok(spike, 'Should detect sharp non-verbal explosion spike around 1.75-2.0s');
  assert.equal(spike.kind, 'impact_spike');
  assert.ok(spike.intensity === 'extreme' || spike.intensity === 'high');
  assert.equal(spike.nearestWord, undefined, 'Non-verbal explosion in silence gap has no nearestWord');

  const shout = dyn.peaks.find((p) => p.peakSec >= 2.75 && p.peakSec <= 3.55);
  assert.ok(shout, 'Should detect sustained loud shout around 2.75-3.5s');
  assert.equal(shout.kind, 'loud_burst');
  assert.equal(shout.nearestWord, '¡cuidado!');

  assert.ok(
    dyn.quietSpans.some((q) => q.startSec >= 0.95 && q.endSec <= 1.8 && q.durationSec >= 0.5),
    'Should detect quiet silence span before the explosion'
  );
});

test('Decoupled 1s lip-sync: limitada mode preserves all consonants without omitting letters, while body stays on 2s', () => {
  const chars = ['h', 'o', 'l', 'a', 'd', 'e', 't', 'o', 'd', 'o'];
  const starts = [0.00, 0.05, 0.12, 0.18, 0.28, 0.33, 0.38, 0.44, 0.52, 0.57];
  const ends   = [0.05, 0.12, 0.18, 0.28, 0.33, 0.38, 0.44, 0.52, 0.57, 0.68];

  const transcript = parseElevenLabsJson({
    alignment: {
      characters: chars,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
  });

  const scene = createDefaultSceneProject();
  scene.animationStyle = 'limitada';
  scene.durationSec = 1.0;
  scene.transcript = transcript;

  // Frame 0 vs Frame 1: body is on 2s (cuerpo does not move between frame 0 and 1)
  const f0 = evaluateSceneFrame(scene, 0 / BASE_SCENE_FPS, DEFAULT_GESTURES, undefined);
  const f1 = evaluateSceneFrame(scene, 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, undefined);
  assert.equal(f0.expr.bodyDy, f1.expr.bodyDy, 'Body must stay on 2s in limitada');

  // Short consonant 'd' at ~0.30s (0.28-0.33s = ~50ms, would previously be dropped by 2-frame filter)
  const fD = evaluateSceneFrame(scene, 0.30, DEFAULT_GESTURES, undefined);
  assert.equal(fD.expr.letter, 'B', 'Consonant "d" must not be omitted');

  // Short consonant 't' at ~0.40s (0.38-0.44s)
  const fT = evaluateSceneFrame(scene, 0.40, DEFAULT_GESTURES, undefined);
  assert.equal(fT.expr.letter, 'B', 'Consonant "t" must not be omitted');
});

test('Fast speech never freezes open-mouth shapes across consecutive 24fps frames in fluida or limitada (all mouth charts)', () => {
  const fastWords = ['cada', 'palabra', 'rápida', 'pasa', 'para', 'nada'];
  const wordDur = 0.19;
  const transcript = parseElevenLabsJson({
    language_code: 'spa',
    segments: [
      {
        text: fastWords.join(' '),
        start_time: 0,
        end_time: fastWords.length * wordDur,
        pace_hint: 'fast',
        words: fastWords.map((w, i) => ({
          text: w,
          start_time: Number((i * wordDur).toFixed(3)),
          end_time: Number(((i + 1) * wordDur - 0.01).toFixed(3)),
        })),
      },
    ],
  });

  // Confirm normalizePhonemesForLimited prevents long open-vowel plateaus in limitada
  const limitedFast = normalizePhonemesForLimited(transcript.phonemes, 2, {
    cadence: 2,
    phase: 0,
    applyMixedCadence: true,
    audioSpeechRate: 5.5,
  });
  const maxOpenHold = Math.max(
    ...limitedFast
      .filter((p) => p.v === 'C' || p.v === 'D' || p.v === 'E' || p.v === 'F')
      .map((p) => p.endSec - p.startSec)
  );
  assert.ok(
    maxOpenHold <= LIP_SYNC_CONFIG.fastSpeechMaxOpenHoldSec + 0.06,
    `Limited fast open vowel plateau (${maxOpenHold.toFixed(3)}s) must stay articulated`
  );
  assert.ok(limitedFast.filter((p) => p.v === 'A').length >= 3, 'Must preserve bilabial p/b closures');

  // Evaluate 24fps timeline in BOTH fluida and limitada on Wide-Open chart:
  // never hold the identical open vowel across >= 2 consecutive frames without articulation!
  const totalFrames = Math.floor(fastWords.length * wordDur * BASE_SCENE_FPS);
  for (const style of ['fluida', 'limitada'] as const) {
    const scene = createDefaultSceneProject();
    scene.animationStyle = style;
    scene.durationSec = fastWords.length * wordDur + 0.2;
    scene.transcript = transcript;
    scene.gestureBeats[0].overrides = { mouthChart: 'Wide-Open' };

    const letters: string[] = [];
    for (let f = 0; f < totalFrames; f++) {
      const ev = evaluateSceneFrame(scene, f / BASE_SCENE_FPS, DEFAULT_GESTURES, undefined);
      letters.push(ev.expr.letter);
    }

    let maxSameOpenRun = 1;
    let curRun = 1;
    for (let i = 1; i < letters.length; i++) {
      const isOpen = letters[i] === 'C' || letters[i] === 'D' || letters[i] === 'E' || letters[i] === 'F';
      if (isOpen && letters[i] === letters[i - 1]) {
        curRun++;
        if (curRun > maxSameOpenRun) maxSameOpenRun = curRun;
      } else {
        curRun = 1;
      }
    }
    assert.ok(
      maxSameOpenRun <= 1,
      `[${style}] Fast speech stuck open mouth (${maxSameOpenRun} identical open frames in a row): ${letters.join(',')}`
    );
  }
});


