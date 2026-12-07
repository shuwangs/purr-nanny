import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

from storage.repository import SQLiteRepository


def main():
    db_path = Path(os.environ["CAT_NANNY_DB"])
    anchor_path = db_path.with_name("demo-started-at.txt")

    if not anchor_path.exists():
        anchor_path.write_text(
            datetime.now(timezone.utc).isoformat(), encoding="utf-8"
        )

    started_at = datetime.fromisoformat(anchor_path.read_text(encoding="utf-8"))
    household = "portfolio-demo"
    repo = SQLiteRepository(db_path)

    cat = repo.mutate(
        household,
        "add_cat",
        {
            "name": "Miso",
            "species": "cat",
            "idempotency_key": "demo-v1-miso",
        },
        started_at,
    )

    for days_ago in range(7):
        caregiver = ("Alex", "Sam")[days_ago % 2]
        repo.mutate(
            household,
            "log_care_event",
            {
                "cat_id": cat["cat_id"],
                "event_type": "feeding",
                "occurred_at": (started_at - timedelta(days=days_ago)).isoformat(),
                "recorded_by": caregiver,
                "performed_by": caregiver,
                "source": "seed",
                "idempotency_key": f"demo-v1-feeding-{days_ago}",
            },
            started_at,
        )


if __name__ == "__main__":
    main()