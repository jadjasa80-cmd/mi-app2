from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from bson import ObjectId
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any, Literal
import uuid
from datetime import datetime, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# ==================== MODELS ====================

# Field Types for Pillar configuration
class FieldConfig(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: Literal["number", "text", "check", "table", "section"]
    name: str
    unit: Optional[str] = None
    goal: Optional[float] = None
    order: int = 0
    visible: bool = True
    maintain_previous: bool = True
    generates_task: bool = False
    task_duration: Optional[int] = None  # minutes
    task_frequency: Optional[int] = None  # times per week
    task_name_template: Optional[str] = None
    table_columns: Optional[List[str]] = None  # for table type

class Pillar(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    color: str = "#3B82F6"
    icon: str = "dumbbell"
    fields: List[FieldConfig] = []
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class PillarCreate(BaseModel):
    name: str
    color: str = "#3B82F6"
    icon: str = "dumbbell"
    fields: List[FieldConfig] = []

class PillarUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    fields: Optional[List[FieldConfig]] = None

# Weekly Review
class FieldValue(BaseModel):
    field_id: str
    value: Any
    is_draft: bool = False  # indicates if inherited from previous week

class PillarReview(BaseModel):
    pillar_id: str
    field_values: List[FieldValue]

class Weekly(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    week_start: datetime
    week_end: datetime
    pillar_reviews: List[PillarReview]
    completed: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class WeeklyCreate(BaseModel):
    week_start: datetime
    week_end: datetime
    pillar_reviews: List[PillarReview] = []

class WeeklyUpdate(BaseModel):
    pillar_reviews: Optional[List[PillarReview]] = None
    completed: Optional[bool] = None

# Tasks
class Task(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    weekly_id: str
    pillar_id: str
    field_id: str
    name: str
    duration: int  # minutes
    frequency: int  # times per week
    completed_count: int = 0
    calendar_events: List[str] = []  # event IDs
    created_at: datetime = Field(default_factory=datetime.utcnow)

class TaskCreate(BaseModel):
    weekly_id: str
    pillar_id: str
    field_id: str
    name: str
    duration: int
    frequency: int

class TaskUpdate(BaseModel):
    completed_count: Optional[int] = None
    calendar_events: Optional[List[str]] = None

# Calendar Events
class CalendarEvent(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    task_id: Optional[str] = None
    title: str
    start: datetime
    end: datetime
    pillar_id: Optional[str] = None
    completed: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

class CalendarEventCreate(BaseModel):
    task_id: Optional[str] = None
    title: str
    start: datetime
    end: datetime
    pillar_id: Optional[str] = None

class CalendarEventUpdate(BaseModel):
    title: Optional[str] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    completed: Optional[bool] = None

# Proposals
class Proposal(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    text: str
    pillar_id: Optional[str] = None
    archived: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ProposalCreate(BaseModel):
    text: str

class ProposalUpdate(BaseModel):
    text: Optional[str] = None
    pillar_id: Optional[str] = None
    archived: Optional[bool] = None

# Credits System
class CreditTransaction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    amount: float
    type: Literal["earned", "spent"]
    source: str  # "task_completed", "app_purchase", etc.
    reference_id: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class CreditBalance(BaseModel):
    balance: float
    transactions: List[CreditTransaction]

# Restricted Apps (Tienda)
class RestrictedApp(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    icon: str
    price: float  # credits
    duration: int  # minutes
    daily_limit: Optional[int] = None
    cooldown: Optional[int] = None  # minutes

class RestrictedAppCreate(BaseModel):
    name: str
    icon: str
    price: float
    duration: int
    daily_limit: Optional[int] = None
    cooldown: Optional[int] = None

class AppSession(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    app_id: str
    start_time: datetime = Field(default_factory=datetime.utcnow)
    end_time: datetime
    active: bool = True

class AppSessionCreate(BaseModel):
    app_id: str

# Motivational Phrases
class MotivationalPhrase(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    text: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class MotivationalPhraseCreate(BaseModel):
    text: str


# ==================== HELPER FUNCTIONS ====================

def serialize_doc(doc):
    """Convert MongoDB document to JSON-serializable format"""
    if doc and "_id" in doc:
        doc["_id"] = str(doc["_id"])
    return doc

async def get_credit_balance() -> float:
    """Get current credit balance"""
    transactions = await db.credit_transactions.find().to_list(1000)
    balance = 0.0
    for t in transactions:
        if t["type"] == "earned":
            balance += t["amount"]
        else:
            balance -= t["amount"]
    return balance


# ==================== ROUTES ====================

@api_router.get("/")
async def root():
    return {"message": "Pilares API"}

# ========== PILLARS ==========
@api_router.post("/pillars", response_model=Pillar)
async def create_pillar(pillar: PillarCreate):
    pillar_obj = Pillar(**pillar.dict())
    await db.pillars.insert_one(pillar_obj.dict())
    return pillar_obj

@api_router.get("/pillars", response_model=List[Pillar])
async def get_pillars():
    pillars = await db.pillars.find().sort("created_at", 1).to_list(1000)
    return [Pillar(**p) for p in pillars]

@api_router.get("/pillars/{pillar_id}", response_model=Pillar)
async def get_pillar(pillar_id: str):
    pillar = await db.pillars.find_one({"id": pillar_id})
    if not pillar:
        raise HTTPException(status_code=404, detail="Pillar not found")
    return Pillar(**pillar)

@api_router.put("/pillars/{pillar_id}", response_model=Pillar)
async def update_pillar(pillar_id: str, update: PillarUpdate):
    update_data = {k: v for k, v in update.dict().items() if v is not None}
    update_data["updated_at"] = datetime.utcnow()
    
    result = await db.pillars.update_one(
        {"id": pillar_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Pillar not found")
    
    pillar = await db.pillars.find_one({"id": pillar_id})
    return Pillar(**pillar)

@api_router.delete("/pillars/{pillar_id}")
async def delete_pillar(pillar_id: str):
    result = await db.pillars.delete_one({"id": pillar_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Pillar not found")
    return {"status": "deleted"}

# ========== WEEKLIES ==========
@api_router.post("/weeklies", response_model=Weekly)
async def create_weekly(weekly: WeeklyCreate):
    # Check if a weekly already exists for this week
    existing_weekly = await db.weeklies.find_one({
        "week_start": {"$gte": weekly.week_start, "$lt": weekly.week_end}
    })
    
    if existing_weekly:
        raise HTTPException(
            status_code=400,
            detail="Ya existe una revisión semanal para esta semana"
        )
    
    # Get previous weekly to inherit values
    prev_weekly = await db.weeklies.find_one(
        {"week_start": {"$lt": weekly.week_start}},
        sort=[("week_start", -1)]
    )
    
    # Get current pillar templates (snapshot)
    pillars = await db.pillars.find().to_list(1000)
    
    pillar_reviews = []
    for pillar in pillars:
        field_values = []
        
        # Try to inherit from previous weekly
        if prev_weekly:
            prev_review = next(
                (r for r in prev_weekly.get("pillar_reviews", []) if r["pillar_id"] == pillar["id"]),
                None
            )
            if prev_review:
                # Inherit values for fields that still exist and have maintain_previous=True
                for field in pillar.get("fields", []):
                    if field.get("maintain_previous", True):
                        prev_value = next(
                            (fv for fv in prev_review.get("field_values", []) if fv["field_id"] == field["id"]),
                            None
                        )
                        if prev_value:
                            field_values.append({
                                "field_id": field["id"],
                                "value": prev_value["value"],
                                "is_draft": True
                            })
                            continue
                    
                    # Add empty value for new fields or fields without inheritance
                    field_values.append({
                        "field_id": field["id"],
                        "value": None,
                        "is_draft": False
                    })
            else:
                # No previous review for this pillar, add empty values
                field_values = [
                    {"field_id": field["id"], "value": None, "is_draft": False}
                    for field in pillar.get("fields", [])
                ]
        else:
            # No previous weekly, add empty values
            field_values = [
                {"field_id": field["id"], "value": None, "is_draft": False}
                for field in pillar.get("fields", [])
            ]
        
        pillar_reviews.append({
            "pillar_id": pillar["id"],
            "field_values": field_values
        })
    
    weekly_obj = Weekly(
        week_start=weekly.week_start,
        week_end=weekly.week_end,
        pillar_reviews=pillar_reviews
    )
    await db.weeklies.insert_one(weekly_obj.dict())
    return weekly_obj

@api_router.get("/weeklies", response_model=List[Weekly])
async def get_weeklies():
    weeklies = await db.weeklies.find().sort("week_start", -1).to_list(1000)
    return [Weekly(**w) for w in weeklies]

@api_router.get("/weeklies/{weekly_id}", response_model=Weekly)
async def get_weekly(weekly_id: str):
    weekly = await db.weeklies.find_one({"id": weekly_id})
    if not weekly:
        raise HTTPException(status_code=404, detail="Weekly not found")
    return Weekly(**weekly)

@api_router.put("/weeklies/{weekly_id}", response_model=Weekly)
async def update_weekly(weekly_id: str, update: WeeklyUpdate):
    update_data = {k: v for k, v in update.dict().items() if v is not None}
    update_data["updated_at"] = datetime.utcnow()
    
    result = await db.weeklies.update_one(
        {"id": weekly_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Weekly not found")
    
    weekly = await db.weeklies.find_one({"id": weekly_id})
    return Weekly(**weekly)

# ========== TASKS ==========
@api_router.post("/tasks", response_model=Task)
async def create_task(task: TaskCreate):
    task_obj = Task(**task.dict())
    await db.tasks.insert_one(task_obj.dict())
    return task_obj

@api_router.get("/tasks", response_model=List[Task])
async def get_tasks(weekly_id: Optional[str] = None):
    query = {}
    if weekly_id:
        query["weekly_id"] = weekly_id
    tasks = await db.tasks.find(query).to_list(1000)
    return [Task(**t) for t in tasks]

@api_router.put("/tasks/{task_id}", response_model=Task)
async def update_task(task_id: str, update: TaskUpdate):
    update_data = {k: v for k, v in update.dict().items() if v is not None}
    
    result = await db.tasks.update_one(
        {"id": task_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Task not found")
    
    task = await db.tasks.find_one({"id": task_id})
    return Task(**task)

# ========== CALENDAR ==========
@api_router.post("/calendar", response_model=CalendarEvent)
async def create_calendar_event(event: CalendarEventCreate):
    event_obj = CalendarEvent(**event.dict())
    await db.calendar_events.insert_one(event_obj.dict())
    return event_obj

@api_router.get("/calendar", response_model=List[CalendarEvent])
async def get_calendar_events(start: Optional[str] = None, end: Optional[str] = None):
    query = {}
    if start and end:
        query["start"] = {"$gte": datetime.fromisoformat(start), "$lte": datetime.fromisoformat(end)}
    events = await db.calendar_events.find(query).sort("start", 1).to_list(1000)
    return [CalendarEvent(**e) for e in events]

@api_router.put("/calendar/{event_id}", response_model=CalendarEvent)
async def update_calendar_event(event_id: str, update: CalendarEventUpdate):
    update_data = {k: v for k, v in update.dict().items() if v is not None}
    
    result = await db.calendar_events.update_one(
        {"id": event_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Event not found")
    
    event = await db.calendar_events.find_one({"id": event_id})
    return CalendarEvent(**event)

@api_router.delete("/calendar/{event_id}")
async def delete_calendar_event(event_id: str):
    result = await db.calendar_events.delete_one({"id": event_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Event not found")
    return {"status": "deleted"}

@api_router.post("/calendar/{event_id}/complete")
async def complete_calendar_event(event_id: str):
    """Mark event as completed and award credits"""
    event = await db.calendar_events.find_one({"id": event_id})
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    
    if event["completed"]:
        raise HTTPException(status_code=400, detail="Event already completed")
    
    # Mark as completed
    await db.calendar_events.update_one(
        {"id": event_id},
        {"$set": {"completed": True}}
    )
    
    # Calculate duration and award credits
    start = event["start"]
    end = event["end"]
    duration_minutes = (end - start).total_seconds() / 60
    
    credits = 0.5  # default
    if duration_minutes < 30:
        credits = 0.5
    elif duration_minutes <= 120:
        credits = 1.0
    else:
        credits = 2.0
    
    # Create credit transaction
    transaction = CreditTransaction(
        amount=credits,
        type="earned",
        source="task_completed",
        reference_id=event_id
    )
    await db.credit_transactions.insert_one(transaction.dict())
    
    return {"status": "completed", "credits_earned": credits}

# ========== PROPOSALS ==========
@api_router.post("/proposals", response_model=Proposal)
async def create_proposal(proposal: ProposalCreate):
    proposal_obj = Proposal(**proposal.dict())
    await db.proposals.insert_one(proposal_obj.dict())
    return proposal_obj

@api_router.get("/proposals", response_model=List[Proposal])
async def get_proposals(archived: bool = False):
    proposals = await db.proposals.find({"archived": archived}).sort("created_at", -1).to_list(1000)
    return [Proposal(**p) for p in proposals]

@api_router.put("/proposals/{proposal_id}", response_model=Proposal)
async def update_proposal(proposal_id: str, update: ProposalUpdate):
    update_data = {k: v for k, v in update.dict().items() if v is not None}
    
    result = await db.proposals.update_one(
        {"id": proposal_id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Proposal not found")
    
    proposal = await db.proposals.find_one({"id": proposal_id})
    return Proposal(**proposal)

@api_router.delete("/proposals/{proposal_id}")
async def delete_proposal(proposal_id: str):
    result = await db.proposals.delete_one({"id": proposal_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return {"status": "deleted"}

# ========== CREDITS ==========
@api_router.get("/credits/balance")
async def get_balance():
    balance = await get_credit_balance()
    transactions = await db.credit_transactions.find().sort("timestamp", -1).limit(50).to_list(50)
    return {
        "balance": balance,
        "recent_transactions": [CreditTransaction(**t) for t in transactions]
    }

@api_router.get("/credits/transactions", response_model=List[CreditTransaction])
async def get_transactions():
    transactions = await db.credit_transactions.find().sort("timestamp", -1).to_list(1000)
    return [CreditTransaction(**t) for t in transactions]

# ========== RESTRICTED APPS ==========
@api_router.post("/apps", response_model=RestrictedApp)
async def create_restricted_app(app: RestrictedAppCreate):
    app_obj = RestrictedApp(**app.dict())
    await db.restricted_apps.insert_one(app_obj.dict())
    return app_obj

@api_router.get("/apps", response_model=List[RestrictedApp])
async def get_restricted_apps():
    apps = await db.restricted_apps.find().to_list(1000)
    return [RestrictedApp(**a) for a in apps]

@api_router.post("/apps/{app_id}/purchase", response_model=AppSession)
async def purchase_app_session(app_id: str):
    """Purchase a session for a restricted app"""
    app = await db.restricted_apps.find_one({"id": app_id})
    if not app:
        raise HTTPException(status_code=404, detail="App not found")
    
    # Check balance
    balance = await get_credit_balance()
    if balance < app["price"]:
        raise HTTPException(status_code=400, detail="Insufficient credits")
    
    # Create transaction
    transaction = CreditTransaction(
        amount=app["price"],
        type="spent",
        source="app_purchase",
        reference_id=app_id
    )
    await db.credit_transactions.insert_one(transaction.dict())
    
    # Create session
    end_time = datetime.utcnow() + timedelta(minutes=app["duration"])
    session = AppSession(
        app_id=app_id,
        end_time=end_time
    )
    await db.app_sessions.insert_one(session.dict())
    
    return session

@api_router.get("/apps/sessions/active", response_model=List[AppSession])
async def get_active_sessions():
    """Get all active app sessions"""
    now = datetime.utcnow()
    sessions = await db.app_sessions.find({
        "active": True,
        "end_time": {"$gte": now}
    }).to_list(1000)
    return [AppSession(**s) for s in sessions]

@api_router.post("/apps/sessions/{session_id}/end")
async def end_session(session_id: str):
    """End an active session"""
    result = await db.app_sessions.update_one(
        {"id": session_id},
        {"$set": {"active": False}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"status": "ended"}

# ========== MOTIVATIONAL PHRASES ==========
@api_router.post("/phrases", response_model=MotivationalPhrase)
async def create_phrase(phrase: MotivationalPhraseCreate):
    phrase_obj = MotivationalPhrase(**phrase.dict())
    await db.motivational_phrases.insert_one(phrase_obj.dict())
    return phrase_obj

@api_router.get("/phrases", response_model=List[MotivationalPhrase])
async def get_phrases():
    phrases = await db.motivational_phrases.find().to_list(1000)
    return [MotivationalPhrase(**p) for p in phrases]

@api_router.get("/phrases/random", response_model=MotivationalPhrase)
async def get_random_phrase():
    """Get a random motivational phrase"""
    phrases = await db.motivational_phrases.find().to_list(1000)
    if not phrases:
        # Return default phrase if none exist
        return MotivationalPhrase(
            text="La motivación sirve para empezar algo, la disciplina para llevarlo a cabo"
        )
    import random
    return MotivationalPhrase(**random.choice(phrases))

@api_router.delete("/phrases/{phrase_id}")
async def delete_phrase(phrase_id: str):
    result = await db.motivational_phrases.delete_one({"id": phrase_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Phrase not found")
    return {"status": "deleted"}

# ========== HISTORICAL DATA ==========
@api_router.get("/historical/{pillar_id}/{field_id}")
async def get_historical_data(pillar_id: str, field_id: str):
    """Get historical data for a specific field"""
    weeklies = await db.weeklies.find({"completed": True}).sort("week_start", 1).to_list(1000)
    
    data_points = []
    for weekly in weeklies:
        for review in weekly.get("pillar_reviews", []):
            if review["pillar_id"] == pillar_id:
                for fv in review.get("field_values", []):
                    if fv["field_id"] == field_id and not fv.get("is_draft", False):
                        data_points.append({
                            "date": weekly["week_start"],
                            "value": fv["value"],
                            "weekly_id": weekly["id"]
                        })
    
    return {"data": data_points}

@api_router.get("/historical/fields/all")
async def get_all_historical_fields():
    """Get all unique fields that have existed across all weeklies"""
    pillars = await db.pillars.find().to_list(1000)
    weeklies = await db.weeklies.find().to_list(1000)
    
    # Create a map of all unique field IDs with their info
    all_fields = {}
    
    for pillar in pillars:
        for field in pillar.get("fields", []):
            if field["type"] == "number":  # Only numeric fields for charts
                all_fields[field["id"]] = {
                    "field_id": field["id"],
                    "field_name": field["name"],
                    "pillar_id": pillar["id"],
                    "pillar_name": pillar["name"],
                    "pillar_color": pillar["color"],
                    "unit": field.get("unit"),
                    "still_exists": True
                }
    
    # Check weeklies for fields that no longer exist in current pillars
    for weekly in weeklies:
        for review in weekly.get("pillar_reviews", []):
            pillar_id = review["pillar_id"]
            pillar = next((p for p in pillars if p["id"] == pillar_id), None)
            
            for fv in review.get("field_values", []):
                field_id = fv["field_id"]
                
                if field_id not in all_fields:
                    # This field existed in the past but not anymore
                    # Try to get field info from the pillar's old structure
                    field_name = f"Campo eliminado ({field_id[:8]})"
                    
                    if pillar:
                        # Check if we can find old field data
                        field_name = f"Campo eliminado de {pillar['name']}"
                    
                    all_fields[field_id] = {
                        "field_id": field_id,
                        "field_name": field_name,
                        "pillar_id": pillar_id,
                        "pillar_name": pillar.get("name", "Desconocido") if pillar else "Desconocido",
                        "pillar_color": pillar.get("color", "#888888") if pillar else "#888888",
                        "unit": None,
                        "still_exists": False
                    }
    
    return {"fields": list(all_fields.values())}


# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
