# ContestBell Motion & Interaction Architecture

> Motion encodes **time** or **state** — never decoration. When idle, the interface is quiet and precise. Every real event (a contest approaching, starting, or triggering a reminder) earns one deliberate physical moment.

---

## 1. Reference Study (6 High-Craft Benchmarks)

| Reference | What It Does Well | What We Adapt for ContestBell |
|---|---|---|
| **Linear** | Snappy deceleration curves (`ease-out-expo`), direct-manipulation list/layout reordering (`layoutId`), keyboard-first speed, zero overshoot bounce. | `snappy` spring & sharp deceleration curves (`cubic-bezier(0.16, 1, 0.3, 1)`), smooth row reordering across platform filters (`LayoutGroup` / `layout`), zero sluggishness on row clicks and command actions. |
| **Vercel** | Restraint and silence as confidence: hairline borders, subtle radial light fields, crisp state changes, static clarity until data actually shifts. | Quiet idle dashboard surface; tabular numeric discipline (`tabular-nums`); no constant pulse/float noise when the next contest is hours away. |
| **Stripe** | Narrative progression and multi-layered ambient light gradients tied cleanly to state rather than arbitrary jitter. | Single-variable atmospheric **Living Field** (`--tension` from `0` to `1`) whose warmth and subtle radial rings evolve smoothly as a starred/upcoming contest approaches `T-0`. |
| **Raycast** | Tactile command launcher physics, instant keyboard navigation, compact morphing action chips, spotlight border precision. | Keyboard-scrubbable controls, **Remind me** chip morph (`1d / 1h / 30m / 10m` behind feature flag), clean row hover underline/edge sweep without card scaling. |
| **Arc (The Browser Company)** | Spatial continuity between list items and full detail views via shared-element morphs and directional transitions (`nav-forward` / `nav-back`). | React `<ViewTransition>` shared-element morph (`contest-${slug}`) from dashboard row into `/contests/[slug]`, plus circular radial clip reveal on theme switch. |
| **Godly / Awwwards Kinetic Timelines** | Scrubbable horizontal time axes with fixed playheads, inertial drag, clash/overlap bands, and masked editorial typography reveals tied cleanly to scroll position. | **Time Ribbon**: DOM + CSS-transform scrubbable `24h / 7d / 30d` contest timeline with fixed `"now"` playhead and clash highlighting; CSS `@supports (animation-timeline: view())` masked headline/section rise. |

---

## 2. Core Principles & Budget

1. **Idle Silence, Event Punctuation:** Far from any contest (`--tension < 0.25`), the page sits still. Within 1h (`0.25–0.75`), 10m (`0.75–1.0`), or at `T-0` / reminder trigger, the UI expresses urgency through `--tension` rings, the thin seconds progress arc, and a single **Bell Physics** strike.
2. **Removed Legacy Effects (Deleted, Not Hidden):**
   - 3D card tilt (`HeroCard` RAF mouse tilt)
   - `fireConfetti` particle explosions
   - Konami easter egg (`KONAMI` + `playFranticBell`)
   - Magnetic button RAF translation (`btn-magnetic`)
   - Scroll hijacking / decorative top scroll-progress bars
   - `FlipDigit` mechanical tumbling digit boxes
   - Hover-triggered looping bell swing (`bell-swing` / `playBellChime`)
   - Generic radial cursor spotlight (`contest-row::before`) and scale hovers
3. **Technology Choices & JS Budget:**
   - **Baseline production bundle** (`.next/static/chunks/*.js`): `210.37 KB` gzipped.
   - **Target added motion JS budget**: `< 120 KB` gzipped total.
   - **CSS + Platform APIs first:** React `<ViewTransition>` + `transitionTypes`, CSS View Transition pseudo-elements, CSS `@supports (animation-timeline: view())` with static fallbacks, CSS `transform` / `opacity` / lightweight gradients.
   - **JS Physics (`motion`):** `LazyMotion` with `domAnimation` (`m.*` components only — never full `motion.*` bundle), dynamically avoiding GSAP or Three.js (unneeded for DOM/CSS-transform timelines and spring pendulums).
4. **Performance & Accessibility Guardrails:**
   - Only animate `transform`, `opacity`, and lightweight radial gradients / `clip-path` reveals.
   - Pause ambient RAF/timers when `document.visibilityState !== "visible"`.
   - Adaptive Living Field degradation: if frame delta exceeds `> 28ms` repeatedly (low-end device throttling), freeze ambient ring updates to a static gradient.
   - Strict `@media (prefers-reduced-motion: reduce)` parity: static layout, `0s` transitions, static countdown ring, zero scroll/pendulum motion.
   - Zero layout shift (`CLS < 0.1`): tabular figures everywhere for live timers.

---

## 3. Signature Mechanics

### Signature 1 — Time Ribbon (`components/TimeRibbon.tsx`)
- Replaces static summary clutter at the top of the dashboard with an interactive horizontal DOM + CSS-transform timeline (no `<canvas>` so links, focus, and screen readers work natively).
- **Fixed `"now"` playhead**, zoom modes **`24h` / `7d` / `30d`**, horizontal platform-colored lanes (`CF`, `CC`, `LC`, `AC`, etc.).
- **Contest pills**: positioned via `translateX`, width proportional to `durationSec`, overlap detection renders an explicit **clash highlight** band & badge.
- **Input parity**: pointer drag with velocity inertia, trackpad/Shift+wheel scrub, zoom buttons + pinch distance, `ArrowLeft` / `ArrowRight` keyboard scrub (`Home` jumps back to Now), swipeable strip on mobile viewports.
- **Bidirectional coupling**: hovering/focusing a pill highlights its corresponding dashboard list row and vice versa; focusing a pill expands inline quick-actions (`Countdown` + `Remind me`).

### Signature 2 — Living Field (Background)
- Driven by one normalized CSS custom property **`--tension` (`0..1`)** computed from the nearest relevant contest (prefers reminded/hero contest):
  - `> 1h`: `--tension <= 0.2` (virtually still atmospheric tint)
  - `<= 1h`: `0.25..0.7` (slow subtle concentric radial pulse originating behind the hero card)
  - `<= 10m`: `0.7..0.98` (tighter, faster pulse cadence)
  - `Live`: `1.0` (steady warm glow, no frantic flashing)
- Pure CSS radial gradients + optional lightweight SVG rings, paused on `visibilitychange`, adaptive frame guard, static under `prefers-reduced-motion`.

### Signature 3 — Bell Physics (`components/BrandLogo.tsx`)
- The geometric bell mark acts as a damped spring pendulum (`heavy`/`soft` parameters in `lib/motion.ts`) responding subtly to pointer/scroll velocity (clamped to `±7deg`).
- **Strike event** (contest hits `T-0` live OR a reminder triggers): executes one crisp strike swing + emits 2–3 expanding concentric sound-wave arcs from the acoustic braces, then settles cleanly to rest. Never loops.

---

## 4. Token Reference (`lib/motion.ts`)

- **Springs**:
  - `snappy`: `{ stiffness: 460, damping: 34, mass: 0.75 }` — chips, focus ring, layout switches, filter transitions
  - `soft`: `{ stiffness: 260, damping: 28, mass: 0.9 }` — pill expansions, panel transitions, gentle pendulum return
  - `heavy`: `{ stiffness: 180, damping: 16, mass: 1.25 }` — Bell strike pendulum & deliberate modal settle
- **Durations & Easings**:
  - `micro`: `140ms`, `standard`: `240ms`, `morph`: `380ms`, `reveal`: `480ms`
  - `easeOutExpo`: `[0.16, 1, 0.3, 1]`
  - `easeInOutQuint`: `[0.83, 0, 0.17, 1]`
