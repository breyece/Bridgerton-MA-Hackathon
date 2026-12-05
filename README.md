# Grok Bot Hackathon: Massachusetts Infrastructure

## Local Bridges agent

The implemented review workflow lives in [`bridge-agent/`](bridge-agent/AGENTS.md).
Open its [five-bridge review queue](bridge-agent/runs/_index.md) or follow the
[runbook](bridge-agent/RUNBOOK.md) to process another inspection report.

```sh
python3 bridge-agent/_tools/server.py
```

Open `http://127.0.0.1:8765` for the interactive review workbench. CLI access:

```sh
python3 bridge-agent/_tools/bridge.py status demo-boston-critical
python3 bridge-agent/_tools/bridge.py context demo-boston-critical F005
```

---

> **Disclaimer:** Hackathon exercise using public and simulated data.

**Saturday, December 5, 2026 · Enlaye office, 114 Western Ave, Allston, MA 02134 · All times Eastern Time (ET)**

Sponsored by Grok Bot. Cohosted by [Enlaye](https://www.enlaye.com) and La French Tech Boston.

Two real problems from Massachusetts public owners, the data to start from, and one day to build an AI agent that helps. We give you the problems, not the solutions.

This page is the single source of truth for the day: the problems, the data, the schedule, how to submit and how judging works. Nothing is printed, so keep this page open.

| 2 tracks | 1 to 5 people | 11:00 AM | 6 finalists |
| --- | --- | --- | --- |
| Schools and Bridges | per team | check-in; final update until 3:00 PM | 3 Schools and 3 Bridges |

## Quick links

| What | Link |
| --- | --- |
| Team sign-up, 11:00 check-in and final update until 3:00 PM (one form for all three) | [Grok Bot Hackathon: Team Sign-Up](https://docs.google.com/forms/d/e/1FAIpQLScKj9tcvpjh6IO4y-aDWIZ7K-WlUhXHmYDZQe_4QriC2ghPOQ/viewform?usp=sharing) |
| Schools data | [README](data/schools/README.md) · [data dictionary](data/schools/DATA_DICTIONARY.md) · [sources](data/schools/SOURCES.csv) · [folder](data/schools/) |
| Bridges data | [README](data/bridges/README.md) · [data dictionary](data/bridges/DATA_DICTIONARY.md) · [sources](data/bridges/SOURCES.csv) · [folder](data/bridges/) |
| Wi-Fi | [How to get online](#wi-fi) |
| New to Grok | [Signup](https://grok.com/plans/referral?sku=sku_iFHd43ge7daR&interval=MONTHLY&code=GTKJ-TBS0-GGDW-Y3C3#subscribe) |
| Already using Grok | [Signup](https://cursor.com/redeem/event/boston-meetup-du8633) |

## The challenge

We're not going to tell you what to build. Where's the fun in that?

Dive into the data, explore the possibilities, and don't stop at what's provided. Go hunting for more data, challenge assumptions, brainstorm with your team, and ask us questions on the day.

We've given you two problems. How you solve them is entirely up to you. Get creative, experiment, and surprise us!

## The two problems

### 1. Schools

**Owner:** Massachusetts cities and towns, and their school committees.

**Problem:** K-12 school buildings are aging and capital is limited. Every renovation choice must be justified to the school committee, town meeting or city council, and to families.

**Data:** [`data/schools/`](data/schools/README.md). 141 Boston Public Schools buildings: real BuildBPS condition ratings, DESE enrollment, energy use (BERDO and city utility bills), Boston capital plans and the MSBA pipeline, plus simulated condition assessments, work orders, enrollment projections and meeting minutes. Start with the [README](data/schools/README.md).

### 2. Bridges

**Owner:** the Commonwealth of Massachusetts (MassDOT).

**Problem:** hundreds of bridges need repair, and inspection reports pile up faster than engineers can act on them.

**Data:** [`data/bridges/`](data/bridges/README.md). 200 real Massachusetts bridges from the 2025 National Bridge Inventory (Greater Boston and Western Massachusetts) with rating history since 1992, element conditions, real MassDOT bid prices, NOAA storms and real town inspection reports, plus simulated inspection reports (some scanned), work orders and crew calendars. Start with the [README](data/bridges/README.md).

### About the data

File names say where each file comes from:

- `PUBLIC_*`: real published data, kept as published. `SOURCES.csv` in each folder gives the URL and download date.
- `DERIVED_*`: built by the organizers from public sources (joined, parsed from PDFs, summarized). Check the original when it matters.
- `SIMULATED_*`: synthetic stand-ins for records owners keep internally. Simulated findings are **not** real conditions of real schools or bridges.

## How to approach the day

1. **Start with our data.** Each data folder has a README ([Schools](data/schools/README.md), [Bridges](data/bridges/README.md)) with the files, join keys and known quirks, and a data dictionary ([Schools](data/schools/DATA_DICTIONARY.md), [Bridges](data/bridges/DATA_DICTIONARY.md)) with every column. Read them before you build, so your agent runs on the real thing.
2. **Then go further.** Our data is a starting point, not a boundary. Bring in other public data, look at the problem from another angle, find things we did not think of.
3. **Brainstorm, then ask us.** Talk it through as a team first. Enlaye mentors are on the floor all day; ask about the data, the owners or how public projects really work.
4. **Build for the owner.** The people in each track have to use your work and defend their decisions in public. The judges ask whether a city or state team could use it next month, with a human signing off.

## Who can take part

- Only people on the confirmed attendee list can enter. **No walk-ins.** Registration on Luma was subject to host approval.
- All participants are **18 or older**, as confirmed at registration.
- You must sign the **Media Release & Waiver** (QR link in your guest email and on the door sign). **No release, no badge.**

## Teams

- 1 to 5 people per team. Solo is fine.
- Each team picks one track: Schools or Bridges.
- No team yet? You can find people all around you.

## How to submit

One form does everything: the [Grok Bot Hackathon: Team Sign-Up](https://docs.google.com/forms/d/e/1FAIpQLScKj9tcvpjh6IO4y-aDWIZ7K-WlUhXHmYDZQe_4QriC2ghPOQ/viewform?usp=sharing) Google Form.

1. **Sign up your team (Saturday morning).** Form your team, pick a track, then submit your team name and other information on the form.
2. **11:00 AM check-in.** Update your team information on the same form. This only ensures every team is checked in.
3. **3:00 PM final update.** Update your submission on the same form until 3:00 PM. At 3:00, hacking stops and the judges score the last version.
4. **Prepare a 3 minute demo.** Finalists also get 90 seconds of judge questions.

## How judging works

**Round 1: Judges make a Round (3:15 to 4:00 PM).** Judges work in pairs, 2 per track. Each pair scores the teams assigned to it and picks its top 3. The finalist round includes only 3 Schools and 3 Bridges teams.

**Round 2: Finalists' Presentations (4:00 to 4:45 PM).** All 6 finalists present: 3 minute pitch, then 90 seconds of questions. The judges choose the winners, 1st to 3rd.

| Criterion | Weight | What judges look for |
| --- | --- | --- |
| Owner impact | 30% | Would a city or state team use this next month? It saves real staff time or money |
| Works on the data | 25% | It runs on real data, not a mock-up |
| Creativity and execution | 25% | A creative solution that works: the team explored the data and went further |
| Adoptable in government | 20% | Human sign-off, auditability, data privacy, and it fits how public owners buy |

A polished slide deck is not on the list. A working agent on real data, built around what the owner needs, is.

### Judges

- **Stamati Liapis**, Cofounder and CTO, Enlaye; French Tech Boston Board
- **Gabriela Torres**, Director of AI Innovation Ecosystem Development, MA AI Hub; Sundai Club
- **Nathan Spielberg**, Cofounder and CTO, Tamarin AI; Build617
- **Michael Evans**, Director, Office of Emerging Technology, City of Boston

## Prizes

- **On the day:** gift cards and stickers for 1st to 3rd place.
- **After the event, by email:** Grok Bot credits, and a follow-up session with the owners (to be confirmed).
- **Everyone:** an online certificate of completion by email in the coming week, made for sharing on LinkedIn. There is no printed copy.

## Schedule

| Time (ET) | What happens |
| --- | --- |
| 8:00 to 8:30 | Doors open: check-in, name tags, find-a-team wall. The door closes at 8:30 |
| 8:30 | Kickoff, then teams form and sign up on the form |
| About 9:00 | Guest Q&A with the room |
| 9:30 | Hacking starts |
| 11:00 | Check-in on the form |
| 12:00 | Lunch (pizza) |
| 2:30 | Last call: 30 minutes left |
| 3:00 | Hacking stops. Last update on the form |
| 3:15 to 4:00 | Round 1: Judges make a round |
| 4:00 to 4:45 | Round 2: Finalists' Presentations |
| 4:45 to 5:30 | Winners, prizes and closing |

## Wi-Fi

1. Scan the Wi-Fi QR code, or go to [getonline.harvard.edu](https://getonline.harvard.edu).
2. Click **I am a guest**.
3. Click **Register for guest access**.
4. Enter your name and email. Phone number is optional.
5. Click **Create guest access**, wait a few seconds, then click **Log in**.

There is no password to share.

## House rules

- **Stay in the event space.** Tape and no-go signs mark the areas that are off limits.
- **One door.** Everyone comes in and leaves through the same door. Arrows point to the exits and bathrooms.
- **No alcohol/smoking** at the event or at Harvard Premises, at all.
- **Keep it clean.** Trash and recycling go in the bags. We leave the office spotless.

## Contacts

Questions? On the day, ask anyone from Enlaye in a blue Enlaye vest.
