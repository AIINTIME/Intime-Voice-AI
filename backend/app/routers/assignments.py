import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.user_admin import AssigneesBody, AssigneesOut, RecordOptionOut, RecordOptionsResponse
from app.services import team
from app.services.tenancy import Context, require_admin, require_admin_page

# Who gets which record. Admin only, own tenant only. A User sees a record only when it is assigned to them here (or they
# created it); the rule that enforces that on every list and detail route is in app/services/access.py.
router = APIRouter(prefix="/api/assignments", tags=["assignments"], dependencies=[Depends(require_admin_page("settings.users_access"))])


@router.get("/options", response_model=RecordOptionsResponse)
def record_options(resource_type: str, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """This tenant's records of one type, each with the Users it is assigned to now. Feeds the assignment picker."""
    labels = team.record_labels(db, ctx, resource_type)
    assignees = team.assignees_by_record(db, ctx, resource_type, list(labels))
    return RecordOptionsResponse(
        resource_type=resource_type,
        records=[RecordOptionOut(id=rid, label=label, assignee_ids=assignees.get(rid, [])) for rid, label in labels.items()],
    )


@router.get("/resource/{resource_type}/{resource_id}", response_model=AssigneesOut)
def get_assignees(resource_type: str, resource_id: uuid.UUID, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    team.validate_resource_type(resource_type)
    if not team.record_labels(db, ctx, resource_type, [resource_id]):
        raise HTTPException(status_code=404, detail="Record not found.")
    ids = team.assignees_by_record(db, ctx, resource_type, [resource_id]).get(resource_id, [])
    return AssigneesOut(resource_type=resource_type, resource_id=resource_id, user_ids=ids)


@router.put("/resource/{resource_type}/{resource_id}", response_model=AssigneesOut)
def put_assignees(
    resource_type: str, resource_id: uuid.UUID, body: AssigneesBody, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)
):
    """Make these Users, and only these, the people the record is assigned to (an empty list unassigns it from everyone)."""
    ids = team.set_assignees(db, ctx, resource_type, resource_id, body.user_ids)
    db.commit()
    return AssigneesOut(resource_type=resource_type, resource_id=resource_id, user_ids=ids)
