# UI rules (checked in review and by automated tests)

Sources: [Anti AI slop ban list](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list.md),
[60 signs of AI slop in UI design](https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design),
[Vercel web interface guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/AGENTS.md),
WCAG 2.2 AA.

1. **Contrast:** body text 4.5:1, large text and UI components 3:1, focus indicators 3:1 — in dark mode too (no dim grey on charcoal).
2. **Focus:** every interactive element has a visible `:focus-visible` style; never remove an outline without a replacement. Tab through each screen without a mouse.
3. **Spacing:** one scale (4, 8, 12, 16, 24). Space around a group is larger than space inside it. No random margins.
4. **Colour means something:** orange accent = primary/active only. Green/red/amber only for status. No default indigo/violet/cyan palette, no decorative gradients, glow or glassmorphism.
5. **Surfaces:** dark neutral base (not pure black); elevation by small lightness steps.
6. **Icons:** one set (lucide). No emoji as icons. Icon-only buttons have an accessible name and a title.
7. **Density:** this is an IDE — dense, keyboard-first, no oversized cards or hero blocks, no identical card grids, no centred-everything layouts.
8. **Real states:** every view has empty, loading, error and disabled states with plain-language text. No lorem ipsum, no fake data.
9. **Targets:** at least 24px high for pointer targets; clickable things show a pointer cursor; disabled things do not.
10. **Copy:** specific verbs ("Start run", not "Submit"); errors say what failed and what to do.
11. **Motion:** short, purposeful, and off under `prefers-reduced-motion`.
12. **Verify:** Playwright flows plus an axe accessibility scan on each main screen; fix violations before reporting done.

## Checked contrast (oklch tokens in styles.css)

Text: foreground 14.7:1, muted 7.3:1, primary-on-dark 6.4:1, destructive 4.8:1. Focus ring 6.4:1. Control borders (`--input`) 3.4:1 per WCAG 1.4.11; decorative panel borders (`--border`) are intentionally subtle because the content, not the line, identifies the region.

## Sources re-checked (2026-12-27)

- WCAG 2.2: target size 24x24 (2.5.8), focus visibility (2.4.11), 3:1 for UI components — https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ and https://webaim.org/standards/wcag/wcag22
- AI-slop tells (indigo/purple gradients, glassmorphism, emoji icons, default Inter, cards around everything, three-equal-cards layouts) — https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design and https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list.md

Astro uses the system font stack, one orange accent on neutral greys, lucide icons, and no gradients or blur of its own. The only gradients are in the React Bits components you supplied (ThoughtLine shimmer, BranchedMenu line, PromptBar).
