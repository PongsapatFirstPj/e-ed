# Institutional Portal Refresh Implementation Plan

> **For agentic workers:** Implement this single CSS task in the current session. Keep the behavior and content contracts intact.

**Goal:** Give the e-ed learning portal a distinctly new, formal visual identity that stays clear on desktop and mobile.

**Architecture:** Add one isolated CSS theme block after the current refresh so removing that block restores the current look. Update only the stylesheet URL version in HTML so the browser fetches the new CSS; leave page markup, JavaScript, data, and API behavior unchanged.

**Tech Stack:** Existing HTML, CSS, vanilla JavaScript, and Express static page.

**Spec:** User-approved direction in this conversation: institutional portal; cool white/blue-grey surfaces, navy ink, restrained amber accent; full site reskin; visual changes only.

## Visual Direction

- **Colors:** Mist `#F2F5F7`, paper `#FFFFFF`, navy `#183247`, slate `#516675`, amber `#C77728`, and pale blue `#DCE7EE`.
- **Type:** One locally available Thai-capable sans stack (`Noto Sans Thai`, Segoe UI, Tahoma); use weight and size for hierarchy rather than decorative font imports.
- **Overview:** Left-aligned heading and account actions; term strip; three-column course shelf on wide screens, one course per row on phones.
- **Detail:** Back/control panel; course title; two progress measures; full-width lesson groups, with action buttons aligned under lesson names on phones.
- **Composition:** `[institution header] → [course title + account actions] → [term strip] → [course shelf]`; detail: `[back + settings] → [course title] → [progress] → [lesson groups]`.
- **Signature detail:** A navy course cover with a narrow amber rule; keep the remaining surfaces flat and restrained. Left-align Thai content and right-align progress values.
- **Distinctiveness check:** Avoid the existing teal theme, purple, playful clay shapes, generic warm cream, and decorative motion. Navy/amber echoes the practical learning context while staying formal.

## Global Constraints

- Modify only `public/style.css` and the stylesheet URL version in `public/index.html`.
- Preserve all existing interactions, labels, routes, states, and responsive content.
- Do not add dependencies or alter page markup, JavaScript, API, or data.
- Keep keyboard focus visible, motion restrained, and content usable at 375px.
- Make the new theme reversible by deleting its marked CSS block.

## Review Focus

- Long Thai course titles wrap without clipping on narrow screens.
- Course actions stay in the page flow and do not cover content.
- Loading, error, batch-running, and disabled states remain distinguishable.
- Inputs and buttons remain legible and reachable on the course detail view.
- Modals retain usable scrolling and visible focus.

### Task 1: Apply the new visual theme

**Files:**
- Modify: `public/style.css`
- Modify: `public/index.html` stylesheet URL version only

**Interfaces:**
- Consumes: Existing selectors and semantic states from `public/index.html` and `public/app.js`.
- Produces: One isolated CSS block applying the institutional theme to login, course overview, course detail, lesson rows, status banners, and modals.

- [ ] Add the new theme block with navy, cool neutral, and amber tokens; update layout, spacing, type hierarchy, and responsive rules for existing selectors only.
- [ ] Preview the overview and detail pages at mobile and desktop widths; adjust presentation-only issues.
- [ ] Run `git diff --check -- public/style.css public/index.html` and confirm no functional files changed in this task.

## Self-Review

- Coverage: login, course overview, course detail, lesson list, status feedback, and modal surfaces are in the stylesheet scope.
- Behavior: no selectors change visibility semantics, event targets, or markup order; only presentation properties change.
- Verification: manual responsive preview plus CSS diff hygiene; no behavior tests are added or run.
