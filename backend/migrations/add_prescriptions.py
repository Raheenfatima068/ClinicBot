import sys, os
sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from database import engine
import models

tables = [
    models.Prescription.__table__,
    models.PrescriptionItem.__table__,
    models.PrescriptionSafetyOverride.__table__,
]

# checkfirst (default) skips tables that already exist
models.Base.metadata.create_all(bind=engine, tables=tables)
print("Prescription tables created.")