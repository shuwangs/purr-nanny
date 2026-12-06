"""Household-scoped observation photos."""

import sqlite3
from contextlib import closing


class PetPhotos:
    def __init__(self, path):
        self.path = str(path)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS observation_photos (
                    household TEXT NOT NULL,
                    event_id TEXT NOT NULL,
                    image BLOB NOT NULL,
                    PRIMARY KEY (household, event_id)
                )
            """)

    def has_observation(self, household, conversation, event_id):
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute("""
                SELECT 1
                FROM chat_turns AS turn, json_each(turn.state, '$.tool_results') AS result
                WHERE turn.household=? AND turn.session=?
                  AND json_extract(result.value, '$.name')='log_health_event'
                  AND json_extract(result.value, '$.is_error')=0
                  AND json_extract(result.value, '$.structuredContent.logged')=1
                  AND json_extract(result.value, '$.structuredContent.event.event_id')=?
                LIMIT 1
            """, (household, conversation, event_id)).fetchone()
        return row is not None

    def get_observation(self, household, event_id):
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute(
                "SELECT image FROM observation_photos WHERE household=? AND event_id=?",
                (household, event_id),
            ).fetchone()
        return row[0] if row else None

    def put_observation(self, household, event_id, image):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("""
                INSERT INTO observation_photos (household, event_id, image) VALUES (?, ?, ?)
                ON CONFLICT(household, event_id) DO UPDATE SET image=excluded.image
            """, (household, event_id, image))
