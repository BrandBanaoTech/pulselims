from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import Lab, LabMembership, LabTest, PaymentCollection
from app.models.report import LabReport, LabReportResult, LabTestParameterOverride
from app.models.testdictionary import MasterCatalogParameter
from app.models.user import User


class SQLiteBackupRestoreTests(unittest.TestCase):
    def test_backup_restores_application_data_and_integrity_into_an_isolated_database(self):
        with tempfile.TemporaryDirectory() as directory:
            source_path = Path(directory) / "source.sqlite"
            backup_path = Path(directory) / "backup.sqlite"
            restored_path = Path(directory) / "restored.sqlite"
            engine = create_engine(f"sqlite:///{source_path}")
            Base.metadata.create_all(engine)
            with Session(engine) as session:
                session.add(
                    User(
                        email="restore@example.test",
                        full_name="Restore fixture",
                        hashed_password="test-hash",
                        is_active=True,
                        is_verified=True,
                    )
                )
                session.commit()
            engine.dispose()

            with closing(sqlite3.connect(source_path)) as source:
                with closing(sqlite3.connect(backup_path)) as backup:
                    source.backup(backup)

            with closing(sqlite3.connect(backup_path)) as backup:
                with closing(sqlite3.connect(restored_path)) as restored:
                    backup.backup(restored)

            with closing(sqlite3.connect(restored_path)) as restored:
                restored_tables = {
                    row[0]
                    for row in restored.execute(
                        "SELECT name FROM sqlite_master WHERE type = 'table'"
                    )
                }
                self.assertTrue({"users", "intakes", "lab_reports"} <= restored_tables)
                self.assertEqual(
                    restored.execute(
                        "SELECT full_name FROM users WHERE email = ?",
                        ("restore@example.test",),
                    ).fetchone(),
                    ("Restore fixture",),
                )
                self.assertEqual(
                    restored.execute("PRAGMA integrity_check").fetchone(),
                    ("ok",),
                )
                self.assertEqual(
                    restored.execute("PRAGMA foreign_key_check").fetchall(),
                    [],
                )


if __name__ == "__main__":
    unittest.main()
