from app.schemas.call import CallSummaryOut
from app.schemas.contact import ContactOut


class ContactDetailOut(ContactOut):
    calls: list[CallSummaryOut] = []
