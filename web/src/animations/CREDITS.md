# Animations

All five Lottie files here are original work, authored for this project. No
third-party licence obligations, no attribution to track.

They are self-hosted rather than CDN-loaded, so the strict CSP needs no
exceptions, and each is 3–7 KB and lazy-loaded.

| File | Used by | Behaviour |
|---|---|---|
| `scanning.json` | verification in progress | loops — pulsing rings over an ID card |
| `approved.json` | approved | plays once — circle, then checkmark |
| `review.json` | needs review | loops — clock hands turning |
| `rejected.json` | rejected | plays once — deliberately understated |
| `offline.json` | service unavailable | loops — signal bars with a slash |

`node scripts/validate-animations.mjs` checks the structure of every file: layer
in/out points, keyframe ordering, shape groups ending in a transform, and bezier
tangent arrays matching their vertex counts. A malformed Lottie does not throw —
it renders an empty box in silence.

Every animation has a static SVG counterpart in `src/components/StaticMark.tsx`,
used when `prefers-reduced-motion: reduce` is set. Four of the five loop
indefinitely, which is exactly the motion that setting exists to suppress.
