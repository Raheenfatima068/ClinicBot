from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


# Read the backend .env configuration
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

configured_url = dotenv_values(ENV_FILE).get("DATABASE_URL")

if not configured_url:
    raise RuntimeError("DATABASE_URL was not found in backend/.env")

# Target only the isolated test database
test_url = make_url(configured_url).set(
    database="clinicbot_test_db"
)

engine = create_engine(test_url)

def upgrade():
    with engine.begin() as connection:
        connection.execute(
            text("""
                ALTER TABLE public.intake_sessions
                ADD COLUMN IF NOT EXISTS previous_experience
                VARCHAR(500) NULL;
            """)
        )

        result = connection.execute(
            text("""
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                AND table_name = 'intake_sessions'
                AND column_name = 'previous_experience';
            """)
        )

        print("Test database:", connection.execute(
            text("SELECT current_database()")
        ).scalar())

        print("Column verification:", result.fetchall())

    print("Test database migration successful.")


if __name__ == "__main__":
    upgrade()
    engine.dispose()