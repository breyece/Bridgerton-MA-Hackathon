# Winter ban and crew slots

From `SIMULATED_crews_calendar.csv`, column `WINTER_RESTRICTION`:

No deck concrete or joint work from 1 December through 31 March.

The desk treats joint reseal, deck-crack sealing, and deck spalls as banned in that window. Asphalt potholes are not. Scour countermeasures are not. The as-of date for the demo is 5 Dec 2026, which is inside the ban. A banned task’s first legal day is 1 April.

## Booking

1. District comes from `HIGHWAY_DISTRICT_002`. Calendar rows exist for District 1 and District 6 only. District 4 (Somerville in this set) cannot be booked.
2. A finding with no mapped work type goes to the district contractor crew. A mapped type goes to a district maintenance crew.
3. D1-BRG3 is not bookable. Work orders name it. The calendar does not.
4. Start on the as-of date, or the day after `BOOKED_THROUGH`, whichever is later. Then apply the winter date if the task is banned.
5. A week can take at most `HOURS_PER_WEEK_AVAILABLE`, minus hours this sitting already placed on that crew in that week. A task larger than one week is not split and not booked.
6. Hours come from the median `EST_HOURS` for that work type. Unmapped tasks have no median. The desk does not invent one. The person types hours, and only then is a slot offered.
7. FTE-weeks shown on the card = `CREW_SIZE` × hours / `HOURS_PER_WEEK_AVAILABLE`.
