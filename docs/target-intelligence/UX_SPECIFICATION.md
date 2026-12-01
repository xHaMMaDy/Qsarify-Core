# UX Specification: Target Intelligence Assistant

## 1. Routes and entry points

- Primary route: `/TargetIntelligence`.
- Main-page floating CTA: `Target Intelligence — Try it now`.
- Data Collection entry: `Find a target with literature`.
- Dashboard entry: saved reports and recent research runs.
- Admin entry: Target Intelligence settings inside the existing admin settings surface.

## 2. Main page floating button

The floating button must:

- be visible without covering scientific controls or keyboard focus targets;
- include accessible text, not icon-only meaning;
- open the Target Intelligence page;
- show a sign-in prompt only when the administrator has selected authenticated-only mode;
- respect reduced-motion preferences;
- be dismissible for the current session without disabling the feature permanently.

## 3. Target Intelligence page

### Header

- Purpose statement: literature-guided target prioritisation and QSAR planning.
- Safety notice: research support only; not medical advice.
- Current access/quota status.

### Query composer

- Free-text question box.
- Optional structured fields: disease, phenotype, mechanism, species, target type.
- Source-policy controls with plain-language explanations.
- Upload/DOI/PMID/URL/pasted-text controls.
- Advanced ranking weight controls with reset-to-default action.

### Progress view

Show the current stage and completed stages:

1. Validating question and inputs
2. Retrieving literature
3. Normalizing targets
4. Joining ChEMBL and UniProt evidence
5. Calculating biological and QSAR scores
6. Preparing cited report

### Results

Each target card displays:

- Rank and target name.
- UniProt and ChEMBL identifiers.
- Biological Relevance, Evidence Quality, and QSAR Readiness.
- Composite ordering score and score version.
- Evidence-tier badges.
- Supporting and contradictory evidence counts.
- Missing-data explanations.
- QSAR label, including `Biologically relevant, QSAR-unready`.
- Actions: compare, inspect evidence, save, export, and use in Data Collection.

### Evidence drawer

- Source title, stable ID, DOI/PMID, year, source type, and link.
- Short bounded excerpt with polarity and context.
- Human/animal/cell/biochemical context.
- Clear distinction between extracted evidence and LLM-generated summary.

## 4. States

- Empty: example questions and source explanation.
- Clarification: ask only questions that materially change target ranking.
- Loading: progress stages and cancel action.
- Partial: show completed sources with warnings; never silently fill missing data.
- No evidence: explain that no defensible recommendation was found.
- Provider failure: show retry/fallback status without fabricating content.
- Quota exceeded: show reset timing and sign-in option.
- Saved: report ID, version, provenance, and export options.
- Deleted: confirm cascading deletion of user-owned derived data.

## 5. Accessibility and responsive behavior

- Keyboard-accessible composer, filters, cards, drawers, and modals.
- Semantic headings and live-region progress updates.
- Color is not the sole score/evidence indicator.
- Mobile layout stacks score panels and preserves citation access.
- Long evidence is collapsed by default but remains keyboard reachable.
