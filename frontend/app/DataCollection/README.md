# Running Data Collection locally

The Next.js results route forwards Flask’s B1-curated rows and original audit. For legacy raw results, it starts a Python process to curate the measurements. Set `QSARIFY_COLLECTION_PYTHON` in the shell that starts Next.js to the absolute executable path of the backend environment installed from `backend/requirements-lock.txt`. The lock specifies RDKit 2026.03.1. RDKit versions can give different curation counts for the same input.

From `frontend/` in PowerShell, run

```powershell
$env:QSARIFY_COLLECTION_PYTHON = (Resolve-Path ../backend/.venv/Scripts/python.exe).Path
& $env:QSARIFY_COLLECTION_PYTHON -c "from rdkit import rdBase; print(rdBase.rdkitVersion)"
pnpm dev
```

On Linux or macOS, use `export QSARIFY_COLLECTION_PYTHON="$(cd ../backend/.venv/bin && pwd)/python"` from `frontend/` before starting Next.js. When the variable is unset, the route uses `python` from the server's `PATH`.
