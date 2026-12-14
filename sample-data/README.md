# Sample data

Ready-made data so you don't have to invent realistic examples. It is plain JSON on purpose:
**you design the tables**, then write a small seed script (e.g. `api/scripts/seed-sample.js`)
that reads these files and inserts them. People are referenced by seed-user email.

## Assignment A – Document Control and CAPA

| File | What's in it | Use it to test |
| --- | --- | --- |
| `assignment-a/documents.json` | 5 documents (4 SOPs, 1 form) in every status | SOP-002 has Rev 1 Obsolete + Rev 2 Effective; SOP-004 is In review by `author@eqms.local` (self-approval must fail) |
| `assignment-a/capas.json` | 3 CAPAs: Open, Root cause found, Closed | CAPA-002 has no action, so closing it must fail |

## Assignment B – Risk Register

| File | What's in it | Use it to test |
| --- | --- | --- |
| `assignment-b/device.json` | 1 device with its intended use | — |
| `assignment-b/risk-matrix.json` | Severity and probability scales, the 5×5 matrix, 10 scoring examples | Your scoring function, including invalid inputs |
| `assignment-b/hazards.json` | 10 hazards; RSK-01 to RSK-04 have controls | RSK-01 can close; RSK-02 (failed test), RSK-03 (unverified) and RSK-04 (residual Not acceptable) must not |

The device and hazards are a fictional training example, not a real risk file.
