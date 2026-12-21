// Frozen evaluation: 300 simulated cards, seeds 1..300, never changed.
require('./core.js');
const JD = globalThis.JD;
const N = +(process.argv[2] || 300);

// chart sanity: closest pair of levels on each pad
for (const p of JD.PADS) {
  let m = 1e9;
  for (let i = 0; i < p.levels.length; i++) for (let j = i + 1; j < p.levels.length; j++) {
    const a = JD.rgb2lab(p.levels[i].rgb), b = JD.rgb2lab(p.levels[j].rgb);
    m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  console.log(`chart ${p.key.padEnd(9)} min dE between levels = ${m.toFixed(1)}`);
}

const SET = [];
for (let s = 1; s <= N; s++) SET.push(JD.makeSample(s * 7919));
function run(calibrate) {
  let padUnsafe = 0, padUnsafeCaught = 0, padMissed = 0, pads = 0, correct = 0, cards = 0, allRight = 0, unsafeTrue = 0, unsafeCaught = 0, falseAlarm = 0, safeTrue = 0, unclear = 0, failed = 0;
  for (const { img, levelIdx } of SET) {
    const out = JD.readCard(img, { calibrate });
    cards++;
    if (!out.ok) { failed++; continue; }
    let all = true;
    out.results.forEach((r, i) => { pads++; if (r.index === levelIdx[i]) correct++; else all = false; const u = !JD.PADS[i].levels[levelIdx[i]].safe; if (u) { padUnsafe++; if (!r.safe) padUnsafeCaught++; else if (!r.unclear) padMissed++; } });
    if (all) allRight++;
    const trulyUnsafe = levelIdx.some((li, i) => !JD.PADS[i].levels[li].safe);
    if (trulyUnsafe) { unsafeTrue++; if (out.unsafe) unsafeCaught++; } else { safeTrue++; if (out.unsafe) falseAlarm++; }
    if (out.unclear) unclear++;
  }
  return { padUnsafeRecall: padUnsafeCaught / padUnsafe, silentMisses: padMissed, padAccuracy: correct / pads, cardAllCorrect: allRight / cards, unsafeRecall: unsafeCaught / unsafeTrue,
    falseAlarmRate: falseAlarm / Math.max(1, safeTrue), unclearRate: unclear / cards, failed, cards };
}
const pct = x => (100 * x).toFixed(1) + '%';
const a = run(true), b = run(false);
console.log('\n                      JalDrishti   reading-by-eye baseline');
for (const k of ['padUnsafeRecall', 'padAccuracy', 'cardAllCorrect', 'unsafeRecall', 'falseAlarmRate', 'unclearRate'])
  console.log(k.padEnd(20), pct(a[k]).padStart(10), pct(b[k]).padStart(14));
console.log('silent misses (unsafe pad shown safe, not flagged unclear):', a.silentMisses, 'vs', b.silentMisses);
console.log('cards', a.cards, 'failed(calibrated)', a.failed, 'failed(baseline)', b.failed);
require('fs').writeFileSync(__dirname + '/eval_results.json', JSON.stringify({ N, jaldrishti: a, baseline: b }, null, 2));
