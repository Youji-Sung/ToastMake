"""Replay recorded service durations against hypothetical fixed arrivals."""
import json
from pathlib import Path
from statistics import median

SOURCE = Path(__file__).resolve().parents[2] / "첫차 토스트" / "prototype" / "review" / "sale-3days"


def replay(durations, gap):
    waits = []
    for day in range(3):
        free = 0
        for i, duration in enumerate(durations[4 * day:4 * day + 4]):
            arrival = i * gap
            start = max(free, arrival)
            waits.append(start - arrival)
            free = start + duration
    return waits


def main():
    for name in ("live", "miss"):
        rows = json.loads((SOURCE / f"{name}.json").read_text(encoding="utf-8"))["orders"]
        if len(rows) != 12:
            raise ValueError("Expected three days of four orders each")
        # Integer hundredths of a second avoid spurious waits at exact ties.
        times = [round(row["cook"] * 100) for row in rows]
        print(name, "median seconds", median(times) / 100)
        for seconds in (10, 12, 15):
            waits = replay(times, seconds * 100)
            delayed = [(r["order"], w / 100) for r, w in zip(rows, waits) if w > 0]
            print(seconds, "seconds apart | delayed", len(delayed), "| max", max(waits) / 100, delayed)


if __name__ == "__main__":
    main()
