import sys
from pathlib import Path

# Add the backend folder to Python's import path
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import text
from database import engine


def upgrade():
    with engine.begin() as connection:
        connection.execute(
            text("""
                ALTER TABLE intake_sessions
                ADD COLUMN IF NOT EXISTS previous_experience
                VARCHAR(500) NULL;
            """)
        )

    print(
        "Migration successful: "
        "previous_experience column is available."
    )


if __name__ == "__main__":
    upgrade()