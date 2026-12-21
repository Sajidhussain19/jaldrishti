# JalDrishti

**AI that makes every village water test trustworthy, and makes it act.**
iQOO Builders Cup · Open Innovation · Team DommDamm (Shaik Sajid Hussain, Fayaz Dudekula, Hussain Babu Dudekula)

India's Jal Jeevan Mission has trained 24.8 lakh women to test village water with Field Test Kits (FTKs). The colour strips are read by eye and typed in by hand, and CAG audits have found the data unreliable. JalDrishti turns a phone photo of the strip into a reading the district can trust, and acts on a bad result the same minute.

## What it does

1. **Read** – the strip sits on a printed colour card with 8 reference colours. The app corrects for lighting and reads six pads: pH, hardness, iron, nitrate, free chlorine, fluoride (limits: BIS IS 10500:2012).
2. **Prove** – every test keeps the photo, GPS, time and a photo fingerprint. Re-used photos and tests far from the registered tap are rejected.
3. **Explain** – the verdict is spoken in Telugu, Hindi or English.
4. **Act** – a bad result raises the lab-confirmation request JJM rules require, alerts the families on that tap, and opens a repair ticket.
5. **See** – a district dashboard shows hotspots and testers whose data looks copied.

## How the reading works (`core.js`)

- **Calibration:** a least-squares affine colour map (linear RGB) fitted from the 8 reference patches on the card, then a local-white correction beside each pad for shadows.
- **Classification:** each corrected pad colour is matched to the manufacturer chart in CIELAB (ΔE76), with a confidence score from the gap to the second-best level.
- **Fail-safe:** low confidence, a large ΔE, or a card that is too dark returns "please retake", never a guess.
- **Fake-photo check:** a 256-bit difference hash plus the raw colours of every sampled patch. A re-used photo matches both; a new photo of the same card never does.

## Accuracy (frozen test set)

`node eval.js 300` runs 300 simulated strip photos (seeds fixed) with dim light, yellow and blue bulbs, shadows and sensor noise. "Reading by eye" is the same photos matched to the chart with no correction.

| | JalDrishti | Reading by eye |
|---|---|---|
| Pads read correctly | 99.0% | 81.6% |
| Whole test fully correct | 95.3% | 40.7% |
| Unsafe pad shown as safe | 0 | 20 |

`node fp_test.js`: re-used photos caught 30/30; genuine new photos wrongly rejected 0/400.

These are **simulated** strips. Validation on real FTKs against lab readings is the next step.

## Run it

```
node build.js            # inlines core.js + eval results into dist/index.html
open dist/index.html     # or serve the folder; works offline on a phone
node eval.js 300         # accuracy test
node fp_test.js          # fake-photo test
python3 test_e2e.py      # end-to-end browser test (needs playwright)
```

No server or API key is needed for the prototype: everything runs on the device.

## Files

| File | What it is |
|---|---|
| `core.js` | Card layout, strip simulator, calibration, classifier, fingerprint |
| `app.html` | The app UI (tester flow, history, district dashboard, accuracy) |
| `build.js` | Builds the single-file app into `dist/index.html` |
| `eval.js`, `eval_results.json` | Frozen accuracy test and its results |
| `fp_test.js` | Fake-photo detection test |
| `test_e2e.py` | Browser test of the full flow |

## Next

Real-kit validation against lab readings · Nalgonda district pilot · integration with JJM's Water Quality Management Information System · H2S vial (bacteria) reading · on-device model packaged as an Android app.

Dashboard figures and villages in the prototype are sample data.
