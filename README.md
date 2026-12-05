# Bridge dashboard

Open **Bridge Dashboard.html** in Chrome or Edge. Keep events.js, events-core.js, events.css and data/bridge-data.js alongside it in their current locations. No server or installation is needed.

Click **Search recent events**. On your first search, paste your xAI key and click **Search now**. Later searches reuse that key for this page session. Reloading or closing the page clears the key. Searches cover crashes, structural reports, storm warnings and earthquakes; maintenance is excluded. Search uses grok-4.3 with web search and incurs API charges.

Web searches run only when you click the search button. There are no recurring checks or automatic retries. Report data is cached in the browser without the key. Use **Export JSON** to download a report, or **Choose reports folder** to connect the reports folder for automatic per-bridge JSON saves and to load saved reports. Reconnect that folder each session.

The data bundle contains 200 real Massachusetts bridges and 4,814 annual historical records, derived from public NBI inventory/history CSVs. Inspection dates are from the 2025 inventory. The original CSV copies and build tools are omitted from this minimal dashboard folder.

Bridge scores and AI event scores are not an engineering safety assessment. Direct searches require xAI browser access and valid API credits. Live paid search requires your own key.
