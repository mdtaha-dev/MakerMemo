"""Contract test: every table/column the backend code uses must exist in supabase/schema.sql.

This prevents drift when the real schema is the source of truth.
"""

from pathlib import Path
import re

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "supabase" / "schema.sql"


def _extract_tables(sql: str) -> dict[str, set[str]]:
    tables: dict[str, set[str]] = {}
    # Match create table public.<name> ( ... );
    for m in re.finditer(r"create table\s+public\.(\w+)\s*\((.*?)\);", sql, flags=re.IGNORECASE | re.DOTALL):
        table = m.group(1)
        body = m.group(2)
        cols: set[str] = set()
        for line in body.splitlines():
            line = line.strip().rstrip(",")
            if not line or line.startswith("--"):
                continue
            # skip constraints
            if re.match(r"(primary key|unique|foreign key|check|constraint)\b", line, flags=re.IGNORECASE):
                continue
            col = re.match(r"([a-zA-Z_][a-zA-Z0-9_]*)\s+", line)
            if col:
                cols.add(col.group(1))
        tables[table] = cols
    return tables


def test_schema_file_exists():
    assert SCHEMA_PATH.exists(), f"Missing {SCHEMA_PATH}"


def test_backend_tables_and_columns_exist_in_schema():
    sql = SCHEMA_PATH.read_text()
    tables = _extract_tables(sql)

    # Table/column usage extracted from backend routes/clients.
    expected: dict[str, set[str]] = {
        "profiles": {"id", "display_name", "role", "language", "tone", "created_at", "updated_at"},
        "projects": {"id", "user_id", "name", "description", "github_repo", "created_at", "updated_at"},
        "check_ins": {"id", "user_id", "project_id", "transcript", "created_at", "updated_at"},
        "evidence": {
            "id",
            "user_id",
            "check_in_id",
            "ref",
            "type",
            "text",
            "source_url",
            "storage_path",
            "meta",
            "created_at",
            "updated_at",
        },
        "content_drafts": {
            "id",
            "user_id",
            "check_in_id",
            "platform",
            "content",
            "sentences",
            "facts_used",
            "missing_information",
            "status",
            "created_at",
            "updated_at",
        },
    }

    for table, cols in expected.items():
        assert table in tables, f"Backend uses table '{table}' but schema.sql does not define it. Tables found: {sorted(tables)}"
        missing = cols - tables[table]
        assert not missing, f"Backend uses columns not in schema.sql for {table}: {sorted(missing)}. Schema columns: {sorted(tables[table])}"


def test_no_old_table_names_used_in_backend():
    # Guard against regressions to the earlier wrong table names.
    backend = Path(__file__).resolve().parents[1] / "app"
    py = "\n".join(p.read_text() for p in backend.rglob("*.py"))
    assert "evidence_items" not in py
    # Old table name was "drafts" (PostgREST path). Current table is "content_drafts".
    # Allow API route path "/drafts/{draft_id}" but not PostgREST table path "drafts".
    assert 'path="drafts"' not in py
    assert "path='drafts'" not in py
    assert "/rest/v1/drafts" not in py
