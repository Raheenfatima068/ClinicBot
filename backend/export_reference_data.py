import json
from database import SessionLocal
from models import MedicineBrand, ConditionSuggestion

db = SessionLocal()
brands = [
    {"brand_name": b.brand_name, "ingredient": b.ingredient,
     "form": b.form, "source_note": b.source_note}
    for b in db.query(MedicineBrand).order_by(MedicineBrand.id)
]
conds = [
    {"condition_label": c.condition_label, "keywords": c.keywords,
     "ingredient": c.ingredient, "note": c.note, "reviewed_by": c.reviewed_by,
     "reviewed_at": c.reviewed_at.isoformat() if c.reviewed_at else None}
    for c in db.query(ConditionSuggestion).order_by(ConditionSuggestion.id)
]
with open("seed_data/reference_data.json", "w", encoding="utf-8") as f:
    json.dump({"brands": brands, "conditions": conds}, f, indent=2, ensure_ascii=False)
print("REVIEWED_BY", sorted({str(c["reviewed_by"]) for c in conds}))
print("exported", len(brands), "brands and", len(conds), "conditions")
