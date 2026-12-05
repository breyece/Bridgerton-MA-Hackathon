# Ashfield presentation

Open presentation/index.html in the extracted folder. All 5,311 public 2025 Massachusetts inventory records are searchable. Choose **Three documented cases** for the compact Ashfield walkthrough. Each of those three cases has a verified source passage. Open **Show on report** to see it highlighted, then **Full page** for context. Original PDFs and all core assets are included. Search and filter the inventory, select a bridge, and open its source page. The default is A-13-020.

Select Dispatcher, verify the passage with a rationale, then select Program manager to approve follow-up. Select Engineer to record a review. Decisions and role changes in this local exercise do not issue agency orders or establish that maintenance occurred. Open Decision history to see the record.

Flood history & forecast shows a Franklin County NOAA event and an archived NWS grid forecast. County association does not establish flooding at the bridge. The forecast measures precipitation probability. No bridge-level flood probability has been calculated.

The condition explorer and optional recent-event search use bridge_prediction_analytics at d918041. Live search is optional and requires a separately supplied xAI credential and network access. No key ships in this package. Keep all files together. The core walkthrough requires no server, API call or installation.

Source records: the 2025 FHWA inventory and linked historical inventory from the Grokathon data pack, public Ashfield inspections from maurice-prototype at 1c30809, NOAA Storm Events record 1344115, and the NWS forecasts archived on bryce-prototype at f7d6f6b. Each weather section shows the observation or forecast date.


## Live USGS exposure in the main dashboard

Run `python flood_server.py` from presentation/ (Python 3.10+, standard library only), or double-click **presentation/Start Dashboard.cmd**. Open [the main dashboard](http://127.0.0.1:8770/index.html?bridge=A130200FMMUNNBI), select a bridge, then click **Load / refresh USGS data** in the selected bridge panel. No API key or recurring requests. The main index.html still works offline for inventory and inspection reports; the USGS panel explains how to start the backend for live data.

`GET /api/bridges/{id}/risk` returns score (or null), status, fetched and observation timestamps, approximate gauge match and distance, latest discharge/water level, recent series, historical baseline, factors and source URLs. USGS responses are cached in memory for at most five minutes. Gauge measurements always retain their original USGS timestamps. Unknown bridge IDs return 404; missing gauges/history yield null scores with explanations; upstream failures never generate substitute readings.

Coordinates come from the public 2025 Massachusetts NBI file, items 16/17, converted from degrees/minutes/hundredths of seconds. The additional coordinate bundle has 5,310 unique IDs; the duplicated ID is explicitly ambiguous and not scored. Only inventory descriptions indicating a river/stream/water crossing are scored. Nearest reporting USGS stream gauge within 25 km is selected by straight-line distance; observations must be no more than 24 hours old. This **does not verify the same river, basin or upstream/downstream connectivity**. Water level is relative to the gauge datum, not depth at the bridge.

Score v1: compare the latest discharge (or gauge height if discharge is absent) against the prior five years of daily means, all seasons, requiring 365 distinct observations. Let P be its empirical percentile (midrank for ties); H = clamp(2 × (P − 50), 0, 100). When a reading within two hours of 24 hours earlier and a positive historical interquartile range are available, R = clamp(100 × positive rise / historical IQR, 0, 100), and score = round(0.9H + 0.1R). Otherwise score = round(H), with the missing rise factor omitted. Inadequate history yields no score. This is a transparent demo heuristic, not a trained/calibrated flood probability or scour-damage prediction. Instantaneous readings compared with daily means and nearest-distance matching are approximations. No structural, foundation, sediment or channel hydraulic analysis is performed.

Public APIs: [USGS latest continuous](https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous?f=html), [continuous history](https://api.waterdata.usgs.gov/ogcapi/v1/collections/continuous?f=html), [daily means](https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily?f=html), [monitoring locations](https://api.waterdata.usgs.gov/ogcapi/v1/collections/monitoring-locations?f=html). USGS provisional observations may change.
