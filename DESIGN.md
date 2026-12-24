# CaféQuest — Design System (`DESIGN.md`)

**Aesthetic direction:** *Warm Flagship + Tactile Café Passport* — fuses Starbucks' disciplined four-tier green color-blocking and gold-only rewards ceremony with CaféQuest's Parisian bottle-green awning, perforated loyalty stamp cards, and dotted till-receipt numbers.

---

## 1. Visual Theme & Atmosphere

- **Warm, crafted, physical:** Canvas is toasted café paper (`#f5f1e8`) and ceramic linen (`#ece6da`), never sterile pure white or cold tech gray. Dark bands use deep House Green (`#163327`), evoking painted storefront wood and espresso-bar counters.
- **Disciplined color roles:** Greens carry structure, navigation, and actions. Gold (`#c4923a` / `#e0b05c`) is **strictly reserved** for gamification ceremony: XP rewards, stamps, ranks, podium badges, and progress fills.
- **Tactile print metaphors:**
  - **Scalloped awning strip** under the sticky header anchors every screen to a neighborhood storefront.
  - **Café Passport card** (dark House Green surface with perforated edge divider, stamped gold cups, and mono stats) acts as the signature hero & profile artifact.
  - **Loyalty Stamp Cards** render quest progress as dashed circles filled by rotated stamped cup icons (`<= 10` target), falling back to a gold progress bar for larger targets.
  - **Till-receipt rows** use `IBM Plex Mono` with dotted leaders (`border-bottom: 2px dotted var(--line)`) for XP, check-in counts, coordinates, and stats.

---

## 2. Color Palette & Roles

| Token | Hex | Role |
|-------|-----|------|
| `--house` | `#163327` | House Deep Green — full-bleed feature bands, passport cards, #1 podium card, footer bookend |
| `--house-elev` | `#1e4233` | Elevated surface on `--house` bands |
| `--awning` | `#1e4b38` | Storefront Green — wordmark, scalloped awning, light-surface links, ghost button border |
| `--accent` | `#00754a` | Luminous Green — primary filled pill CTAs |
| `--accent-deep` | `#005c3a` | Hover / active state for primary CTAs |
| `--mint` | `#dcece4` | Pale Mint Wash — category chips, verified badges, success & notice banners |
| `--paper` | `#f5f1e8` | Warm Paper — primary page canvas |
| `--linen` | `#ece6da` | Ceramic Linen — secondary washes, segmented control track |
| `--card` | `#fffdf9` | Crisp Card — raised light containers and sticky header |
| `--ink` | `#1f1914` | Espresso Ink — primary text (never `#000000`) |
| `--ink-soft` | `#5e5247` | Roasted Umber — secondary text (WCAG AA `>= 5.5:1` on paper/card) |
| `--on-dark` | `#f5f1e8` | Primary text on `--house` surfaces |
| `--on-dark-soft` | `#c9ddd2` | Secondary text on `--house` surfaces (AA contrast) |
| `--gold` | `#c4923a` | Rewards Gold — stamps, active rank indicators, top-3 podium accents, focus rings |
| `--gold-bright` | `#e0b05c` | Gold accents / progress fill on `--house` dark green |
| `--gold-soft` | `#f6ebd6` | Gold wash for XP chips & filled stamps |
| `--gold-ink` | `#734c0e` | High-contrast text inside `--gold-soft` chips |
| `--line` | `#dfd5c3` | Warm Hairline — borders, dividers, receipt dotted leaders |
| `--danger` | `#a33628` | Error text & destructive accents |
| `--danger-soft` | `#f9e6e2` | Error banner wash |

**Strict rules:**
- Never use gradients for general backgrounds (only subtle horizontal shimmer inside progress bars).
- Never use gold on ordinary navigation links, form controls, or default buttons.
- Never place muted gray text on dark green bands — always use `--on-dark` or `--on-dark-soft`.

---

## 3. Typography Rules

Fonts loaded via `next/font/google` in `apps/web/app/layout.tsx`:

- **Display (`--font-display`):** `Fraunces` (`SOFT`, `WONK`, `opsz` axes), fallback `Georgia, serif`.
  - Hero `h1`: `clamp(2.4rem, 5.5vw, 3.7rem)`, weight `700`, line-height `1.06`, letter-spacing `-0.02em`.
  - Page `h1`: `clamp(1.9rem, 4vw, 2.5rem)`, weight `700`, line-height `1.1`.
  - Section `h2`: `1.45rem`, weight `600`, line-height `1.2`.
  - Card `h3`: `1.12rem`, weight `600`, line-height `1.25`.
- **Body (`--font-body`):** `Karla`, fallback `system-ui, sans-serif`.
  - Default `1rem` (`16px`), line-height `1.55`, letter-spacing `-0.01em`.
  - Form inputs always `>= 16px` to avoid iOS auto-zoom.
- **Mono (`--font-mono`):** `IBM Plex Mono` (`400`, `600`, `700`), fallback `ui-monospace, monospace`.
  - Used for XP totals, step indices (`01`, `02`, `03`), coordinates, receipt stats, leaderboard positions, QR URLs.

---

## 4. Layout & Page Rhythm

- **Flagship container:** `max-width: 1120px`, horizontal padding `1.25rem` (desktop `2rem`).
- **Narrow focus container (`.container--narrow`):** `max-width: 520px` for `/login` and `/checkin`.
- **Mobile bottom clearance:** `padding-bottom: 5.75rem` below `720px` to clear the sticky 5-tab mobile bar (`min-height: 48px` + `env(safe-area-inset-bottom)`).
- **Home page color-block rhythm:**
  1. Warm Paper Split Hero (editorial copy + live city chip left; tactile House Green **Café Passport** artifact right).
  2. Full-bleed House Deep Green band (`How the hunt works` — 3-column numbered step cards with proper `<h3>` headings).
  3. Warm Paper discovery band (`Fresh in <City>` 3-column café grid + featured active quests preview).
  4. House Deep Green footer bookend (gold cup icon, tagline, quick navigation links).

---

## 5. Component Patterns

- **Buttons:** Full pill (`border-radius: 999px`), `min-height: 44px`, weight `700`, `transform: scale(0.96)` active press.
  - Primary: `--accent` fill, `--card` text.
  - Ghost (light surface): transparent fill, `1.5px solid var(--awning)` border, `--awning` text.
  - Inverted (dark surface): `--paper` fill, `--house` text.
  - Ghost on Dark: transparent fill, `1.5px solid rgba(245, 241, 232, 0.55)`, `--paper` text.
  - Quiet: underline text link button for secondary actions.
- **Cards:** `--card` background, `1px solid var(--line)`, `border-radius: 16px`, whisper shadow `0 1px 2px rgba(31,25,20,.05), 0 8px 24px -12px rgba(31,25,20,.10)`. No cards nested inside cards with heavy borders.
- **Chips:** Full pill uppercase micro-labels (`0.72rem`, weight `700`, `0.05em` tracking). Mint for café category / verified; Gold-soft for XP / rank / rewards; Linen for neutral tags.
- **Focus rings:** Global `:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }`.
- **Motion:** Subtle rise (`translateY(8px) -> 0`, `380ms ease`) and stamp pop-in (`scale(1.3) -> 1`), fully disabled under `prefers-reduced-motion: reduce`.

---

## 5.5 Map & Geospatial Markers

- **Basemap:** MapLibre GL JS with CARTO Voyager (`basemaps.cartocdn.com/gl/voyager-gl-style/style.json`) primary warm cartography, falling back automatically once to OpenFreeMap Liberty (`tiles.openfreemap.org/styles/liberty`) — zero API keys required.
- **Pins:** Circular `36px` storefront pins in House Deep Green (`--house`) with crisp `--card` border and inline cup icon. Active/selected pin switches to Luminous Green (`--accent`) fill, ceremonial Gold Bright (`--gold-bright`) ring, `scale(1.16)`, and elevated `z-index`.
- **100m GPS Check-in Zone (café detail):** 48-point GeoJSON circle polygon centered on the café matching `GPS_CHECKIN_RADIUS_METERS` (`100 m`), rendered in translucent `--accent` fill (`rgba(0, 117, 74, 0.14)`) with dashed `#00754a` border.
- **User Location Dot:** Small pulsing dot in `--accent` with crisp white ring when user opts into `"Near me"`.
- **Floating Preview Card:** Crisp Warm Paper (`--card`) card anchored bottom-left inside `.map-frame`, displaying café name, category chip, address, optional distance badge, `"View café"` pill CTA, and dismiss control.
- **Map Controls:** Styled in `--card` surface with `--line` hairline borders instead of harsh default MapLibre shadows.

---

## 6. Anti-Patterns (Do Not Introduce)

- Cramped `680px` single-column desktop shells leaving empty gutters.
- Generic purple/blue SaaS gradients or glassmorphism overlays.
- Using gold outside XP, stamps, ranks, podium, or reward ceremony.
- Low-contrast gray text on dark green surfaces.
- Skipped heading levels (e.g., `<h2>` followed by `<strong>` card titles instead of `<h3>`).
- Exposing raw user emails anywhere in public UI (leaderboard, cafés, quests).
