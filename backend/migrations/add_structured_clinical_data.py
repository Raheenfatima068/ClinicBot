
import sys
from pathlib import Path

sys.path.insert(
    0,
    str(Path(__file__).resolve().parent.parent),
)

from sqlalchemy import text
from database import engine


def migrate():
    with engine.begin() as connection:
        connection.execute(
            text("""
                ALTER TABLE clinical_summaries
                ADD COLUMN IF NOT EXISTS structured_data JSONB
            """)
        )

    print("Structured clinical data migration completed.")


if __name__ == "__main__":
    migrate()
