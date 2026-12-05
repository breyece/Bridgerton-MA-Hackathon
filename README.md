# Bridgerton-MA-Hackathon

Open **Bridge Dashboard.html** in a browser. No server or package installation is required.

## Relevant data

- `data/DERIVED_bridges.csv`: 200 real Massachusetts bridge inventory records, including overall/component condition, routine inspection month/year and inspection frequency.
- `data/DERIVED_rating_history.csv`: 4,814 linked annual NBI records, 1992–2025.
- `data/bridge-data.js`: dashboard-ready data generated from the two CSV files. The dashboard loads this separate file; data is no longer embedded in the HTML.

These CSVs are derived from public National Bridge Inventory records. No simulated inspection reports, maintenance records, cost tables, forecasts or unrelated datasets are included. Inspection dates are those reported in the 2025 inventory, not live updates.

## Refresh the dashboard data

After editing or replacing the source CSV files, run from this folder:

```powershell
python prepare_data.py
```

Then reload the dashboard. The script uses only the Python standard library and reads the CSVs in this repository. The generated JavaScript file allows browsers to load the data from a local HTML file without the restrictions that apply to fetching local CSV/JSON files.

Keep the `data` folder alongside the HTML file when moving or sharing the dashboard.
