from __future__ import annotations
import csv
import io
import math
import os
import re
import hashlib
import secrets
import smtplib
from email.message import EmailMessage
from datetime import timedelta
from datetime import datetime, timezone
from pathlib import Path
from statistics import fmean
from typing import Literal, Optional
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .auth import (
    authenticate_admin, create_admin, create_session, get_admin_from_token, revoke_session,
    authenticate_user, create_user, create_user_session, get_user_from_token, revoke_user_session,
)
# Always load backend/.env regardless of the directory from which uvicorn is started.
load_dotenv(Path(__file__).with_name(".env"))
app = FastAPI(
    title="FaultVision AI Backend",
    version="1.2.0",
    description="API for FaultVision AI condition-data fault detection.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def initialize_mongodb():
    """Create the application's MongoDB collections/indexes on first backend start."""
    try:
        from .auth import admin_collection, session_collection, user_collection, user_session_collection
        from .mongodb import analysis_collection, dataset_collection, settings_collection, get_database
        admin_collection().create_index("email", unique=True)
        session_collection().create_index("token", unique=True)
        session_collection().create_index("expiresAt", expireAfterSeconds=0)
        user_collection().create_index("email", unique=True)
        user_session_collection().create_index("token", unique=True)
        user_session_collection().create_index("expiresAt", expireAfterSeconds=0)
        analysis_collection().create_index("createdAt")
        dataset_collection().create_index("createdAt")
        get_database()["email_verification_codes"].create_index("expiresAt", expireAfterSeconds=0)
        settings_collection().replace_one(
            {"_id":"fault_thresholds"},
            {"_id":"fault_thresholds","thresholds":THRESHOLDS,"updatedAt":datetime.now(timezone.utc),"updatedBy":"system-default"},
            upsert=True,
        )
    except Exception as exc:
        # Keep the API process startable so /docs and /health remain available;
        # data/auth operations will return a clear MongoDB error when invoked.
        print(f"FaultVision MongoDB initialization warning: {exc}")
class SensorRow(BaseModel):
    timestamp: str = "unknown"
    temperature: float
    vibration: float
    current: float
    pressure: float = 0.0
    rpm: float = 0.0
class FaultResult(BaseModel):
    label: str
    faultCount: int = Field(ge=0)
    severity: Literal["Normal", "Low", "Medium", "High", "Critical"]
    confidence: float = Field(ge=0, le=99)
    reason: str
    action: str
    datasetMode: Optional[str] = None
    datasetSummary: Optional[dict] = None
class SensorAnalysisRequest(BaseModel):
    rows: list[SensorRow] = Field(min_length=1)
class MLPredictionRequest(BaseModel):
    temperature: float = Field(ge=-100, le=1000)
    vibration: float = Field(ge=0, le=10000)
    pressure: float = Field(ge=-1000, le=100000)
class LLMExplainRequest(BaseModel):
    analysis_id: Optional[str] = Field(default=None, max_length=200)
    detected_issue: str = Field(min_length=1, max_length=500)
    severity: str = Field(default="unknown", max_length=50)
    confidence: Optional[float] = Field(default=None, ge=0, le=100)
    reason: str = Field(default="", max_length=2000)
    action: str = Field(default="", max_length=2000)
    sensor_readings: dict = Field(default_factory=dict)
    ml_results: dict = Field(default_factory=dict)
    user_question: str = Field(
        default="Explain this fault and recommend maintenance steps.",
        max_length=1500,
    )


class AdminSignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
class AdminSigninRequest(BaseModel):
    email: str
    password: str
class EmailOtpRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    purpose: Literal["user", "admin"]
class EmailOtpVerifyRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    purpose: Literal["user", "admin"]
    otp: str = Field(min_length=6, max_length=6)
class UserSignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
class UserSigninRequest(BaseModel):
    email: str
    password: str
class AdminSettings(BaseModel):
    temperature_warning: float = Field(ge=0, le=500)
    temperature_critical: float = Field(ge=0, le=500)
    vibration_warning: float = Field(ge=0, le=1000)
    vibration_critical: float = Field(ge=0, le=1000)
    current_warning: float = Field(ge=0, le=10000)
    current_critical: float = Field(ge=0, le=10000)
def _bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication is required.")
    return authorization.split(" ", 1)[1].strip()
def require_user(authorization: Optional[str] = Header(default=None)) -> dict:
    token = _bearer_token(authorization)
    user = get_user_from_token(token)
    if user:
        return user
    admin = get_admin_from_token(token)
    if admin:
        return admin
    raise HTTPException(status_code=401, detail="Your session is invalid or expired. Please sign in again.")
def require_admin(authorization: Optional[str] = Header(default=None)) -> dict:
    token = _bearer_token(authorization)
    admin = get_admin_from_token(token)
    if not admin:
        raise HTTPException(status_code=401, detail="Your administrator session is invalid or expired. Please sign in again.")
    return admin
# Common real-world variations. Unknown extra columns are intentionally ignored.
ALIASES = {
    "time": "timestamp",
    "date": "timestamp",
    "datetime": "timestamp",
    "date_time": "timestamp",
    "time_stamp": "timestamp",
    "temp": "temperature",
    "temp_c": "temperature",
    "temperature_c": "temperature",
    "temperature_celsius": "temperature",
    "vibration_rms": "vibration",
    "vibration_mm_s": "vibration",
    "vibration_mms": "vibration",
    "vibration_mms2": "vibration",
    "temp_celsius": "temperature",
    "temperature_deg_c": "temperature",
    "temperature_degc": "temperature",
    "current_amps": "current",
    "motor_current": "current",
    "pressure_kpa": "pressure",
    "rpm_value": "rpm",
    "motor_speed_rpm": "rpm",
    "rotational_speed_rpm": "rpm",
    "vibration_mm_s": "vibration",
    "vibration_mms": "vibration",
    "current_a": "current",
    "current_amp": "current",
    "current_amps": "current",
    "pressure_bar": "pressure",
    "pressure_barg": "pressure",
    "speed": "rpm",
    "motor_rpm": "rpm",
    "rotational_speed": "rpm",
}
REQUIRED = {"temperature", "vibration", "current"}
# These are the transparent baseline limits used by this prototype. They are not
# claimed to be universal machine-specific safety limits.
THRESHOLDS = {
    "temperature": {"warning": 70.0, "critical": 90.0},
    "vibration": {"warning": 3.5, "critical": 6.5},
    "current": {"warning": 11.0, "critical": 14.0},
}
def _get_thresholds() -> dict:
    """Load admin-configured thresholds; safely fall back to defaults."""
    try:
        from .mongodb import settings_collection
        doc = settings_collection().find_one({"_id": "fault_thresholds"})
        if doc and isinstance(doc.get("thresholds"), dict):
            return doc["thresholds"]
    except Exception:
        pass
    return THRESHOLDS
def _severity_rank(value: str) -> int:
    return {"Normal": 0, "Low": 1, "Medium": 2, "High": 3, "Critical": 4}[value]
def analyze_sensor_data(rows: list[SensorRow]) -> FaultResult:
    """Transparent multi-signal threshold baseline.
    Temperature, vibration and current have configured warning/critical limits.
    Pressure and RPM are validated and stored, but are not assigned universal
    fault limits because those limits are machine/model dependent.
    """
    if not rows:
        raise ValueError("At least one sensor row is required.")
    thresholds = _get_thresholds()
    metrics = {
        "temperature": [r.temperature for r in rows],
        "vibration": [r.vibration for r in rows],
        "current": [r.current for r in rows],
    }
    evidence: dict[str, dict[str, int]] = {}
    for name, values in metrics.items():
        warning = float(thresholds[name]["warning"])
        critical = float(thresholds[name]["critical"])
        evidence[name] = {
            "warning": sum(v >= warning for v in values),
            "critical": sum(v >= critical for v in values),
        }
    # A metric gets a score from the number of affected records. Critical
    # breaches carry more weight than early-warning breaches.
    scores = {
        name: data["critical"] * 2 + max(0, data["warning"] - data["critical"])
        for name, data in evidence.items()
    }
    total_score = sum(scores.values())
    max_score = max(scores.values()) if scores else 0
    avg_temp = fmean(r.temperature for r in rows)
    avg_vibration = fmean(r.vibration for r in rows)
    avg_current = fmean(r.current for r in rows)
    max_temp = max(r.temperature for r in rows)
    max_vibration = max(r.vibration for r in rows)
    max_current = max(r.current for r in rows)
    active = [name for name, score in scores.items() if score > 0]
    critical_metrics = [name for name, data in evidence.items() if data["critical"] > 0]
    if not active:
        return FaultResult(
            label="Normal Operation",
            faultCount=0,
            severity="Normal",
            confidence=96,
            reason=(
                f"All {len(rows)} records are below the configured warning thresholds. "
                f"Average temperature {avg_temp:.1f}°C, vibration {avg_vibration:.1f} mm/s, "
                f"current {avg_current:.1f} A. Pressure and RPM were validated but are "
                "not assigned universal fault limits in this prototype."
            ),
            action="Continue normal monitoring and scheduled preventive maintenance.",
        )
    # Primary fault is the strongest signal; tied signals are reported together.
    strongest = max_score
    primary = [name for name, score in scores.items() if score == strongest]
    labels = {
        "temperature": "Overheating / Thermal Fault",
        "vibration": "Bearing / Excessive Vibration Fault",
        "current": "Electrical / Overcurrent Fault",
    }
    short = {
        "temperature": "Thermal",
        "vibration": "Vibration",
        "current": "Electrical",
    }
    if len(primary) == 1:
        label = labels[primary[0]]
    else:
        label = "Combined " + " + ".join(short[name] for name in primary) + " Fault"
    if critical_metrics:
        severity = "Critical"
    elif any(evidence[m]["warning"] >= max(1, math.ceil(len(rows) * 0.5)) for m in active):
        severity = "High"
    else:
        severity = "Medium"
    # This is a heuristic confidence, not a statistical probability. It increases
    # with the proportion and severity of observed threshold breaches.
    coverage = min(1.0, total_score / max(1, len(rows) * 2))
    confidence = min(95, 60 + round(35 * coverage))
    count = max(evidence[m]["critical"] for m in active) if critical_metrics else max(evidence[m]["warning"] for m in active)
    details = []
    if evidence["temperature"]["warning"]:
        details.append(
            f"temperature warning/critical records: {evidence['temperature']['warning']}/{evidence['temperature']['critical']}"
        )
    if evidence["vibration"]["warning"]:
        details.append(
            f"vibration warning/critical records: {evidence['vibration']['warning']}/{evidence['vibration']['critical']}"
        )
    if evidence["current"]["warning"]:
        details.append(
            f"current warning/critical records: {evidence['current']['warning']}/{evidence['current']['critical']}"
        )
    reason = (
        f"Detected {', '.join(short[m].lower() for m in active)} threshold breaches across "
        f"{len(rows)} records. Maximum temperature {max_temp:.1f}°C, vibration "
        f"{max_vibration:.1f} mm/s and current {max_current:.1f} A. "
        + "; ".join(details)
        + "."
    )
    actions = {
        "temperature": "inspect cooling, lubrication and thermal load",
        "vibration": "inspect bearings, alignment, lubrication and mounting",
        "current": "inspect motor windings, supply voltage, load and connections",
    }
    action_parts = [actions[m] for m in primary]
    action = " and ".join(action_parts).capitalize() + "."
    if severity == "Critical":
        action = "Stop or derate the machine and " + action[0].lower() + action[1:]
    else:
        action = "Inspect the machine and " + action[0].lower() + action[1:]
    return FaultResult(
        label=label,
        faultCount=count,
        severity=severity,
        confidence=confidence,
        reason=reason,
        action=action,
    )
def _normalize_header(value: str) -> str:
    key = value.strip().lower().replace("\ufeff", "")
    key = key.replace("°", "deg")
    key = key.replace("/", "_").replace("-", "_")
    key = "_".join(key.split())
    key = key.replace("(", "_").replace(")", "")
    key = "_".join(part for part in key.split("_") if part)
    compact = key.replace("_", "")
    direct = ALIASES.get(key)
    if direct:
        return direct
    if compact in {"temp","tempc","tempdegc","temperaturec","temperaturedegc","temperaturecelsius","motortemperature","bearingtemperature","thermal","temperaturevalue","tempvalue"} or compact.startswith(("temperaturedeg", "temperature", "motortemp", "bearingtemp")):
        return "temperature"
    if compact in {"vibration","vibrationrms","vibrationmms","vibrationmms2","vibrationmms","vibrationvalue","vib","vibrms","accelerationrms","bearingvibration"} or compact.startswith(("vibration", "vibr", "bearingvib")):
        return "vibration"
    if compact in {"current","currenta","currentamp","currentamps","motorcurrent","currentvalue","amps","amperage","motoramps"} or compact.startswith(("current", "motorcurrent", "amperage")):
        return "current"
    if compact in {"pressure","pressurebar","pressurebarg","pressurekpa","pressurevalue"} or compact.startswith("pressure"):
        return "pressure"
    if compact in {"rpm","speed","motorrpm","motorspeed","motorspeedrpm","rotationalspeed","rotationalspeedrpm"} or compact.endswith("rpm"):
        return "rpm"
    if compact in {"time","date","datetime","timestamp","datetimestamp"}:
        return "timestamp"
    return key
def _detect_dialect(text: str) -> csv.Dialect:
    sample = text[:8192]
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        return csv.excel
def _parse_number(raw_value: object, name: str, line_number: int, delimiter: str = ",") -> float:
    if raw_value is None or str(raw_value).strip() == "":
        raise ValueError(f"empty {name}")
    value = str(raw_value).strip()
    # Semicolon/tab/pipe CSV files commonly use comma as the decimal separator.
    if delimiter != "," and value.count(",") == 1 and "." not in value:
        value = value.replace(",", ".")
    else:
        value = value.replace(",", "")
    # Accept ordinary decimal values and reject NaN/Infinity.
    try:
        number = float(value)
    except ValueError as exc:
        raise ValueError(f"invalid {name} value '{value}'") from exc
    if not math.isfinite(number):
        raise ValueError(f"invalid {name} value '{value}'")
    return number
def _is_missing_numeric(value: object) -> bool:
    return value is None or str(value).strip().lower() in {"", "na", "n/a", "nan", "null", "none", "missing", "--", "-"}
def _median(values: list[float]) -> float:
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2
def parse_csv(text: str) -> list[SensorRow]:
    text = text.lstrip("\ufeff").strip()
    if not text:
        raise ValueError("The CSV file is empty.")
    dialect = _detect_dialect(text)
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    if not reader.fieldnames:
        raise ValueError("The dataset needs a header row.")
    normalized_fields: dict[str, str] = {}
    for raw in reader.fieldnames:
        normalized = _normalize_header(raw)
        if normalized:
            normalized_fields.setdefault(normalized, raw)
    missing = sorted(REQUIRED - set(normalized_fields))
    if missing:
        raise ValueError("Missing required sensor columns: " + ", ".join(missing) + ".")
    delimiter = getattr(dialect, "delimiter", ",")
    staged: list[dict] = []
    for line_number, raw in enumerate(reader, start=2):
        if not raw or not any(str(v or "").strip() for v in raw.values()):
            continue
        values: dict[str, Optional[float]] = {}
        for name in ("temperature", "vibration", "current", "pressure", "rpm"):
            source_key = normalized_fields.get(name)
            # Pressure and RPM are optional columns; absent columns are neutral defaults.
            if source_key is None:
                values[name] = 0.0 if name in {"pressure", "rpm"} else None
                continue
            raw_value = raw.get(source_key)
            if _is_missing_numeric(raw_value):
                values[name] = None
                continue
            try:
                values[name] = _parse_number(raw_value, name, line_number, delimiter)
            except ValueError:
                # Mixed exports often contain strings such as "unknown", "error",
                # or sensor status text in otherwise numeric columns. Treat those
                # cells as missing; the deterministic median imputation below fills them.
                values[name] = None
        timestamp_key = normalized_fields.get("timestamp")
        timestamp = (str(raw.get(timestamp_key, "")).strip() if timestamp_key else "") or f"row-{line_number}"
        staged.append({"timestamp": timestamp, "values": values, "line": line_number})
    if not staged:
        raise ValueError("The dataset needs at least one non-empty data row.")
    # Fill isolated blank/NA sensor cells with that column's median. This avoids
    # rejecting otherwise usable real-world exports while keeping imputation deterministic.
    for name in ("temperature", "vibration", "current", "pressure", "rpm"):
        present = [r["values"][name] for r in staged if r["values"][name] is not None]
        if not present:
            if name in REQUIRED:
                raise ValueError(f"Required sensor column '{name}' has no numeric values to analyze.")
            fill_value = 0.0
        else:
            fill_value = _median(present)
        for row in staged:
            if row["values"][name] is None:
                row["values"][name] = fill_value
    rows = [SensorRow(timestamp=row["timestamp"], **row["values"]) for row in staged]
    return rows
def _persist_analysis(
    result: FaultResult,
    rows: list[SensorRow],
    filename: Optional[str] = None,
) -> str:
    """Persist the normalized dataset and its analysis in MongoDB."""
    try:
        from .mongodb import analysis_collection, dataset_collection
    except ImportError:
        from mongodb import analysis_collection, dataset_collection
    now = datetime.now(timezone.utc)
    dataset_doc = {
        "filename": filename or "api-request",
        "createdAt": now,
        "rowCount": len(rows),
        "rows": [row.model_dump() for row in rows],
    }
    dataset_result = dataset_collection().insert_one(dataset_doc)
    analysis_result = analysis_collection().insert_one(
        {
            "createdAt": now,
            "datasetId": dataset_result.inserted_id,
            "filename": filename or "api-request",
            "rowCount": len(rows),
            "result": result.model_dump(),
        }
    )
    return str(analysis_result.inserted_id)
def _friendly_database_error(exc: Exception, action: str) -> str:
    message = str(exc).lower()
    if "bad auth" in message or "authentication failed" in message or "atlaserror" in message:
        return f"{action} could not be completed: MongoDB Atlas rejected the database credentials. Check the Database Access username/password in backend/.env; this is not the website login password."
    if "serverselectiontimeout" in message or "dns query name does not exist" in message or "name or service not known" in message:
        return f"{action} could not be completed: MongoDB host could not be reached. Check the cluster hostname and Atlas Network Access IP allowlist."
    return f"{action} could not be completed because the database is unavailable. Check backend/.env and the backend terminal for details."
def _normalize_email(email: str) -> str:
    clean = email.strip().lower()
    if len(clean) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", clean):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    return clean
def _otp_collection():
    from .mongodb import get_database
    return get_database()["email_verification_codes"]
def _send_email_otp(email: str, purpose: str) -> None:
    smtp_user = os.getenv("SMTP_USERNAME", "").strip()
    smtp_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()
    smtp_from = os.getenv("SMTP_FROM_EMAIL", smtp_user).strip()
    if not smtp_user or not smtp_password or not smtp_from:
        raise HTTPException(status_code=503, detail="Email OTP is not configured. Add SMTP_USERNAME, SMTP_APP_PASSWORD, and SMTP_FROM_EMAIL to backend/.env using a Gmail App Password.")
    now = datetime.now(timezone.utc)
    collection = _otp_collection()
    previous = collection.find_one({"email": email, "purpose": purpose})
    if previous:
        sent_at = previous.get("sentAt", now)
        if sent_at.tzinfo is None:
            sent_at = sent_at.replace(tzinfo=timezone.utc)
        if (now - sent_at).total_seconds() < 60:
            raise HTTPException(status_code=429, detail="Please wait 60 seconds before requesting another OTP.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    message = EmailMessage()
    message["Subject"] = "Your FaultVision AI verification code"
    message["From"] = smtp_from
    message["To"] = email
    message.set_content(f"Your FaultVision AI email verification code is {code}.\n\nIt expires in 10 minutes. If you did not request this code, you can ignore this email.")
    try:
        with smtplib.SMTP(os.getenv("SMTP_HOST", "smtp.gmail.com"), int(os.getenv("SMTP_PORT", "587")), timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_password)
            server.send_message(message)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Could not send the verification email. Check Gmail App Password and SMTP settings in backend/.env.") from exc
    collection.replace_one(
        {"email": email, "purpose": purpose},
        {"email": email, "purpose": purpose, "otpHash": hashlib.sha256(code.encode()).hexdigest(),
         "sentAt": now, "expiresAt": now + timedelta(minutes=10), "verifiedAt": None, "attempts": 0},
        upsert=True,
    )
def _require_verified_email(email: str, purpose: str) -> None:
    clean = _normalize_email(email)
    now = datetime.now(timezone.utc)
    doc = _otp_collection().find_one({"email": clean, "purpose": purpose, "verifiedAt": {"$ne": None}, "expiresAt": {"$gt": now}})
    verified_at = doc.get("verifiedAt") if doc else None
    if verified_at and verified_at.tzinfo is None:
        verified_at = verified_at.replace(tzinfo=timezone.utc)
    if not doc or not verified_at or (now - verified_at).total_seconds() > 900:
        raise HTTPException(status_code=400, detail="Verify your email with the OTP sent to your inbox before creating the account.")
def _consume_verified_email(email: str, purpose: str) -> None:
    _otp_collection().delete_one({"email": _normalize_email(email), "purpose": purpose})

@app.post("/api/auth/send-otp")
def send_email_otp(request: EmailOtpRequest):
    email = _normalize_email(request.email)
    try:
        _send_email_otp(email, request.purpose)
        return {"message": "Verification code sent. Check your inbox and spam folder."}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Email OTP request")) from exc

@app.post("/api/auth/verify-otp")
def verify_email_otp(request: EmailOtpVerifyRequest):
    email = _normalize_email(request.email)
    try:
        collection = _otp_collection()
        now = datetime.now(timezone.utc)
        doc = collection.find_one({"email": email, "purpose": request.purpose, "expiresAt": {"$gt": now}})
        if not doc:
            raise HTTPException(status_code=400, detail="OTP expired or not requested. Request a new code.")
        if int(doc.get("attempts", 0)) >= 5:
            collection.delete_one({"_id": doc["_id"]})
            raise HTTPException(status_code=429, detail="Too many incorrect OTP attempts. Request a new code.")
        supplied = hashlib.sha256(request.otp.encode()).hexdigest()
        if not secrets.compare_digest(supplied, doc.get("otpHash", "")):
            collection.update_one({"_id": doc["_id"]}, {"$inc": {"attempts": 1}})
            raise HTTPException(status_code=400, detail="Incorrect verification code.")
        collection.update_one({"_id": doc["_id"]}, {"$set": {"verifiedAt": now}})
        return {"message": "Email verified successfully."}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Email verification")) from exc

@app.post("/api/auth/signup")
def user_signup(request: UserSignupRequest):
    email = _normalize_email(request.email)
    try:
        user = create_user(request.name, email, request.password)
        return {"message": "Account created successfully. You can now sign in.", "user": user}
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Account creation")) from exc

@app.post("/api/auth/signin")
def user_signin(request: UserSigninRequest):
    try:
        user = authenticate_user(request.email, request.password)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        return {"access_token": create_user_session(user), "token_type": "bearer", "user": user}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Sign-in")) from exc

@app.post("/api/auth/signout")
def user_signout(authorization: Optional[str] = Header(default=None)):
    token = _bearer_token(authorization)
    revoke_user_session(token)
    revoke_session(token)
    return {"message": "Signed out successfully."}

@app.get("/api/auth/me")
def auth_me(authorization: Optional[str] = Header(default=None)):
    return require_user(authorization)

@app.post("/api/auth/admin/signup")
def admin_signup(request: AdminSignupRequest):
    email = _normalize_email(request.email)
    try:
        from .auth import admin_collection
        if admin_collection().count_documents({}) > 0:
            raise HTTPException(status_code=403, detail="Administrator signup is closed because an administrator already exists. Sign in with the existing administrator account.")
        _require_verified_email(email, "admin")
        admin = create_admin(request.name, email, request.password)
        _consume_verified_email(email, "admin")
        return {"message": "Administrator account created. You can now sign in.", "admin": admin}
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Administrator signup")) from exc

@app.post("/api/auth/admin/signin")
def admin_signin(request: AdminSigninRequest):
    try:
        admin = authenticate_admin(request.email, request.password)
        if not admin:
            raise HTTPException(status_code=401, detail="Invalid administrator email or password.")
        return {"access_token": create_session(admin), "token_type": "bearer", "admin": admin}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "Administrator sign-in")) from exc

@app.post("/api/auth/admin/signout")
def admin_signout(authorization: Optional[str] = Header(default=None), admin: dict = Depends(require_admin)):
    token = authorization.split(" ", 1)[1].strip()
    revoke_session(token)
    return {"message": "Signed out successfully."}

@app.get("/api/auth/admin/me")
def admin_me(admin: dict = Depends(require_admin)):
    return admin

@app.get("/api/admin/users")
def admin_users(admin: dict = Depends(require_admin)):
    from .auth import admin_collection, user_collection
    admins = list(admin_collection().find({}, {"_id": 0, "passwordHash": 0}))
    regular = list(user_collection().find({}, {"_id": 0, "passwordHash": 0}))
    users = admins + regular
    for user in users:
        for key in ("createdAt", "updatedAt"):
            if key in user and hasattr(user[key], "isoformat"):
                user[key] = user[key].isoformat()
    return {"count": len(users), "users": users}

@app.get("/api/admin/analyses")
def admin_analyses(limit: int = 50, admin: dict = Depends(require_admin)):
    from .mongodb import analysis_collection
    limit = max(1, min(limit, 200))
    records = list(analysis_collection().find({}).sort("createdAt", -1).limit(limit))
    for item in records:
        item["id"] = str(item.pop("_id"))
        item.pop("datasetId", None)
        if hasattr(item.get("createdAt"), "isoformat"):
            item["createdAt"] = item["createdAt"].isoformat()
    return {"count": len(records), "records": records}

@app.get("/api/admin/settings")
def admin_settings(admin: dict = Depends(require_admin)):
    return {"thresholds": _get_thresholds()}

@app.put("/api/admin/settings")
def update_admin_settings(settings: AdminSettings, admin: dict = Depends(require_admin)):
    if settings.temperature_critical <= settings.temperature_warning or settings.vibration_critical <= settings.vibration_warning or settings.current_critical <= settings.current_warning:
        raise HTTPException(status_code=400, detail="Each critical threshold must be greater than its warning threshold.")
    updated = {
        "temperature": {"warning": settings.temperature_warning, "critical": settings.temperature_critical},
        "vibration": {"warning": settings.vibration_warning, "critical": settings.vibration_critical},
        "current": {"warning": settings.current_warning, "critical": settings.current_critical},
    }
    from .mongodb import settings_collection
    settings_collection().replace_one({"_id": "fault_thresholds"}, {"_id": "fault_thresholds", "thresholds": updated, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}, upsert=True)
    THRESHOLDS.update(updated)
    return {"message": "Fault-detection thresholds updated and saved to MongoDB.", "thresholds": updated}

@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "faultvision-ai-backend"}

@app.get("/api/health/database")
def database_health() -> dict[str, str]:
    try:
        from .mongodb import get_client
        get_client().admin.command("ping")
        return {"status": "ok", "database": "connected"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_friendly_database_error(exc, "MongoDB health check")) from exc

@app.post("/api/analyze", response_model=FaultResult)
def analyze(request: SensorAnalysisRequest) -> FaultResult:
    try:
        result = analyze_sensor_data(request.rows)
        _persist_analysis(result, request.rows)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Analysis succeeded but MongoDB storage failed: {exc}",
        ) from exc
def _records_to_csv_text(records: list[dict]) -> str:
    if not records:
        raise ValueError("The dataset contains no data rows.")
    headers: list[str] = []
    for record in records:
        if isinstance(record, dict):
            for key in record:
                if str(key) not in headers:
                    headers.append(str(key))
    if not headers:
        raise ValueError("JSON dataset must contain objects with named columns.")
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=headers, extrasaction="ignore")
    writer.writeheader()
    for record in records:
        writer.writerow({str(k): ("" if v is None else v) for k, v in record.items()})
    return output.getvalue()
def parse_dataset_upload(filename: str, raw: bytes) -> list[SensorRow]:
    suffix = Path(filename).suffix.lower()
    if suffix in {".csv", ".txt", ".tsv"}:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("utf-8", errors="replace")
        return parse_csv(text)
    if suffix == ".json":
        import json
        try:
            payload = json.loads(raw.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("Invalid JSON file. Use a JSON array of row objects or an object containing 'data'/'rows'.") from exc
        if isinstance(payload, dict):
            payload = payload.get("data", payload.get("rows", payload.get("records", payload)))
        if isinstance(payload, dict):
            payload = [payload]
        if not isinstance(payload, list) or not all(isinstance(item, dict) for item in payload):
            raise ValueError("JSON must contain an array of row objects, or an object with a data/rows array.")
        return parse_csv(_records_to_csv_text(payload))
    if suffix == ".xlsx":
        try:
            from openpyxl import load_workbook
            workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            sheet = workbook.active
            iterator = sheet.iter_rows(values_only=True)
            headers = next(iterator, None)
            if not headers:
                raise ValueError("The Excel worksheet is empty.")
            names = [str(value).strip() if value is not None else "" for value in headers]
            records = []
            for values in iterator:
                if not any(value is not None and str(value).strip() for value in values):
                    continue
                records.append({names[i] or f"column_{i+1}": values[i] if i < len(values) else None for i in range(len(names))})
            workbook.close()
            return parse_csv(_records_to_csv_text(records))
        except ImportError as exc:
            raise ValueError("Excel support is unavailable. Install openpyxl with: pip install openpyxl") from exc
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("Could not read this Excel workbook. Save it as a valid .xlsx file and try again.") from exc
    raise ValueError("Unsupported file type. Upload CSV, TXT, TSV, JSON, or XLSX. Images/PDF charts must first be converted to tabular data for accurate sensor analysis.")

def _profile_tabular_dataset(filename: str, raw: bytes) -> dict:
    """Profile a tabular upload that does not contain the required sensor schema."""
    suffix = Path(filename).suffix.lower()
    if suffix in {".csv", ".txt", ".tsv"}:
        text = raw.decode("utf-8-sig", errors="replace")
    elif suffix == ".json":
        import json
        payload = json.loads(raw.decode("utf-8-sig"))
        if isinstance(payload, dict):
            payload = payload.get("data", payload.get("rows", payload.get("records", payload)))
        if isinstance(payload, dict):
            payload = [payload]
        if not isinstance(payload, list) or not all(isinstance(item, dict) for item in payload):
            raise ValueError("This JSON file is not a table of named records.")
        text = _records_to_csv_text(payload)
    elif suffix == ".xlsx":
        from openpyxl import load_workbook
        workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        sheet = workbook.active
        values = list(sheet.iter_rows(values_only=True))
        workbook.close()
        if not values:
            raise ValueError("The spreadsheet has no rows to profile.")
        headers = [str(v).strip() if v is not None else f"column_{i+1}" for i, v in enumerate(values[0])]
        records = [
            {headers[i]: row[i] if i < len(row) else None for i in range(len(headers))}
            for row in values[1:] if any(v is not None for v in row)
        ]
        text = _records_to_csv_text(records)
    else:
        raise ValueError("Unsupported file type. Upload CSV, TXT, TSV, JSON or XLSX.")
    if not text.strip():
        raise ValueError("The uploaded table is empty.")
    reader = csv.DictReader(io.StringIO(text), dialect=_detect_dialect(text))
    if not reader.fieldnames:
        raise ValueError("The uploaded table needs a header row.")
    records = [row for row in reader if row and any(str(v or "").strip() for v in row.values())]
    if not records:
        raise ValueError("The uploaded table has no data rows.")
    numeric = {}
    for field in reader.fieldnames:
        values = []
        for row in records:
            raw_value = str(row.get(field) or "").strip()
            try:
                value = float(raw_value.replace(",", ""))
                if raw_value and math.isfinite(value):
                    values.append(value)
            except (TypeError, ValueError):
                continue
        if values:
            numeric[field] = {
                "numeric_count": len(values),
                "min": round(min(values), 4),
                "mean": round(fmean(values), 4),
                "max": round(max(values), 4),
            }
    return {
        "label": "Dataset Profile Only",
        "faultCount": 0,
        "severity": "Normal",
        "confidence": 0,
        "reason": f"Loaded {len(records)} rows and {len(reader.fieldnames)} columns from {filename}. Recognized sensor signals are missing, so no machine-fault diagnosis has been inferred.",
        "action": "Map columns to machine temperature, vibration and current, or upload a sensor export containing those signals, to run fault detection.",
        "datasetMode": "profile_only",
        "datasetSummary": {
            "filename": filename, "rowCount": len(records),
            "columnCount": len(reader.fieldnames), "columns": list(reader.fieldnames),
            "numericColumns": numeric,
        },
        "rows": [], "rowCount": len(records), "sourceFile": filename,
    }


@app.post("/api/analyze-csv")
async def analyze_csv(file: UploadFile = File(...)) -> dict:
    if not file.filename:
        raise HTTPException(status_code=400, detail="The uploaded file has no filename.")
    try:
        raw = await file.read()
        if not raw:
            raise ValueError("The uploaded dataset is empty.")
        try:
            rows = parse_dataset_upload(file.filename, raw)
        except ValueError as exc:
            if "Missing required sensor columns" in str(exc) or "no numeric values to analyze" in str(exc):
                return _profile_tabular_dataset(file.filename, raw)
            raise
        result = analyze_sensor_data(rows)
        _persist_analysis(result, rows, file.filename)
        return {**result.model_dump(), "datasetMode": "sensor_analysis", "rows": [row.model_dump() for row in rows], "rowCount": len(rows), "sourceFile": file.filename}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Analysis or MongoDB storage failed: {exc}") from exc

@app.get("/api/ml/metrics")
def ml_metrics() -> dict:
    """Return offline evaluation metrics for the five trained baseline models."""
    try:
        from .ml_models import get_training_metrics
        return get_training_metrics()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"ML metrics are unavailable: {exc}") from exc

@app.post("/api/ml/predict")
def ml_predict(request: MLPredictionRequest) -> dict:
    """Run the five trained models against one sensor reading. Labels remain 0/1/2."""
    try:
        from .ml_models import predict_with_all_models
        return predict_with_all_models({
            "Temperature (°C)": request.temperature,
            "Vibration (mm/s)": request.vibration,
            "Pressure (bar)": request.pressure,
        })
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"ML prediction is unavailable: {exc}") from exc

@app.post("/api/llm/explain")
async def explain_fault(request: LLMExplainRequest, user: dict = Depends(require_user)) -> dict:
    """Generate an evidence-grounded explanation using cloud LLM with local fallback."""
    from .llm_service import generate_explanation

    payload = request.model_dump()
    try:
        result = await generate_explanation(payload)
    except Exception as exc:
        # Avoid returning provider details, configuration values, or secrets to clients.
        raise HTTPException(
            status_code=503,
            detail="Cloud and local LLM are unavailable. Check backend LLM configuration and provider status.",
        ) from exc

    saved_id = None
    try:
        from .mongodb import get_database
        document = {
            **payload,
            "answer": result["answer"],
            "provider": result["provider"],
            "model": result["model"],
            "userEmail": user.get("email"),
            "createdAt": datetime.now(timezone.utc),
        }
        saved = get_database()["llm_explanations"].insert_one(document)
        saved_id = str(saved.inserted_id)
    except Exception as exc:
        # The generated answer remains useful even if history storage is temporarily down.
        print(f"FaultVision LLM history storage warning: {type(exc).__name__}")

    return {
        "answer": result["answer"],
        "provider": result["provider"],
        "model": result["model"],
        "saved_id": saved_id,
        "history_saved": saved_id is not None,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
