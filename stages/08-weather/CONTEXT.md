# 08 Weather

Layer 2. One job: fetch a public forecast for the bridges and write it down.

## Inputs

- Layer 4: `DERIVED_bridges.csv` columns `LAT_016`, `LONG_017`, `STRUCTURE_NUMBER_008`
- Layer 3: none

## Process

Local script. No API key. For each bridge, convert NBI latitude and longitude to decimal degrees, round to 0.1 degree, and ask api.weather.gov for the point, then the gridpoint forecast. Bridges that share a cell share a forecast. The page does not call the network.

## Outputs

- `output/forecast.json` — cells, per-bridge cell id, fetched-at time, source URL
- `output/forecast.md` — the same facts in sentences
