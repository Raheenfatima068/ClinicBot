from database import normalize_database_url as norm


def test_postgres_scheme_is_rewritten():
    assert norm("postgres://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"


def test_postgresql_scheme_is_rewritten():
    assert norm("postgresql://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"


def test_explicit_driver_is_left_alone():
    url = "postgresql+psycopg://u:p@h:5432/db"
    assert norm(url) == url


def test_query_string_is_preserved():
    assert norm("postgres://u:p@h/db?sslmode=require") == (
        "postgresql+psycopg://u:p@h/db?sslmode=require"
    )
