# INC-2291: statement exports list some transfers twice and miss others

Copy this file to `INCIDENT.md` and fill it in.

## Cause

Two or three sentences: what in the code does it, and why only during the day.

## Timeline of one export

A table of page requests and writes, in order, that shows one transfer listed twice and one never listed.

| Step | What happens | What the export has so far |
| --- | --- | --- |
| 1 | | |

## Fix

- What you changed in `rowkit`, and why it removes the duplicates and the misses.
- How you proved it (a test that writes between page requests).

## What the fix does not guarantee

- Which writes during an export can still change what a merchant sees, and what it would take to rule them
  out.

## Follow-ups

- Monitoring, client changes, clean-up of exports already sent.
