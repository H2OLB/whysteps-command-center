# WhySteps Command Center (live)

The live version of the WhySteps Command Center, served free by GitHub Pages.

This repository holds **page code only**. It has no WhySteps data, no product code and no keys. When the page opens,
it asks for a repository-scoped fine-grained GitHub key (Contents read-only, Issues read and write for in-app replies), keeps it in that browser only, and reads the data from the private
repository (H2ONLB/whysteps, branch `cc-data`), checking for changes every minute.

Originally built from `internal/command-center/` in H2ONLB/whysteps by `tools/build_pages.py`. Do not edit here: change the
source there and rebuild. The Website button opens the private customer-website preview recorded in the data.

three.js (vendor/three) is open source under the MIT licence (vendor/three/r187/LICENSE).

The phone app uses a non-exportable AES-GCM key in IndexedDB for the repository token, snapshot and drafts. The same browser origin can use that key. Treat the whole hosting origin as trusted, keep other code off it and review all releases. Do not grant code or workflow write access. Disconnect clears local data. Revoke the token on GitHub to invalidate it elsewhere.

Optional repository reads for the controls panel are Pull requests, Actions, Deployments, Commit statuses and Environments. Comments use the reviewed Issues path. No merge, deployment, approval or workflow execution API is enabled.
