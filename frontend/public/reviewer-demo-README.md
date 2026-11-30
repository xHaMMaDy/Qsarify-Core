# Public reviewer demo

Route candidate: `/reviewer-demo.html`  
Status: local static fixture, not deployed.

The demo uses one HTML page, one CSS file, and one JavaScript file. The fixture values are embedded in the page content. The script only changes which static workflow panel is visible.

It makes no network/API requests, performs no authentication, and does not connect to Supabase, ChEMBL, PubMed, model storage, queues, or provider services. It has no upload form. Training, prediction, and deployment are represented as unavailable states.

All target names, source records, compound identifiers, and labels are fictional. No benchmark values or production records are included. The page is marked `noindex` so it can be shared by direct reviewer URL without becoming a search result.

The Next.js middleware bypasses Supabase session refresh for only the three static demo paths (`/reviewer-demo.html`, `/reviewer-demo.css`, and `/reviewer-demo.js`). The page can be served anonymously without mounting the application layout or making a database call.

To open locally, start the frontend using its normal development command and visit `http://127.0.0.1:5001/reviewer-demo.html`. Do not publish or share the public URL until the release license, redistribution scope, and reviewer URL are approved.
