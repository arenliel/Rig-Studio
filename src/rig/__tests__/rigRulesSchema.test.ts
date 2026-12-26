import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EXPRESSION,
  resolveEffectiveBrowPivot,
  resolveEffectiveClipPupils,
  resolveEffectiveShadowFollow,
  resolveEffectiveTorsoShadowOffsetX,
} from '../defaultProfiles';
import { buildRigBundleFromRaw, createFlexibleRigDefinition } from '../rigLoader';

test('resolveEffective facialRigRules prefers RigDefinition over ExpressionState fallback', () => {
  assert.equal(resolveEffectiveBrowPivot(undefined, undefined), 'center');
  assert.equal(resolveEffectiveBrowPivot(undefined, { bpivot: 'inner' }), 'inner');
  assert.equal(
    resolveEffectiveBrowPivot({ facialRigRules: { browPivot: 'center' } }, { bpivot: 'inner' }),
    'center'
  );
  assert.equal(
    resolveEffectiveBrowPivot({ facialRigRules: { browPivot: 'inner' } }, { bpivot: 'center' }),
    'inner'
  );

  assert.equal(resolveEffectiveClipPupils(undefined, undefined), true);
  assert.equal(resolveEffectiveClipPupils(undefined, { clip: false }), false);
  assert.equal(
    resolveEffectiveClipPupils({ facialRigRules: { clipPupils: false } }, { clip: true }),
    false
  );
  assert.equal(
    resolveEffectiveClipPupils({ facialRigRules: { clipPupils: true } }, { clip: false }),
    true
  );
});

test('resolveEffective shadowRigRules combines manual torsoShadowOffsetX base with expr.tsh delta', () => {
  assert.equal(resolveEffectiveShadowFollow(undefined, undefined), true);
  assert.equal(resolveEffectiveShadowFollow(undefined, { shadowFollow: false }), false);
  assert.equal(
    resolveEffectiveShadowFollow(
      { shadowRigRules: { neckShadowFollowHead: false } },
      { shadowFollow: true }
    ),
    false
  );
  assert.equal(
    resolveEffectiveShadowFollow(
      { shadowRigRules: { neckShadowFollowHead: true } },
      { shadowFollow: false }
    ),
    true
  );

  assert.equal(resolveEffectiveTorsoShadowOffsetX(undefined, undefined), null);
  assert.equal(resolveEffectiveTorsoShadowOffsetX(undefined, { tsh: 24 }), 24);
  assert.equal(
    resolveEffectiveTorsoShadowOffsetX(
      { shadowRigRules: { torsoShadowOffsetX: -30 } },
      { tsh: null }
    ),
    -30
  );
  assert.equal(
    resolveEffectiveTorsoShadowOffsetX(
      { shadowRigRules: { torsoShadowOffsetX: -30 } },
      { tsh: 24 }
    ),
    -6
  );
  assert.equal(
    resolveEffectiveTorsoShadowOffsetX(
      { shadowRigRules: { torsoShadowOffsetX: null } },
      { tsh: 24 }
    ),
    24
  );
});

test('rigLoader preserves facialRigRules and shadowRigRules across buildRigBundleFromRaw', () => {
  const rigDef = createFlexibleRigDefinition('char_rules_test', 'Rules Tester', {}, [], {
    facialRigRules: { browPivot: 'inner', clipPupils: false },
    shadowRigRules: { neckShadowFollowHead: false, torsoShadowOffsetX: -18 },
  });
  const bundle = buildRigBundleFromRaw(
    'Rules Tester.psd',
    true,
    1000,
    1000,
    {},
    {},
    {},
    rigDef
  );
  assert.deepEqual(bundle.rigDefinition.facialRigRules, {
    browPivot: 'inner',
    clipPupils: false,
  });
  assert.deepEqual(bundle.rigDefinition.shadowRigRules, {
    neckShadowFollowHead: false,
    torsoShadowOffsetX: -18,
  });
  assert.equal(resolveEffectiveBrowPivot(bundle.rigDefinition, DEFAULT_EXPRESSION), 'inner');
  assert.equal(resolveEffectiveClipPupils(bundle.rigDefinition, DEFAULT_EXPRESSION), false);
  assert.equal(resolveEffectiveShadowFollow(bundle.rigDefinition, DEFAULT_EXPRESSION), false);
  assert.equal(
    resolveEffectiveTorsoShadowOffsetX(bundle.rigDefinition, { ...DEFAULT_EXPRESSION, tsh: 40 }),
    22
  );
});
