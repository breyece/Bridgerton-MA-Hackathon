# Statewide inventory

Downloaded 2026-12-05.

| File | URL | Rows |
| --- | --- | --- |
| 2025 | https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/MA25.txt | 5311 |
| 2024 | https://www.fhwa.dot.gov/bridge/nbi/2024/delimited/MA24.txt | 5296 |

MassDOT ArcGIS Bridges layer, count only, same day: https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/Bridges/FeatureServer/0/query?where=1%3D1&returnCountOnly=true&f=json returned `count` 571. Attributes were not downloaded. This is not a work-order file.

Town names exist only for the 200-bridge event sample (`DERIVED_bridges.csv`). Other rows keep the NBI place code. Item 90 is stored as month and year. No day is invented.

The 235 findings-with-no-work-order figure is the simulated sample only. It is not recomputed on this file.

Forecast cells fetched the same day from https://api.weather.gov: 270 of 270 returned a forecast. No cell failed.
