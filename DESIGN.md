---
name: RATO NEON
colors:
  surface: '#131313'
  surface-dim: '#131313'
  surface-bright: '#393939'
  surface-container-lowest: '#0e0e0e'
  surface-container-low: '#1b1b1b'
  surface-container: '#1f1f1f'
  surface-container-high: '#2a2a2a'
  surface-container-highest: '#353535'
  on-surface: '#e2e2e2'
  on-surface-variant: '#d4c0d7'
  inverse-surface: '#e2e2e2'
  inverse-on-surface: '#303030'
  outline: '#9d8ba0'
  outline-variant: '#504254'
  surface-tint: '#ebb2ff'
  primary: '#ebb2ff'
  on-primary: '#520072'
  primary-container: '#bc13fe'
  on-primary-container: '#ffffff'
  inverse-primary: '#9800d0'
  secondary: '#ffffff'
  on-secondary: '#003737'
  secondary-container: '#00fbfb'
  on-secondary-container: '#007070'
  tertiary: '#ffabf3'
  on-tertiary: '#5b005b'
  tertiary-container: '#d200d2'
  on-tertiary-container: '#100010'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#f8d8ff'
  primary-fixed-dim: '#ebb2ff'
  on-primary-fixed: '#320047'
  on-primary-fixed-variant: '#74009f'
  secondary-fixed: '#00fbfb'
  secondary-fixed-dim: '#00dddd'
  on-secondary-fixed: '#002020'
  on-secondary-fixed-variant: '#004f4f'
  tertiary-fixed: '#ffd7f5'
  tertiary-fixed-dim: '#ffabf3'
  on-tertiary-fixed: '#380038'
  on-tertiary-fixed-variant: '#810081'
  background: '#131313'
  on-background: '#e2e2e2'
  surface-variant: '#353535'
typography:
  display-lg:
    fontFamily: JetBrains Mono
    fontSize: 48px
    fontWeight: '800'
    lineHeight: '1.1'
    letterSpacing: -0.05em
  display-mobile:
    fontFamily: JetBrains Mono
    fontSize: 32px
    fontWeight: '800'
    lineHeight: '1.1'
  headline-lg:
    fontFamily: JetBrains Mono
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
  headline-md:
    fontFamily: JetBrains Mono
    fontSize: 24px
    fontWeight: '700'
    lineHeight: '1.2'
  body-lg:
    fontFamily: Space Mono
    fontSize: 18px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Space Mono
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  label-caps:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1'
    letterSpacing: 0.1em
  code-inline:
    fontFamily: Space Mono
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.4'
spacing:
  unit: 4px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 40px
  container-max: 1280px
---

# RATO NEON Design System

## Agent Summary

RATO NEON is a retro arcade terminal design system for a Discord music bot dashboard.

The interface should feel like a music control panel running inside a late 80s or early 90s arcade cabinet: dark, neon, sharp, technical, noisy, playful, and music-driven.

The design must combine:

- **80s/90s arcade cabinet UI**
- **synthwave neon atmosphere**
- **old terminal typography and command-line behavior**
- **CRT scanlines, glow, glitch, and digital noise**
- **music player / queue / equalizer energy**

The product must not look like a generic SaaS dashboard. It should look like a playable machine interface.

Design North Star:

> A retro-futuristic arcade terminal used to control a Discord music bot.

---

## Brand & Style

This design system is built on a high-energy retro arcade narrative: a blend of 80s and 90s synthwave nostalgia, CRT terminal interfaces, neon-lit arcade cabinets, and futuristic cyberpunk grit.

The original style direction is rooted in a **Hacker Underground** mood, but the main visual identity should be more specific:

> **Arcade cabinet + synthwave dashboard + old terminal interface.**

The visual direction is heavily influenced by **Retro-Futurism**, **Terminal Interfaces**, **Arcade Hardware**, and **CRT Displays**. It utilizes high-contrast chromatic vibration, intentional digital artifacts, neon bloom, scanlines, rigid grids, sharp panels, and command-line visual language.

The personality is unapologetically bold, fast, technical, and slightly rebellious. It should evoke the feeling of a high-stakes arcade game, a forbidden mainframe terminal, and a neon music console running after midnight.

### Emotional Keywords

Use these words to guide design decisions:

- arcade
- terminal
- neon
- synthwave
- CRT
- sharp
- electric
- nocturnal
- glitchy
- technical
- music-driven
- playful
- underground
- fast
- loud

### Visual References to Evoke

Do not copy a specific existing interface. Instead, evoke the feeling of:

- arcade cabinet menus
- old DOS/terminal screens
- CRT monitor glow
- synthwave night-drive visuals
- neon signage
- rhythm/music game interfaces
- hacker dashboards
- 90s game UI panels
- pixel-grid layouts
- equalizer displays

---

## Core Visual Direction

The UI should feel like an arcade machine that happens to control a Discord music bot.

Every screen should have a sense of machinery, audio control, and neon feedback. Panels should feel like modules. Buttons should feel pressable. Active states should feel lit. The music player should feel like the core engine of the interface.

### The Interface Should Feel Like

- a playable arcade machine menu
- a music control terminal
- a CRT dashboard
- a neon command center
- a digital jukebox from an alternate 1992

### The Interface Should Not Feel Like

- a clean SaaS analytics dashboard
- a rounded corporate admin panel
- a pastel startup product
- a generic cyberpunk template
- a minimal Apple-like interface
- a soft glassmorphism dashboard

---

## Colors

The palette is rooted in a **Deep Black** abyss to allow neon hues to achieve maximum optical vibration. **Neon Purple** serves as the primary energy source, supported by **Electric Magenta** and **Neon Cyan** for accenting, hierarchy, interaction, and system feedback.

The colors should behave like light emitted from a dark arcade screen, not like flat decorative fills.

### Application Guidelines

- **Neon Bloom:** Use primary and secondary colors for borders, active states, glowing text, music controls, selected navigation, and interactive feedback.
- **Terminal Neutral:** Off-white and light lilac are reserved for readable text, dense data, metadata, queue items, and command-line content.
- **Semantic States:** Use neon variations of green, amber, and red for system states. These should be paired with a subtle outer glow of the same hue.
- **Dark First:** Most surfaces should remain black or near-black. Neon should create hierarchy and energy, not overwhelm the layout.
- **Cyan as System Signal:** Use cyan for command prompts, technical values, secondary actions, connection states, and active outlines.
- **Magenta as Energy:** Use magenta/purple for brand moments, primary actions, music activity, and selected states.

### Color Behavior Rules

Do:

- Use neon as emitted light.
- Use dark backgrounds as the default canvas.
- Use glow to show activity, focus, playback, or system state.
- Use high contrast for text and controls.
- Keep large panels mostly dark.

Do not:

- Fill large areas with flat neon colors.
- Use pastel gradients.
- Make every element glow at the same intensity.
- Use white backgrounds.
- Use colors that feel natural, muted, earthy, or corporate.

---

## Typography

The system uses monospaced typefaces exclusively to reinforce the terminal and machine-interface aesthetic.

The original token structure uses **JetBrains Mono** for display/headline text and **Space Mono** for body/code text. Keep this structure as the default technical baseline, but visually push the type toward an older terminal feeling through font choice, uppercase labels, letter spacing, command prefixes, and CRT effects.

### Font Direction

Recommended font hierarchy:

- **Display / Hero / Logo-like Text:** Prefer a retro terminal or pixel-terminal style, similar to `VT323`, `Share Tech Mono`, `Perfect DOS VGA`, `IBM VGA`, or another old CRT/DOS-inspired monospace.
- **Headings / Navigation / Labels:** Use `JetBrains Mono` or another sharp technical monospace.
- **Body / Descriptions / Dense UI Text:** Use `Space Mono`, `IBM Plex Mono`, or another readable monospace.
- **Code / Inline System Text:** Use `Space Mono`, `IBM Plex Mono`, or a compact terminal-style monospace.

If using web-safe or Google Fonts, recommended stacks:

```css
--font-display: 'VT323', 'Share Tech Mono', 'JetBrains Mono', monospace;
--font-heading: 'JetBrains Mono', 'Share Tech Mono', monospace;
--font-body: 'Space Mono', 'IBM Plex Mono', monospace;
--font-code: 'Space Mono', 'IBM Plex Mono', monospace;
```

### Styling Rules

- **Glow Effect:** Headlines such as `display-lg` and `headline-lg` should use subtle `text-shadow` in magenta or cyan to simulate CRT bleeding.
- **Terminal Syntax:** Use color-coding within UI text. Example: magenta for keywords, cyan for values, off-white for descriptions.
- **Glitch Headers:** For top-level page titles, apply a periodic glitch animation that slightly shifts the X-axis and alters the color channel for a fraction of a second.
- **Uppercase Labels:** Navigation, status labels, buttons, tags, and system labels should generally be uppercase.
- **Terminal Prefixes:** Inputs, commands, and technical sections may use prefixes such as `>`, `$`, `//`, `#`, or `::`.
- **Bracketed Labels:** Status and tags should often appear as `[ ONLINE ]`, `[ PLAYING ]`, `[ SYNCED ]`, `[ QUEUE ]`, `[ ERROR ]`.
- **Blinking Cursor:** Active command-line inputs should use a block cursor or underscore cursor.

### Typography Should Avoid

- rounded sans-serif fonts
- serif fonts
- playful handwritten fonts
- soft corporate UI fonts
- overly clean modern typography without terminal character

---

## Layout & Spacing

The layout follows a rigid **12-column fixed grid** that evokes the precision of a digital motherboard, arcade screen alignment, and terminal grid systems. Spacing is derived from a 4px base unit, ensuring all elements align to a technical pixel grid.

- **Desktop:** 12 columns with 24px gutters. Content is centered with wide 40px safe margins.
- **Mobile:** 4 columns with 16px gutters and margins.
- **HUD Overlays:** Use safe zones in the corners of the screen for persistent status indicators, such as system time, connection status, active server, currently playing track, or rat mascot.

### Layout Personality

Layouts should feel like machine panels rather than floating cards.

Use:

- hard panel divisions
- terminal rows
- fixed side navigation
- dashboard modules
- title bars
- corner brackets
- dense but readable information blocks
- player-first hierarchy

Avoid:

- excessive empty whitespace
- soft floating cards
- rounded dashboard cards
- generic two-column SaaS layouts without arcade details

---

## Elevation & Depth

Depth in this system is not created by traditional shadows. It is created by **light emission, layering, borders, overlays, and CRT texture**.

- **Level 0 — Base:** Solid black or near-black with a subtle scanline overlay.
- **Level 1 — Panels:** Dark surface with a 1px solid neon purple border.
- **Level 2 — Active / Floating:** Dark surface with a 1px cyan border and a 5px-10px neon bloom.
- **Level 3 — Critical / Playing / Focused:** Stronger glow, animated pulse, or equalizer-like detail.
- **Texture:** Apply global digital noise at low opacity, around 3%, to prevent black surfaces from looking flat.

### Recommended CSS Effects

```css
.crt-surface {
  background:
    linear-gradient(rgba(255,255,255,0.03) 50%, rgba(0,0,0,0.03) 50%),
    #131313;
  background-size: 100% 4px;
}

.neon-purple-border {
  border: 1px solid #bc13fe;
  box-shadow: 0 0 8px rgba(188, 19, 254, 0.55);
}

.neon-cyan-active {
  border: 1px solid #00fbfb;
  box-shadow: 0 0 10px rgba(0, 251, 251, 0.6);
}

.terminal-glow-text {
  text-shadow:
    0 0 4px rgba(235, 178, 255, 0.7),
    0 0 10px rgba(188, 19, 254, 0.45);
}
```

---

## Shapes

The shape language is strictly **Sharp**. Rounded corners are avoided to maintain the aggressive, structural feel of 80s hardware, arcade cabinets, terminal windows, and technical dashboards.

- **Default Radius:** `0px`
- **Exceptions:** Very small bevels or 45-degree cuts may be used on buttons or panel corners to mimic industrial arcade hardware.
- **Borders:** All container borders should be 1px or 2px wide.
- **Bracket Styling:** HUD elements can use corner brackets, with only selected corner segments visible.

### Shape Rules

Do:

- use rectangles
- use square corners
- use bevel cuts sparingly
- use thick button borders
- use technical dividers
- use bracketed panel corners

Do not:

- use pill buttons by default
- use soft rounded cards
- use large border radii
- use organic blobs
- use glassy rounded modals

---

## Components

### Buttons

Buttons should feel like arcade controls.

- **Style:** Rectangular, sharp corners, 2px solid neon purple border.
- **Default:** Dark background, neon border, uppercase monospace label.
- **Hover:** Background fills with neon purple, text switches to black, and a heavy cyan outer glow activates.
- **Active / Pressed:** Apply a `translateY(2px)` press-down effect to mimic the physical click of an arcade button.
- **Icon Usage:** Use simple geometric or playback symbols such as `▶`, `▣`, `⏸`, `⏭`, `⏮`, `⏹`.
- **Primary Action:** Should feel lit, like an arcade start button.

Example button labels:

- `[ PLAY ]`
- `[ PAUSE ]`
- `[ SKIP TRACK ]`
- `[ CONNECT BOT ]`
- `[ SAVE QUEUE ]`
- `[ SYNC SERVER ]`

### Inputs — Command Line Style

Inputs should feel like terminal commands.

- **Style:** Minimal line-based input or dark bordered command box.
- **Cursor:** A flashing block cursor or underscore cursor appears at the end of the active string.
- **Prefix:** Always include a `>` or `$` prompt prefix in neon cyan.
- **Focus:** Cyan outline or glow.
- **Placeholder:** Should sound like a command or query.

Example placeholders:

- `> paste YouTube link...`
- `$ search track...`
- `> type playlist name...`
- `$ command queue.add`

### Cards & Panels

Cards should feel like machine modules or CRT windows.

- **Visuals:** Use scanline backgrounds or subtle digital noise.
- **Header:** Cards should have a title bar in a contrasting neon color or bordered terminal style.
- **Panel Titles:** Use uppercase labels and bracket notation.
- **Borders:** Use purple for idle panels and cyan for active/focused panels.
- **Empty States:** Can include the rat mascot as a glitch frame, ASCII-like graphic, or terminal message.

Example card titles:

- `[ NOW PLAYING ]`
- `[ QUEUE BUFFER ]`
- `[ RECENT TRACKS ]`
- `[ SERVER STATUS ]`
- `[ AUDIO CHANNEL ]`

### Data Visualization

Data visualizations should look like arcade HUD elements, not corporate charts.

- **Style:** Use simple pixel-art styled charts or line graphs.
- **Animation:** Use neon pulse animations for live data.
- **Grid:** Use visible grid lines with low opacity.
- **Labels:** Use terminal-style labels and bracketed values.
- **Music Context:** Prefer equalizer bars, waveform-like dividers, queue progress, playback duration, and activity meters.

### Chips / Tags

- **Style:** High-contrast magenta or cyan text on transparent background.
- **Format:** Use brackets: `[ TAG_NAME ]`.
- **Shape:** Sharp rectangle or text-only bracket tag.
- **Use Cases:** Genre, playlist type, bot status, server status, permission level.

Examples:

- `[ LOFI ]`
- `[ SYNTHWAVE ]`
- `[ ADMIN ]`
- `[ ONLINE ]`
- `[ PLAYING ]`
- `[ VOICE_CONNECTED ]`

---

## Music Bot Dashboard Patterns

Because this product controls a Discord music bot, the music experience should be visually central.

### Main Player

The player should be the hero component of the dashboard.

It should include:

- track title as the main visual display
- artist/source metadata
- current server/channel
- playback progress
- arcade-style playback controls
- equalizer or pulse animation
- status label such as `[ PLAYING ]`, `[ PAUSED ]`, `[ BUFFERING ]`

The player should feel like an arcade audio console, not a standard web audio component.

### Queue

The queue should look like a terminal list or system buffer.

Use:

- numbered rows
- monospace metadata
- compact spacing
- active row glow
- command-like actions
- technical labels such as `QUEUE_ID`, `DURATION`, `SOURCE`, `REQUESTED_BY`

Example row style:

```txt
> 01  [PLAYING]  HOME - Resonance        03:32  requested_by:gdsantana
  02  [NEXT]     Kavinsky - Nightcall     04:17  requested_by:user42
  03  [BUFFER]   Perturbator - Future     05:02  requested_by:rato
```

### Navigation

Navigation should feel like a machine menu.

Use:

- vertical left-side menu
- active neon border or glow
- uppercase monospace labels
- compact icons
- system-style labels

Example navigation items:

- `[ DASHBOARD ]`
- `[ PLAYER ]`
- `[ QUEUE ]`
- `[ PLAYLISTS ]`
- `[ SERVERS ]`
- `[ SETTINGS ]`
- `[ SYSTEM ]`

### Login Screen

The login screen should feel like accessing an arcade terminal through Discord OAuth.

Recommended copy:

- `> AUTH REQUIRED`
- `[ DISCORD OAUTH ]`
- `CONNECT TO CONTROL PANEL`
- `SYSTEM WAITING FOR USER TOKEN`

The Discord login button should still be recognizable and accessible, but visually adapted to the neon arcade terminal system.

### Landing Page

The landing page should introduce the bot as a retro music machine.

Suggested sections:

- hero with neon title and terminal-style subtitle
- bot status/module preview
- feature cards styled as arcade modules
- music queue/player preview
- Discord OAuth call to action
- rat mascot glitch or corner HUD detail

---

## Motion Rules

Motion should imitate old screens, arcade machines, and active music playback.

Use:

- quick button press movement
- subtle neon pulse
- occasional glitch on hero headings
- equalizer animation for playback
- very subtle scanline movement
- quick flicker on active terminal states
- progress bars that feel like loading cartridges or audio buffers

Avoid:

- excessive animation
- smooth luxury product transitions
- bouncy mobile-app motion
- decorative flicker on long text
- constant glitching that reduces readability

### Motion Intensity Scale

- **Low:** default screen texture, scanlines, faint glow.
- **Medium:** hover states, focused inputs, active navigation.
- **High:** current playback, primary CTA, alerts, hero title.

Only one or two areas should use high-intensity animation at the same time.

---

## Accessibility & Usability

The aesthetic must remain readable and usable.

- Maintain high contrast between text and background.
- Do not place long text over strong scanlines or glow.
- Keep glitch effects brief and decorative.
- Avoid using color alone to communicate critical state.
- Provide clear focus styles for keyboard navigation.
- Use readable font sizes for dense queue and dashboard data.
- Do not animate essential text continuously.

The interface should feel intense, but never chaotic.

---

## Copywriting Style

The UI copy should sound like a machine terminal, arcade system, or audio console.

### Voice

- short
- technical
- playful
- direct
- system-like
- energetic

### Preferred Patterns

Use:

- `[ STATUS ]`
- `> command text`
- `SYSTEM ONLINE`
- `QUEUE SYNCED`
- `AUDIO LINK ESTABLISHED`
- `BOT CONNECTED`
- `INSERT TRACK`
- `PRESS PLAY`

Avoid:

- corporate SaaS phrases
- overly friendly onboarding copy
- long marketing paragraphs inside the app UI
- generic labels like `Overview`, unless visually transformed into `[ OVERVIEW ]`

---

## Do / Don’t for Agents

### Do

- Make screens look like a retro arcade terminal.
- Keep the music bot/player as the center of the experience.
- Use dark surfaces with neon light accents.
- Use monospaced typography everywhere.
- Use old terminal-inspired display fonts when possible.
- Use sharp borders, brackets, scanlines, and HUD details.
- Make active states glow.
- Use labels like `[ ONLINE ]`, `[ SYNCED ]`, `[ NOW PLAYING ]`.
- Treat neon colors as emitted light.
- Use music-related visual patterns such as equalizers, waveforms, progress bars, and queues.

### Don’t

- Do not create a generic SaaS dashboard.
- Do not use rounded modern cards.
- Do not use soft pastel colors.
- Do not use clean corporate typography.
- Do not overuse gradients.
- Do not make every element glow at the same intensity.
- Do not sacrifice readability for glitch effects.
- Do not make it look like generic cyberpunk.
- Do not ignore the arcade cabinet and terminal references.
- Do not use glassmorphism as the main visual language.

---

## Agent Implementation Guidance

When creating new UI screens, always ask:

1. Does this look like a retro arcade terminal?
2. Does the music bot feel like the center of the experience?
3. Are the neon colors used as emitted light rather than flat decoration?
4. Is the typography monospaced and terminal-like?
5. Are panels sharp, technical, and HUD-like?
6. Would this still be readable on a dark CRT screen?
7. Does it avoid looking like a generic SaaS dashboard?
8. Are interactive states obvious and arcade-like?
9. Is the UI playful enough without becoming messy?
10. Does the screen feel like it belongs to RATO NEON?

If the answer to any of these is no, adjust the design toward arcade hardware, CRT terminals, synthwave lighting, and music-player energy.

---

## Example Component Style Snippets

### Arcade Button

```css
.arcade-button {
  font-family: var(--font-heading);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  border: 2px solid #bc13fe;
  background: #131313;
  color: #e2e2e2;
  box-shadow: 0 0 8px rgba(188, 19, 254, 0.45);
  border-radius: 0;
}

.arcade-button:hover {
  background: #bc13fe;
  color: #100010;
  box-shadow:
    0 0 10px rgba(188, 19, 254, 0.8),
    0 0 18px rgba(0, 251, 251, 0.45);
}

.arcade-button:active {
  transform: translateY(2px);
}
```

### Terminal Input

```css
.terminal-input {
  font-family: var(--font-code);
  border: 1px solid #00fbfb;
  background: #0e0e0e;
  color: #e2e2e2;
  border-radius: 0;
  box-shadow: 0 0 8px rgba(0, 251, 251, 0.35);
}

.terminal-input:focus {
  outline: none;
  box-shadow:
    0 0 0 1px #00fbfb,
    0 0 12px rgba(0, 251, 251, 0.65);
}
```

### CRT Panel

```css
.crt-panel {
  position: relative;
  border: 1px solid #504254;
  background:
    linear-gradient(rgba(255,255,255,0.025) 50%, rgba(0,0,0,0.035) 50%),
    #1b1b1b;
  background-size: 100% 4px;
  border-radius: 0;
}

.crt-panel[data-active='true'] {
  border-color: #00fbfb;
  box-shadow: 0 0 12px rgba(0, 251, 251, 0.55);
}
```

---

## Final Design Principle

RATO NEON should look and feel like a neon arcade terminal that controls music.

When in doubt, choose:

- arcade over corporate
- terminal over generic dashboard
- neon light over flat color
- sharp panels over rounded cards
- music energy over static admin UI
- CRT texture over clean minimalism
- playful machine language over plain SaaS copy
