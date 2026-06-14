---
name: Dungeon Bard Narrative
colors:
  surface: '#131316'
  surface-dim: '#131316'
  surface-bright: '#39393c'
  surface-container-lowest: '#0e0e11'
  surface-container-low: '#1b1b1e'
  surface-container: '#1f1f22'
  surface-container-high: '#2a2a2d'
  surface-container-highest: '#353438'
  on-surface: '#e4e1e6'
  on-surface-variant: '#d8bfd4'
  inverse-surface: '#e4e1e6'
  inverse-on-surface: '#303033'
  outline: '#a08a9d'
  outline-variant: '#534152'
  surface-tint: '#ffa9fe'
  primary: '#ffa9fe'
  on-primary: '#590061'
  primary-container: '#f046ff'
  on-primary-container: '#55005d'
  inverse-primary: '#a500b4'
  secondary: '#d2bbff'
  on-secondary: '#3e008e'
  secondary-container: '#7106f3'
  on-secondary-container: '#dbc8ff'
  tertiary: '#d6bcf4'
  on-tertiary: '#3b2754'
  tertiary-container: '#a38bc0'
  on-tertiary-container: '#382451'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#ffd6fa'
  primary-fixed-dim: '#ffa9fe'
  on-primary-fixed: '#36003c'
  on-primary-fixed-variant: '#7e0089'
  secondary-fixed: '#eaddff'
  secondary-fixed-dim: '#d2bbff'
  on-secondary-fixed: '#25005a'
  on-secondary-fixed-variant: '#5a00c6'
  tertiary-fixed: '#eedbff'
  tertiary-fixed-dim: '#d6bcf4'
  on-tertiary-fixed: '#25113e'
  on-tertiary-fixed-variant: '#523d6c'
  background: '#131316'
  on-background: '#e4e1e6'
  surface-variant: '#353438'
typography:
  display-lg:
    fontFamily: Epilogue
    fontSize: 48px
    fontWeight: '800'
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Epilogue
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
  headline-lg-mobile:
    fontFamily: Epilogue
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
  headline-md:
    fontFamily: Epilogue
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  body-lg:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 40px
  container-max: 1440px
---

## Brand & Style

This design system establishes a high-fidelity bridge between modern Discord utility and the immersive, gritty atmosphere of a tabletop RPG session. The brand personality is **mischievous yet indispensable**, mirroring the frantic energy of an urban rat combined with the authoritative role of a Dungeon Master.

The aesthetic follows a **Neo-Fantasy** direction:
- **Immersive Dark Theme:** A deep, obsidian-based UI that mimics a matte-finish DM screen.
- **Vibrant Accents:** The mascot’s electric magenta serves as the "magical pulse" of the interface, highlighting interactive elements and critical feedback.
- **Tactile Materiality:** Subtle stone-grain textures and parchment overlays provide a physical sense of depth, ensuring the dashboard feels like a legendary artifact rather than a sterile SaaS tool.
- **Modern Cleanliness:** Despite the fantasy motifs, the layout remains strictly functional, utilizing high-contrast typography and efficient spacing to help GMs manage music mid-combat without friction.

## Colors

The palette is anchored in the neon intensity of the mascot, balanced against the crushing shadows of a dungeon.

- **Primary (Rat Pulse):** `#F046FF` — Used for primary actions, active states, and critical branding. It is high-energy and slightly chaotic.
- **Secondary (Arcane Shadow):** `#7D28FF` — A deep purple derived from the mascot's darker linework, used for hover states and secondary highlights.
- **Tertiary (Dungeon Depth):** `#2E1A47` — A tinted dark plum used for card headers and subtle depth layers.
- **Neutral (The Void):** `#0F0F12` — A rich, near-black surface color that ensures the magenta pops with maximum vibrance.
- **Functional Accents:** Success states use a sharp emerald, while warnings utilize an ember-like orange to stay within the "torchlight" fantasy theme.

## Typography

The typography strategy balances "The Legend" with "The Logic."

- **Headlines (Epilogue):** Chosen for its heavy weight and contemporary geometric structure. It feels bold and adventurous, like a chapter title in a rulebook, but remains clean enough for a web dashboard.
- **Body (Geist):** A technical, highly legible sans-serif that ensures item descriptions, track names, and settings are readable during high-intensity gaming moments.
- **Data & Labels (JetBrains Mono):** Monospaced fonts are used for technical details (timestamps, dice roll results, bot commands) to reinforce the "digital toolset" nature of the bot.

## Layout & Spacing

This design system uses a **Fluid-Fixed Hybrid** grid. The dashboard sidebar is fixed at 280px to provide constant access to the playlist and party controls, while the main content area utilizes a 12-column fluid grid.

- **Rhythm:** An 8px base unit ensures mathematical harmony, but 4px increments are permitted for tight UI components like music player controls.
- **Safe Zones:** Content is heavily padded within cards (24px default) to give the "parchment" and "stone" containers breathing room.
- **Breakpoints:**
  - **Mobile (<768px):** Single column, bottom-anchored music player, "hamburger" menu for RPG tools.
  - **Tablet (768px - 1024px):** 2-column layout (Sidebar + Content).
  - **Desktop (>1024px):** Full 12-column layout with expansive gutters to maintain the "premium artifact" feel.

## Elevation & Depth

Hierarchy is established through **Tonal Layering** and **Magenta Backglows** rather than traditional drop shadows.

- **Base Layer:** The "Deep Void" (`#0F0F12`) represents the background world.
- **Container Layer:** Cards use a "Obsidian Slab" style—darker than the background with a 1px stroke of `#ffffff10` to define edges.
- **Active Elevation:** When an element (like a playing song) is active, it gains a "Primary Pulse"—a subtle, diffused magenta outer glow (`0px 0px 20px #F046FF30`).
- **Texture Overlays:** A subtle 5% opacity noise or "stone grain" is applied to the container layer to break the digital flatness and provide a tactile, medieval feel.

## Shapes

The shape language is **"Rounded-Chiseled."** While the base roundedness is set to Level 2 (0.5rem), this is a deliberate choice to soften the "harshness" of the dark theme while still feeling structural and sturdy.

- **Standard Elements:** 8px (0.5rem) for buttons, inputs, and small modules.
- **Hero Containers:** 16px (1rem) for main dashboard cards to emphasize their importance.
- **Interactive Icons:** Circular containers (pill-shaped) are reserved for music playback controls (Play/Pause/Skip) to distinguish them from RPG utility buttons.

## Components

- **Buttons:** Primary buttons are solid Magenta with white or black text. Secondary buttons use a "Ghost" style with a Magenta border and an inner subtle glow on hover.
- **RPG Chips:** Small status indicators (e.g., "Combat Music," "Atmospheric," "Boss Fight") use the JetBrains Mono font with a background tint that matches the category.
- **The "DM Screen" Card:** A specialized container with a vertical "stone" border on the left side, used for the most critical active track information.
- **Input Fields:** Darker than the container background, using the Magenta pulse for the focus state border. Labels are always in monospaced caps for a "terminal" feel.
- **Icons:** A custom set blending SVG music notes with medieval weaponry. For example, a "Stop" button that looks like a shield, or a "Volume" slider capped with a sword hilt.
- **D20 Progress Bar:** The music progress bar features a small D20 icon as the "scrubber" handle, which glows intensely when dragged.