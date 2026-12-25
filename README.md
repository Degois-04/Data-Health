# Data Health

Clean, calm, approval-first spreadsheet checker, cleaner, analyser, Excel Toolkit curriculum, chart-focused dashboard, and executive exporter.

## Features
- **Design System**: Emerald green + ocean blue accent palette across Light, Dark, and System modes (zero theme flash on load), Montserrat typography, interactive Before/After hero slider, subtle cursor spotlight, and responsive layout across 360px to 1440px.
- **6-Step Workflow**: Upload → Check → Clean → Analyse → Dashboard → Export.
  - **Clean**: Approval-only cleaning fixes, manual cell editing, undo/redo, reset to original, and saved recipes.
  - **Analyse**: Summary statistics, group-by, monthly growth, Pearson correlation, safe calculated column builder, Goal Seek, scenarios, interactive **8-item Quality Checklist**, and the complete **12-module Excel Toolkit curriculum** (what it does, when to use it, where to find it, supported versions, and one exercise per tool).
  - **Dashboard**: Clean visual canvas showing only the auto-generated charts tailored to your dataset and their titles.
  - **Export**: Clean 4-sheet Excel workbook (`Original Data`, `Clean Data`, `Calculations` with live Excel formulas, and `Dashboard` with auto-generated graphs embedded) and an executive PDF report featuring data-backed statements, tailored advice, a prioritized 30/60/90-day company improvement plan, and Quality Checklist status.
- **Customer Support & Live Speech Translation**: Accessible Customer Support icon in the header and floating bottom-right button (with FAQ, email copy, validated question form, and optional real-time speech-to-speech translation over `/api/live-translate`).
- **Auth, Plans & Compliance**: Google Sign-In & email signup (Firebase Auth), RBAC, Free/Starter/Medium/Master plans with idempotent preview billing and one-click downgrade, legal policies, cookie banner, age consent check, and data deletion request tracking.

## Local Development
```bash
npm install
npm run dev
```
The server starts on `http://localhost:3000`.

## Tests & Type Checking
```bash
npx --yes tsx --test src/utils/dataEngine.test.ts
npm run lint
npm run build
```
