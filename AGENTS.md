# QSARify project workflow

Read [QSARify-Handoff.md](QSARify-Handoff.md) before changing deployment or hosted application settings. It identifies the web and worker Spaces, live domains, Supabase, mounted model storage, and the local Hugging Face and Cloudflare skills.

For a code change intended to go live, work in this project, run the relevant local checks, and publish the changed deployable files to staging with `deploy/huggingface/release_space.py`. Test the affected behavior on staging, then promote the same files to production and check the two public hostnames. A request limited to inspection or local work ends at that scope.

Staging and production share the QSARify Supabase project and model bucket. Use synthetic fixtures for remote tests and clean them up. The web and model-worker Spaces are separate release targets. Review compatibility across them when changing shared model code.

Use the configured credentials and Space Secrets described in the handoff. Keep secret values out of source, commits, logs, and handoff files. Use the Cloudflare skill for DNS or Worker changes because the apex Worker also serves other sites.
