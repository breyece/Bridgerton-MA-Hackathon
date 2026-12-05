# Finding to work type

Assumption. The log has no link from a finding to a work order. Stage 04 applies this map. The desk settings panel can edit it for one sitting. This file is the factory default. Changing it and re-running the pipeline changes the 235 count.

The leading element phrase decides. Words later in the sentence do not add a second type. “Joint seal torn; debris-filled; leaking onto bearings” is a joint reseal, not a debris order and not a bearing order.

| Element or test | Work type in `SIMULATED_work_orders.csv` | Winter class |
|---|---|---|
| Element Joints | Reseal deck joint | joint |
| Element Railing | Repair guardrail / bridge railing after collision | none |
| Element Bearings, and the text does not say replace or jack | Clean and lubricate bearings | none |
| Element Bearings, and the text says replace or jack | No work type. Contract. | none |
| Element Signs | Install / replace signs (clearance, posting, object markers) | none |
| “paint” in the defect text | Spot-paint corroded steel | none |
| Wearing surface, or “pothole” | Patch potholes on bridge deck | none (asphalt) |
| Component DECK and partial-depth, delamination, or spall | Patch potholes on bridge deck | concrete if the text says spall |
| Component DECK and map cracking or crack | Seal deck cracks | concrete |
| Element Channel and “debris” | Remove debris at piers / upstream face | none |
| Anything else (section loss, scour, abutments, piers, wingwalls, culvert, load rating, bearing replacement) | No work type. Contract crew. | none |

A match is the same bridge, one of those work types, `DATE_OPENED` on or after the inspection date, any status. That is generous. A later routine of the same type still counts.
