import os, json, uuid, sqlite3, fitz, docx, httpx, asyncio, tempfile, shutil, csv, io, zipfile, re, struct
from datetime import datetime
from typing import Optional, Dict, Any, List
from contextlib import contextmanager
from fastapi import FastAPI, HTTPException, UploadFile, File, WebSocket, WebSocketDisconnect, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from fpdf import FPDF

app = FastAPI(title="AI Recruiter Copilot", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "gemma4:31b-cloud")
DB_PATH = os.path.join(os.path.dirname(__file__), "recruiter.db")
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
AUDIO_DIR = os.path.join(UPLOAD_DIR, "audio")
for d in ["jds", "resumes", "audio"]:
    os.makedirs(os.path.join(UPLOAD_DIR, d), exist_ok=True)

MAX_CONCURRENT_AI = 3
ai_semaphore = asyncio.Semaphore(MAX_CONCURRENT_AI)

@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()

def init_db():
    with get_db() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, company TEXT,
            plan TEXT DEFAULT 'starter', dark_mode INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS job_descriptions (
            id TEXT PRIMARY KEY, user_id TEXT, title TEXT, raw_text TEXT, structured_data TEXT,
            file_url TEXT, created_at TEXT DEFAULT (datetime('now')), is_active INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS resumes (
            id TEXT PRIMARY KEY, user_id TEXT, candidate_name TEXT, raw_text TEXT, structured_data TEXT,
            file_url TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS interview_sessions (
            id TEXT PRIMARY KEY, user_id TEXT, jd_id TEXT, resume_id TEXT, status TEXT DEFAULT 'active',
            pipeline_status TEXT DEFAULT 'new', started_at TEXT DEFAULT (datetime('now')), ended_at TEXT,
            transcript TEXT DEFAULT '', duration_mins INTEGER DEFAULT 0, jd_coverage TEXT DEFAULT '{}',
            match_score TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS candidate_evaluations (
            id TEXT PRIMARY KEY, session_id TEXT UNIQUE, match_data TEXT, scores TEXT,
            bluff_analysis TEXT, report TEXT, recommendation TEXT, confidence_score INTEGER,
            created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS custom_questions (
            id TEXT PRIMARY KEY, user_id TEXT, jd_id TEXT, category TEXT, question TEXT,
            keywords TEXT, expected_answer TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS audio_chunks (
            id TEXT PRIMARY KEY, session_id TEXT, file_url TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS candidate_match_scores (
            id TEXT PRIMARY KEY, jd_id TEXT, resume_id TEXT, match_data TEXT,
            overall_match_pct INTEGER DEFAULT 0, skill_match_pct INTEGER DEFAULT 0,
            experience_match_pct INTEGER DEFAULT 0, domain_match_pct INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
            UNIQUE(jd_id, resume_id));
        CREATE TABLE IF NOT EXISTS ai_interview_sessions (
            id TEXT PRIMARY KEY, jd_id TEXT, resume_id TEXT, candidate_name TEXT,
            jd_title TEXT, status TEXT DEFAULT 'in_progress', session_data TEXT DEFAULT '{}',
            created_at TEXT DEFAULT (datetime('now')));
        """)
        try:
            conn.execute("ALTER TABLE interview_sessions ADD COLUMN match_score TEXT DEFAULT ''")
        except Exception:
            pass
        conn.commit()
init_db()

async def call_ollama(prompt: str, system: str = "", model: str = OLLAMA_MODEL, retries: int = 2) -> str:
    async with ai_semaphore:
        for attempt in range(retries):
            try:
                async with httpx.AsyncClient(timeout=120.0) as client:
                    resp = await client.post(f"{OLLAMA_BASE_URL}/api/generate", json={"model": model, "prompt": prompt, "stream": False, "system": system or None})
                    resp.raise_for_status()
                    result = resp.json().get("response", "")
                    if result.strip():
                        return result
                    if attempt < retries - 1:
                        await asyncio.sleep(1)
            except httpx.HTTPStatusError as e:
                print(f"Ollama HTTP error (attempt {attempt+1}/{retries}): {e}")
                if attempt < retries - 1:
                    await asyncio.sleep(2)
            except Exception as e:
                print(f"Ollama error (attempt {attempt+1}/{retries}): {e}")
                if attempt < retries - 1:
                    await asyncio.sleep(2)
        return ""

def extract_text_from_file(file_path: str) -> str:
    ext = os.path.splitext(file_path)[1].lower()
    if ext == ".docx":
        return "\n".join([para.text for para in docx.Document(file_path).paragraphs])
    doc = fitz.open(file_path)
    text = "\n".join([page.get_text() for page in doc])
    doc.close()
    return text

def save_upload(file: UploadFile, subfolder: str, record_id: str) -> str:
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in [".pdf", ".docx", ".webm", ".wav", ".mp3"]:
        ext = ".pdf"
    fp = os.path.join(UPLOAD_DIR, subfolder, f"{record_id}{ext}")
    with open(fp, "wb") as f:
        shutil.copyfileobj(file.file, f)
    return fp

def row_to_dict(row):
    return dict(row) if row else None

def rows_to_list(rows):
    return [dict(r) for r in rows]

def parse_json(response: str):
    try:
        s = response.strip()
        if "```" in s:
            parts = s.split("```")
            for part in parts[1:]:
                clean = part.strip()
                if clean.startswith("json"):
                    clean = clean[4:]
                clean = clean.strip()
                if clean.startswith("{") or clean.startswith("["):
                    s = clean
                    break
        if not (s.startswith("{") or s.startswith("[")):
            start_brace = min((s.find(c) for c in ["{", "["] if c in s), default=-1)
            if start_brace >= 0:
                s = s[start_brace:]
            else:
                return None
        return json.loads(s)
    except (json.JSONDecodeError, ValueError):
        return None

class UserLogin(BaseModel): email: str; name: str; company: Optional[str] = None
class JDParseInput(BaseModel): text: str
class ResumeParseInput(BaseModel): text: str
class MatchInput(BaseModel): jd_text: str; resume_text: str
class QuestionInput(BaseModel): jd_text: str; resume_text: str; difficulty: str = "mid"
class SessionStartInput(BaseModel): jd_id: str; resume_id: str
class TranscriptInput(BaseModel): text: str
class ScoringInput(BaseModel): session_id: str
class BluffInput(BaseModel): session_id: str
class ReportInput(BaseModel): session_id: str
class PipelineInput(BaseModel): session_id: str; status: str
class CustomQuestionInput(BaseModel): jd_id: str; category: str; question: str; keywords: List[str] = []; expected_answer: str = ""
class MatchSaveInput(BaseModel): jd_id: str; resume_id: str; match_data: Dict
class CompareInput(BaseModel): session_ids: List[str]
class AIRespondInput(BaseModel): response_text: str
class AIStartInput(BaseModel): jd_id: str; resume_id: str
class TTSInput(BaseModel): text: str; voice: str = "default"

# ──── Auth ────
@app.get("/api/v1/health")
async def health():
    return {"status": "ok", "time": datetime.now().isoformat(), "version": "0.0.0"}

@app.post("/api/v1/auth/login")
async def login(body: UserLogin):
    uid = str(uuid.uuid4())
    with get_db() as conn:
        try:
            conn.execute("INSERT INTO users (id, email, name, company) VALUES (?,?,?,?)", (uid, body.email, body.name, body.company))
            conn.commit()
        except sqlite3.IntegrityError:
            uid = conn.execute("SELECT id FROM users WHERE email=?", (body.email,)).fetchone()["id"]
    return {"user_id": uid, "token": f"tok_{uid[:8]}"}

@app.get("/api/v1/auth/me")
async def get_me(user_id: str = "default"):
    with get_db() as conn:
        return row_to_dict(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()) or {}

@app.post("/api/v1/auth/darkmode")
async def toggle_dark(user_id: str = Query("default"), dark: int = Query(0)):
    with get_db() as conn:
        conn.execute("UPDATE users SET dark_mode=? WHERE id=?", (dark, user_id))
        conn.commit()
    return {"dark_mode": dark}

# ──── JD ────
@app.post("/api/v1/jd/upload")
async def upload_jd(file: UploadFile = File(...)):
    if not file.filename.lower().endswith((".pdf", ".docx")):
        raise HTTPException(400, "Only PDF/DOCX supported")
    jd_id = str(uuid.uuid4())
    path = save_upload(file, "jds", jd_id)
    text = extract_text_from_file(path)
    with get_db() as conn:
        conn.execute("INSERT INTO job_descriptions (id, title, raw_text, file_url) VALUES (?,?,?,?)", (jd_id, file.filename, text, path))
        conn.commit()
    return {"id": jd_id, "title": file.filename, "raw_text": text[:500] + "..."}

@app.post("/api/v1/jd/parse")
async def parse_jd(body: JDParseInput):
    r = await call_ollama(f"""Extract structured data from this job description.
Return JSON: {{"job_title":"","must_have_skills":[],"nice_to_have_skills":[],"required_experience_years":0,
"domain":"","certifications":[],"location":"","key_responsibilities":[],"skill_weightage":{{"skill":0_to_10}}}}
JD: {body.text}""", "You are a recruitment data extractor. Return valid JSON only.")
    return parse_json(r) or {"job_title": "Parsed Job", "must_have_skills": [], "nice_to_have_skills": [], "required_experience_years": 0, "domain": "", "certifications": [], "location": "", "key_responsibilities": [], "skill_weightage": {}}

@app.get("/api/v1/jd")
async def list_jds(archived: bool = False):
    with get_db() as conn:
        if archived:
            rows = conn.execute("SELECT * FROM job_descriptions WHERE is_active!=1 ORDER BY created_at DESC").fetchall()
        else:
            rows = conn.execute("SELECT * FROM job_descriptions WHERE is_active=1 ORDER BY created_at DESC").fetchall()
        return rows_to_list(rows)

@app.get("/api/v1/jd/{jd_id}")
async def get_jd(jd_id: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM job_descriptions WHERE id=?", (jd_id,)).fetchone()
    if not r:
        raise HTTPException(404, "JD not found")
    return row_to_dict(r)

@app.delete("/api/v1/jd/{jd_id}")
async def delete_jd(jd_id: str):
    with get_db() as conn:
        conn.execute("UPDATE job_descriptions SET is_active=0 WHERE id=?", (jd_id,))
        conn.commit()
    return {"status": "archived"}

@app.post("/api/v1/jd/{jd_id}/restore")
async def restore_jd(jd_id: str):
    with get_db() as conn:
        conn.execute("UPDATE job_descriptions SET is_active=1 WHERE id=?", (jd_id,))
        conn.commit()
    return {"status": "restored"}

# ──── Resume ────
@app.post("/api/v1/resume/upload")
async def upload_resume(file: UploadFile = File(...)):
    if not file.filename.lower().endswith((".pdf", ".docx")):
        raise HTTPException(400, "Only PDF/DOCX supported")
    rid = str(uuid.uuid4())
    path = save_upload(file, "resumes", rid)
    text = extract_text_from_file(path)
    with get_db() as conn:
        conn.execute("INSERT INTO resumes (id, candidate_name, raw_text, file_url) VALUES (?,?,?,?)", (rid, file.filename, text, path))
        conn.commit()
    return {"id": rid, "candidate_name": file.filename, "raw_text": text[:500] + "..."}

@app.post("/api/v1/resume/batch-upload")
async def batch_upload_resumes(files: List[UploadFile] = File(...)):
    results = []
    for file in files:
        if file.filename.lower().endswith((".pdf", ".docx")):
            try:
                rid = str(uuid.uuid4())
                path = save_upload(file, "resumes", rid)
                text = extract_text_from_file(path)
                with get_db() as conn:
                    conn.execute("INSERT INTO resumes (id, candidate_name, raw_text, file_url) VALUES (?,?,?,?)", (rid, file.filename, text, path))
                    conn.commit()
                results.append({"id": rid, "candidate_name": file.filename, "status": "ok"})
            except Exception as e:
                results.append({"candidate_name": file.filename, "status": "error", "error": str(e)})
    return {"results": results}

@app.post("/api/v1/resume/parse")
async def parse_resume(body: ResumeParseInput):
    CURRENT_YEAR = datetime.now().year
    r = await call_ollama(f"""Current year is {CURRENT_YEAR}. Today's date is {datetime.now().strftime('%B %Y')}.
Extract from this resume as JSON. Use the current date to calculate experience durations accurately.
For example, if resume says "Jan 2022 - Present", that is {CURRENT_YEAR - 2022} years. If "2019 - 2023", that is 4 years.
{{"candidate_name":"","total_experience_years":0,"relevant_experience_years":0,
"technical_skills":[{{"skill":"","years":0}}],"certifications":[],"education":[],
"domain_experience":[],"notable_projects":[{{"name":"","tech_used":[],"role":""}}],
"work_history":[{{"company":"","role":"","start_date":"","end_date":"","duration_years":0}}]}}
Resume: {body.text}""", f"You are a resume parser. Current year is {CURRENT_YEAR}. Calculate experience durations accurately using today's date. Return valid JSON only.")
    return parse_json(r) or {"candidate_name": "Candidate", "technical_skills": []}

@app.get("/api/v1/resume")
async def list_resumes():
    with get_db() as conn:
        return rows_to_list(conn.execute("SELECT * FROM resumes ORDER BY created_at DESC").fetchall())

# ──── Matching ────
@app.post("/api/v1/match")
async def match_jd_resume(body: MatchInput):
    CURRENT_YEAR = datetime.now().year
    r = await call_ollama(f"""Current year is {CURRENT_YEAR}. Today's date is {datetime.now().strftime('%B %Y')}.
Compare JD and Resume. Calculate experience durations using {CURRENT_YEAR} as the current year.
Return JSON:
{{"overall_match_pct":0,"skill_match_pct":0,"experience_match_pct":0,"domain_match_pct":0,
"strengths":[],"missing_skills":[],"potential_concerns":[],"recommended_probe_areas":[]}}
JD: {body.jd_text}
Resume: {body.resume_text}""", f"You are a senior technical recruiter. Current year is {CURRENT_YEAR}. Evaluate match accurately. Return valid JSON only.")
    result = parse_json(r) or {"overall_match_pct": 0}
    return result

@app.post("/api/v1/match/save")
async def save_match_score(body: MatchSaveInput):
    jd_id, resume_id, match_data = body.jd_id, body.resume_id, body.match_data
    with get_db() as conn:
        conn.execute("""INSERT INTO candidate_match_scores (id, jd_id, resume_id, match_data, overall_match_pct, skill_match_pct, experience_match_pct, domain_match_pct, updated_at)
            VALUES (?,?,?,?,?,?,?,?,datetime('now'))
            ON CONFLICT(jd_id, resume_id) DO UPDATE SET match_data=excluded.match_data, overall_match_pct=excluded.overall_match_pct,
            skill_match_pct=excluded.skill_match_pct, experience_match_pct=excluded.experience_match_pct,
            domain_match_pct=excluded.domain_match_pct, updated_at=datetime('now')""",
            (str(uuid.uuid4()), jd_id, resume_id, json.dumps(match_data),
             match_data.get("overall_match_pct", 0), match_data.get("skill_match_pct", 0),
             match_data.get("experience_match_pct", 0), match_data.get("domain_match_pct", 0)))
        conn.commit()
    return {"status": "saved"}

@app.get("/api/v1/match/saved")
async def get_saved_match(jd_id: str = Query(...), resume_id: str = Query(...)):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM candidate_match_scores WHERE jd_id=? AND resume_id=?", (jd_id, resume_id)).fetchone()
    if not r:
        return {"found": False}
    d = dict(r)
    d["match_data"] = json.loads(d["match_data"]) if d.get("match_data") else {}
    d["found"] = True
    return d

@app.get("/api/v1/match/saved/all")
async def get_all_saved_matches():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM candidate_match_scores ORDER BY updated_at DESC").fetchall()
    result = []
    for r in rows:
        d = dict(r)
        d["match_data"] = json.loads(d["match_data"]) if d.get("match_data") else {}
        result.append(d)
    return result

# ──── Questions ────
LEVEL_MAP = {"junior": "basic/fundamental", "mid": "intermediate/moderate", "senior": "advanced/complex/expert"}

@app.post("/api/v1/questions/generate")
async def generate_questions(body: QuestionInput):
    level = LEVEL_MAP.get(body.difficulty, "intermediate/moderate")
    r = await call_ollama(f"""Generate {level} interview questions with detailed ideal answers.

For each question, provide a comprehensive expected_answer (3-5 sentences) that covers:
- What a strong candidate should mention based on the JD requirements
- Specific skills, technologies, or experiences from the JD/resume they should reference
- Red flags or gaps that indicate lack of knowledge

Each question: {{"question":"","keywords":["kw1","kw2"],"expected_answer":"3-5 sentence ideal answer based on JD and resume"}}

Return JSON: {{"technical_deep_dive":[...],"resume_validation":[...],"bluff_detection":[...],"behavioral":[...]}}
3 questions per category (12 total).

JD: {body.jd_text}
Resume: {body.resume_text}""",
    "You are a senior technical interviewer. Generate questions with detailed ideal answers tailored to the specific JD requirements and candidate resume. Valid JSON only.")
    return parse_json(r) or {"technical_deep_dive": [], "resume_validation": [], "bluff_detection": [], "behavioral": []}

# ──── Custom Questions ────
@app.post("/api/v1/questions/custom")
async def add_custom_question(body: CustomQuestionInput):
    qid = str(uuid.uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO custom_questions (id, jd_id, category, question, keywords, expected_answer) VALUES (?,?,?,?,?,?)",
                     (qid, body.jd_id, body.category, body.question, json.dumps(body.keywords), body.expected_answer))
        conn.commit()
    return {"id": qid, "status": "ok"}

@app.get("/api/v1/questions/custom/{jd_id}")
async def get_custom_questions(jd_id: str):
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM custom_questions WHERE jd_id=? ORDER BY created_at", (jd_id,)).fetchall()
    result = []
    for r in rows:
        d = dict(r)
        d["keywords"] = json.loads(d.get("keywords", "[]"))
        result.append(d)
    return result

# ──── Sessions ────
@app.post("/api/v1/session/start")
async def start_session(body: SessionStartInput):
    sid = str(uuid.uuid4())
    match_score_json = ""
    with get_db() as conn:
        ms = conn.execute("SELECT match_data FROM candidate_match_scores WHERE jd_id=? AND resume_id=?", (body.jd_id, body.resume_id)).fetchone()
        if ms:
            match_score_json = ms["match_data"]
        conn.execute("INSERT INTO interview_sessions (id, jd_id, resume_id, status, match_score) VALUES (?,?,?,?,?)", (sid, body.jd_id, body.resume_id, "active", match_score_json))
        conn.commit()
    return {"session_id": sid, "status": "active"}

@app.post("/api/v1/session/{sid}/transcript")
async def add_transcript(sid: str, body: TranscriptInput):
    with get_db() as conn:
        r = conn.execute("SELECT transcript FROM interview_sessions WHERE id=?", (sid,)).fetchone()
        if not r:
            raise HTTPException(404, "Session not found")
        existing = r["transcript"] or ""
        conn.execute("UPDATE interview_sessions SET transcript=? WHERE id=?", ((existing + "\n\n" + body.text).strip(), sid))
        conn.commit()
    return {"status": "ok"}

@app.get("/api/v1/session/{sid}")
async def get_session(sid: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (sid,)).fetchone()
    if not r:
        raise HTTPException(404, "Session not found")
    return row_to_dict(r)

@app.post("/api/v1/session/{sid}/end")
async def end_session(sid: str):
    with get_db() as conn:
        r = conn.execute("SELECT transcript FROM interview_sessions WHERE id=?", (sid,)).fetchone()
        dur = len((r["transcript"] or "").split()) // 100 if r else 0
        conn.execute("UPDATE interview_sessions SET status='completed', ended_at=datetime('now'), duration_mins=? WHERE id=?", (dur, sid))
        conn.commit()
    return {"status": "completed", "duration_mins": dur}

@app.post("/api/v1/session/{sid}/pipeline")
async def update_pipeline(sid: str, body: PipelineInput):
    valid = ["new", "screening", "shortlisted", "rejected", "hired"]
    if body.status not in valid:
        raise HTTPException(400, f"Invalid status. Valid: {valid}")
    with get_db() as conn:
        conn.execute("UPDATE interview_sessions SET pipeline_status=? WHERE id=?", (body.status, sid))
        conn.commit()
    return {"status": body.status}

@app.get("/api/v1/sessions")
async def list_sessions():
    with get_db() as conn:
        rows = conn.execute("""
            SELECT es.*, r.candidate_name, jd.title as jd_title
            FROM interview_sessions es
            LEFT JOIN resumes r ON es.resume_id = r.id
            LEFT JOIN job_descriptions jd ON es.jd_id = jd.id
            ORDER BY es.started_at DESC
        """).fetchall()
    return rows_to_list(rows)

# ──── Audio Storage ────
@app.post("/api/v1/session/{sid}/audio")
async def store_audio(sid: str, audio: UploadFile = File(...)):
    aid = str(uuid.uuid4())
    fp = save_upload(audio, "audio", aid)
    with get_db() as conn:
        conn.execute("INSERT INTO audio_chunks (id, session_id, file_url) VALUES (?,?,?)", (aid, sid, fp))
        conn.commit()
    return {"id": aid, "url": fp}

@app.get("/api/v1/session/{sid}/audio")
async def get_audio(sid: str):
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM audio_chunks WHERE session_id=? ORDER BY created_at", (sid,)).fetchall()
    return rows_to_list(rows)

# ──── WebSocket ────
@app.websocket("/ws/session/{sid}/stream")
async def ws_stream(websocket: WebSocket, sid: str):
    await websocket.accept()
    all_keywords = []
    try:
        while True:
            data = json.loads(await websocket.receive_text())
            chunk = data.get("text", "")
            kws = data.get("keywords", [])
            resume_text = data.get("resume_text", "")
            if kws:
                all_keywords.extend(kws)
            matched = [kw for kw in all_keywords if kw.lower() in chunk.lower()]

            prompt = f"""Current year is 2026. Candidate just said: "{chunk}"
Resume claims: {resume_text[:1500] if resume_text else "N/A"}
Return JSON: {{"follow_up_question":"","vagueness_flag":false,"reason":"",
"bluff_flag":false,"bluff_detail":"","numerical_inconsistency":"","follow_up_on_answer":""}}"""
            r = await call_ollama(prompt, "Real-time interview assistant. Detect vagueness, numerical inconsistencies (use 2026 as current year), and suggest follow-ups.")
            sug = parse_json(r) or {"follow_up_question": r, "vagueness_flag": False, "reason": "", "bluff_flag": False, "bluff_detail": "", "numerical_inconsistency": "", "follow_up_on_answer": ""}
            sug["matched_keywords"] = matched
            await websocket.send_json({"type": "suggestion", "data": sug})
    except WebSocketDisconnect:
        pass

# ──── STT ────
def _detect_cuda():
    try:
        import ctranslate2
        ctranslate2.get_supported_compute_types("cuda")
        return True
    except Exception:
        return False

try:
    from faster_whisper import WhisperModel
    _has_cuda = _detect_cuda()
    _whisper_device = "cuda" if _has_cuda else "cpu"
    _whisper_compute = "float16" if _has_cuda else "int8"
    print(f"Loading faster-whisper medium model on {_whisper_device.upper()}...")
    whisper_model = WhisperModel("medium", device=_whisper_device, compute_type=_whisper_compute)
    print(f"Whisper medium loaded on {_whisper_device.upper()} successfully.")
except ImportError:
    print("faster-whisper not installed. STT will be unavailable.")
    whisper_model = None
except Exception as e:
    print(f"Whisper GPU load failed: {e}. Falling back to CPU...")
    try:
        from faster_whisper import WhisperModel
        whisper_model = WhisperModel("medium", device="cpu", compute_type="int8")
        print("Whisper medium loaded on CPU (fallback).")
    except Exception as e2:
        print(f"Whisper fallback also failed: {e2}")
        whisper_model = None

@app.post("/api/v1/stt/transcribe")
async def transcribe_audio(audio: UploadFile = File(...)):
    ext = os.path.splitext(audio.filename)[1].lower() or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        shutil.copyfileobj(audio.file, tmp)
        p = tmp.name
    text = ""
    try:
        if whisper_model:
            segments, info = whisper_model.transcribe(p, beam_size=5, vad_filter=True)
            text = " ".join([segment.text for segment in segments]).strip()
        else:
            print("whisper_model is not loaded.")
    except Exception as e:
        print(f"STT Exception: {e}")
    finally:
        if os.path.exists(p):
            os.remove(p)
    return {"text": text}

# ──── TTS (Kokoro / edge-tts) ────
TTS_AVAILABLE = None
tts_pipeline = None

try:
    from kokoro import KPipeline
    import numpy as np
    import soundfile as sf
    tts_pipeline = KPipeline(lang_code='a')
    TTS_AVAILABLE = 'kokoro'
    print("[TTS] Kokoro loaded successfully")
except Exception as e:
    print(f"[TTS] Kokoro unavailable ({e}), trying edge-tts...")
    try:
        import edge_tts
        TTS_AVAILABLE = 'edge'
        print("[TTS] edge-tts loaded successfully")
    except Exception as e2:
        print(f"[TTS] No TTS available: {e2}")

@app.post("/api/v1/tts/synthesize")
async def synthesize_tts(body: TTSInput):
    if not TTS_AVAILABLE:
        return JSONResponse({"error": "TTS not available"}, status_code=503)
    text = body.text.strip()[:2000]
    voice = body.voice
    if not text:
        raise HTTPException(400, "No text provided")
    if TTS_AVAILABLE == 'kokoro' and tts_pipeline:
        audio_chunks = []
        for i, (gtext, gaudio, gtokens) in enumerate(tts_pipeline(text, voice='af_heart')):
            audio_chunks.append(gaudio)
        if not audio_chunks:
            raise HTTPException(500, "TTS synthesis failed")
        full_audio = np.concatenate(audio_chunks) if len(audio_chunks) > 1 else audio_chunks[0]
        buf = io.BytesIO()
        sf.write(buf, full_audio, 24000, format='WAV')
        buf.seek(0)
        return StreamingResponse(buf, media_type="audio/wav", headers={"X-Text-Length": str(len(text))})
    elif TTS_AVAILABLE == 'edge':
        voice_map = {"default": "en-US-AriaNeural", "male": "en-US-GuyNeural", "female": "en-US-JennyNeural"}
        v = voice_map.get(voice, "en-US-AriaNeural")
        communicate = edge_tts.Communicate(text, v)
        buf = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                buf.write(chunk["data"])
        buf.seek(0)
        return StreamingResponse(buf, media_type="audio/mp3", headers={"X-Text-Length": str(len(text))})
    return JSONResponse({"error": "TTS not available"}, status_code=503)

@app.get("/api/v1/tts/status")
async def tts_status():
    return {"available": TTS_AVAILABLE is not None, "engine": TTS_AVAILABLE}

# ──── Video Signaling (WebRTC) ────
video_rooms: Dict[str, List[Dict]] = {}

@app.websocket("/ws/video/{room_id}")
async def video_signaling(websocket: WebSocket, room_id: str):
    await websocket.accept()
    peer_id = str(uuid.uuid4())[:8]
    if room_id not in video_rooms:
        video_rooms[room_id] = []
    room = video_rooms[room_id]
    room.append({"ws": websocket, "peer_id": peer_id})
    await websocket.send_json({"type": "joined", "peer_id": peer_id, "peers": [p["peer_id"] for p in room if p["peer_id"] != peer_id]})
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "offer":
                target = data.get("target")
                for p in room:
                    if p["peer_id"] == target:
                        await p["ws"].send_json({"type": "offer", "offer": data["offer"], "from": peer_id})
                        break
            elif msg_type == "answer":
                target = data.get("target")
                for p in room:
                    if p["peer_id"] == target:
                        await p["ws"].send_json({"type": "answer", "answer": data["answer"], "from": peer_id})
                        break
            elif msg_type == "ice_candidate":
                target = data.get("target")
                for p in room:
                    if p["peer_id"] == target:
                        await p["ws"].send_json({"type": "ice_candidate", "candidate": data["candidate"], "from": peer_id})
                        break
    except WebSocketDisconnect:
        pass
    finally:
        room[:] = [p for p in room if p["peer_id"] != peer_id]
        for p in room:
            try:
                await p["ws"].send_json({"type": "peer_left", "peer_id": peer_id})
            except Exception:
                pass
        if not room and room_id in video_rooms:
            del video_rooms[room_id]

# ──── AI Interview (Kokoro-powered) ────
INTERVIEW_STATUS_KEYWORDS = {
    "technical_deep_dive": ["python", "javascript", "react", "api", "database", "system design", "architecture", "algorithm", "data structure", "coding", "framework", "library", "testing", "deployment", "performance", "scalability", "security"],
    "resume_validation": ["experience", "project", "role", "responsibility", "achievement", "contribution", "timeline", "team size", "technology stack", "result", "outcome"],
    "bluff_detection": ["expert", "proficient", "advanced", "extensive", "deep understanding", "hands-on", "lead", "architected", "built from scratch"],
    "behavioral": ["teamwork", "conflict", "leadership", "challenge", "failure", "success", "goal", "mentor", "collaboration", "communication", "deadline", "pressure"],
}

def get_interview_summary(transcript: str, questions_asked: list) -> str:
    if not transcript:
        return "No interview data yet."
    lines = transcript.strip().split("\n")
    q_count = len(questions_asked)
    q_snippets = [qa.get("question", "")[:30] for qa in questions_asked if isinstance(qa, dict)]
    response_count = len([l for l in lines if l.strip() and not any(q in l for q in q_snippets)])
    return f"Questions asked: {q_count} | Responses: {response_count} | Total lines: {len(lines)}"

@app.post("/api/v1/ai-interview/start")
async def ai_start_interview(body: AIStartInput):
    with get_db() as conn:
        jd = conn.execute("SELECT raw_text, title, structured_data FROM job_descriptions WHERE id=?", (body.jd_id,)).fetchone()
        re = conn.execute("SELECT raw_text, candidate_name, structured_data FROM resumes WHERE id=?", (body.resume_id,)).fetchone()
    if not jd or not re:
        raise HTTPException(404, "JD or Resume not found")
    jt = jd["raw_text"][:3000]
    rt = re["raw_text"][:3000]
    cn = re["candidate_name"]
    jtle = jd["title"]

    system_p = "You are a professional technical interviewer. Generate the FIRST interview question based on the JD and candidate's resume."
    prompt = f"""JD: {jt[:2000]}
Resume: {rt[:2000]}
Generate the first interview question. It should be a strong opening question that assesses both technical fit and experience.
Return JSON format:
{{"question":"Your question here","category":"technical_deep_dive|resume_validation|bluff_detection|behavioral",
"expected_answer":"What a strong candidate should mention in their answer",
"follow_up_hint":"What to probe if they answer well",
"keywords":["kw1","kw2","kw3"]}}"""
    r = await call_ollama(prompt, system_p)
    result = parse_json(r) or {"question": "Tell me about your experience with the key technologies in this role.", "category": "behavioral", "expected_answer": "", "follow_up_hint": "", "keywords": []}

    sid = str(uuid.uuid4())
    ai_session = {
        "id": sid, "jd_id": body.jd_id, "resume_id": body.resume_id,
        "candidate_name": cn, "jd_title": jtle,
        "status": "in_progress", "jd_text": jt, "resume_text": rt,
        "questions_asked": [result],
        "responses": [],
        "analysis": [],
        "transcript": f"Q: {result.get('question', '')}",
        "categories_covered": [result.get("category", "behavioral")],
        "current_category": result.get("category", "behavioral"),
        "question_count": 1, "max_questions": 12,
    }
    with get_db() as conn:
        conn.execute("""INSERT INTO ai_interview_sessions
            (id, jd_id, resume_id, candidate_name, jd_title, status, session_data)
            VALUES (?,?,?,?,?,?,?)""",
            (sid, body.jd_id, body.resume_id, cn, jtle, "in_progress", json.dumps(ai_session, default=str)))
        conn.commit()
    return {"session_id": sid, "question": result["question"], "category": result["category"], "question_number": 1, "total_questions": 12, "candidate_name": cn, "jd_title": jtle}

@app.post("/api/v1/ai-interview/{session_id}/respond")
async def ai_respond(session_id: str, body: AIRespondInput):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM ai_interview_sessions WHERE id=?", (session_id,)).fetchone()
    if not row:
        raise HTTPException(404, "AI interview session not found")
    session = json.loads(row["session_data"])
    if session["status"] != "in_progress":
        raise HTTPException(400, "Interview already completed")

    response_text = body.response_text
    session["responses"].append(response_text)
    last_q_text = last_question.get("question", "") if last_question else ""
    session["transcript"] += f"\nQ: {last_q_text}\nCandidate: {response_text}"

    last_question = session["questions_asked"][-1] if session["questions_asked"] else {}
    system_p = "You are a professional technical interviewer analyzing a candidate's response."
    jt = session.get("jd_text", "")[:2000]
    rt = session.get("resume_text", "")[:2000]
    prompt = f"""JD Context: {jt}
Resume: {rt}
Question asked: {last_question.get('question', 'N/A')}
Expected answer hints: {last_question.get('expected_answer', '')}
Candidate response: "{response_text}"

Analyze this response thoroughly. Return JSON:
{{"quality_score":0-10,"relevance_score":0-10,"depth_score":0-10,
"strengths":["point1","point2"],
"weaknesses":["point1","point2"],
"missing_key_points":["point1","point2"],
"bluff_indicators":["suspicious_claim1"] or [],
"overall_assessment":"Brief assessment of response quality",
"response_type":"strong|average|weak|vague",
"probe_further":["specific_follow_up_question"] or [],
"keywords_mentioned":["kw1","kw2"],
"suggested_score_adjustment":"up|down|neutral"}}"""
    r = await call_ollama(prompt, system_p)
    analysis = parse_json(r) or {"quality_score": 5, "overall_assessment": "Response analyzed.", "keywords_mentioned": [], "response_type": "average", "probe_further": []}
    session["analysis"].append(analysis)

    categories = ["technical_deep_dive", "resume_validation", "bluff_detection", "behavioral"]
    covered = session.get("categories_covered", [])
    if isinstance(covered, set):
        covered = list(covered)
    last_cat = last_question.get("category", "behavioral")
    if last_cat not in covered:
        covered.append(last_cat)
    session["categories_covered"] = covered

    if session["question_count"] >= session["max_questions"] and len(covered) >= 2:
        session["status"] = "completed"
        end_prompt = f"""Interview completed. Generate a final summary.
Questions asked: {len(session['questions_asked'])}, Responses: {len(session['responses'])}
Transcript summary: {session['transcript'][:2000]}
Analysis summary: {json.dumps(session['analysis'])}
Return JSON: {{"final_assessment":"Comprehensive summary of candidate performance",
"overall_score":0-100,"strengths":[],"areas_for_improvement":[],
"recommendation":"Strongly Recommend|Recommend|Borderline|Do Not Recommend",
"key_observations":[],"confidence":0-100}}"""
        final_r = await call_ollama(end_prompt, "Senior technical recruiter generating final evaluation.")
        final_analysis = parse_json(final_r) or {"final_assessment": "Interview completed.", "overall_score": 70, "recommendation": "Recommend", "confidence": 70}
        session["final_analysis"] = final_analysis
        with get_db() as conn:
            conn.execute("UPDATE ai_interview_sessions SET status='completed', session_data=? WHERE id=?", (json.dumps(session, default=str), session_id))
            conn.commit()
        return {
            "status": "completed",
            "analysis": analysis,
            "final_analysis": final_analysis,
            "question_number": session["question_count"],
            "total_questions": session["max_questions"],
            "next_question": None,
        }

    session["question_count"] += 1

    next_system_p = "You are a professional technical interviewer. Generate the NEXT interview question based on the conversation so far."
    next_prompt = f"""JD: {jt}
Resume: {rt}
Conversation history: {session['transcript'][:3000]}
Last question category: {last_question.get('category', 'behavioral')}
Candidate response quality: {analysis.get('response_type', 'average')}
Missing/weak areas to probe: {json.dumps(analysis.get('probe_further', []))}
Categories already covered: {covered}
All categories: {categories}
Generate the next question. Vary categories - prefer categories not yet covered.
If the candidate gave a weak answer, probe deeper on the same topic.
If they gave a strong answer, move to a new category.
Return JSON: {{"question":"Next question","category":"technical_deep_dive|resume_validation|bluff_detection|behavioral",
"expected_answer":"What a strong candidate should mention",
"follow_up_hint":"Optional follow-up direction",
"keywords":["kw1","kw2","kw3"],
"rationale":"Why this question builds on previous answer"}}"""
    next_r = await call_ollama(next_prompt, next_system_p)
    next_question = parse_json(next_r) or {"question": "Can you elaborate more on your experience in this area?", "category": "technical_deep_dive", "expected_answer": "", "keywords": []}
    session["questions_asked"].append(next_question)
    session["current_category"] = next_question.get("category", "behavioral")
    new_cat = next_question.get("category", "behavioral")
    if new_cat not in session["categories_covered"]:
        session["categories_covered"].append(new_cat)

    with get_db() as conn:
        conn.execute("UPDATE ai_interview_sessions SET session_data=? WHERE id=?", (json.dumps(session, default=str), session_id))
        conn.commit()

    return {
        "status": "in_progress",
        "analysis": analysis,
        "final_analysis": None,
        "question_number": session["question_count"],
        "total_questions": session["max_questions"],
        "next_question": next_question["question"],
        "next_category": next_question.get("category", "behavioral"),
        "expected_answer": next_question.get("expected_answer", ""),
        "keywords": next_question.get("keywords", []),
        "rationale": next_question.get("rationale", ""),
    }

@app.get("/api/v1/ai-interview/{session_id}")
async def get_ai_interview(session_id: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM ai_interview_sessions WHERE id=?", (session_id,)).fetchone()
    if not row:
        raise HTTPException(404, "AI interview session not found")
    d = dict(row)
    session_data = json.loads(d["session_data"]) if d.get("session_data") else {}
    return {
        "id": d["id"],
        "candidate_name": d["candidate_name"],
        "jd_title": d["jd_title"],
        "status": d["status"],
        "questions_asked": session_data.get("questions_asked", []),
        "responses": session_data.get("responses", []),
        "analysis": session_data.get("analysis", []),
        "final_analysis": session_data.get("final_analysis"),
        "question_count": session_data.get("question_count", 0),
        "total_questions": session_data.get("max_questions", 12),
        "transcript": session_data.get("transcript", ""),
        "categories_covered": session_data.get("categories_covered", []),
    }

@app.post("/api/v1/ai-interview/{session_id}/end")
async def end_ai_interview(session_id: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM ai_interview_sessions WHERE id=?", (session_id,)).fetchone()
    if not row:
        raise HTTPException(404, "AI interview session not found")
    session = json.loads(row["session_data"])
    session["status"] = "completed"

    end_prompt = f"""Interview terminated early. Generate summary based on available data.
Questions asked: {len(session.get('questions_asked', []))}, Responses: {len(session.get('responses', []))}
Transcript: {(session.get('transcript', '') or '')[:2000]}
Return JSON: {{"final_assessment":"Summary based on partial interview",
"overall_score":0-100,"strengths":[],"areas_for_improvement":[],
"recommendation":"Strongly Recommend|Recommend|Borderline|Do Not Recommend",
"key_observations":[],"confidence":0-100}}"""
    final_r = await call_ollama(end_prompt, "Senior recruiter. Be fair with partial data.")
    final_analysis = parse_json(final_r) or {"final_assessment": "Interview ended early.", "overall_score": 50, "recommendation": "Borderline", "confidence": 50}
    session["final_analysis"] = final_analysis

    with get_db() as conn:
        conn.execute("UPDATE ai_interview_sessions SET status='completed', session_data=? WHERE id=?", (json.dumps(session, default=str), session_id))
        conn.commit()
    return {"status": "completed", "final_analysis": final_analysis}

@app.get("/api/v1/ai-interview/sessions")
async def list_ai_interviews():
    with get_db() as conn:
        rows = conn.execute("SELECT id, candidate_name, jd_title, status, created_at FROM ai_interview_sessions ORDER BY created_at DESC").fetchall()
    return rows_to_list(rows)

# ──── Scoring ────
@app.post("/api/v1/scoring/calculate")
async def calculate_scores(body: ScoringInput):
    with get_db() as conn:
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (body.session_id,)).fetchone()
        if not s:
            raise HTTPException(404, "Session not found")
        jd = conn.execute("SELECT raw_text FROM job_descriptions WHERE id=?", (s["jd_id"],)).fetchone()
        re = conn.execute("SELECT raw_text FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
    jt, rt, tt = (jd["raw_text"] or "")[:2000], (re["raw_text"] or "")[:2000], (s["transcript"] or "")[:3000]
    CURRENT_YEAR = 2026

    # Stage 1: Pre-score (JD + Resume only) — heavily weighted by match data
    match_data = {}
    with get_db() as conn:
        ms = conn.execute("SELECT match_data FROM candidate_match_scores WHERE jd_id=? AND resume_id=?", (s["jd_id"], s["resume_id"])).fetchone()
        if ms and ms["match_data"]:
            match_data = json.loads(ms["match_data"])
    match_overall = match_data.get("overall_match_pct", 0)
    match_skill = match_data.get("skill_match_pct", 0)
    match_exp = match_data.get("experience_match_pct", 0)
    match_domain = match_data.get("domain_match_pct", 0)

    pre_r = await call_ollama(f"""Current year is {CURRENT_YEAR}. Today's date is {datetime.now().strftime('%B %Y')}.
Score this candidate based on their RESUME alone against the JD.
A prior automated match analysis found: Overall {match_overall}%, Skill {match_skill}%, Experience {match_exp}%, Domain {match_domain}%.
Use these match percentages as a strong baseline for your scoring. Do NOT deviate significantly without reason.
JD: {jt} Resume: {rt}
Return JSON: {{"technical_knowledge":0,"practical_experience":0,"communication":0,
"problem_solving":0,"domain_knowledge":0,
"evidence":{{"technical_knowledge":"Pre-score estimate from resume","practical_experience":"","communication":"","problem_solving":"","domain_knowledge":""}}}}
Score honestly based only on resume quality against the JD.""",
    "Expert resume evaluator. Score candidate potential from resume alone. Valid JSON only.")
    pre_sc = parse_json(pre_r) or {"technical_knowledge": 5, "practical_experience": 5, "communication": 5, "problem_solving": 5, "domain_knowledge": 5}

    # Stage 2: Interview score (JD + Resume + Transcript)
    if tt.strip():
        int_r = await call_ollama(f"""Current year is {CURRENT_YEAR}. Today's date is {datetime.now().strftime('%B %Y')}.
Score this candidate based on their ACTUAL INTERVIEW TRANSCRIPT.
The JD-Resume match analysis found: Overall {match_overall}%, Skill {match_skill}%, Experience {match_exp}%, Domain {match_domain}%.
Use these match percentages as a strong anchor. The interview score should reflect the match data unless the transcript provides strong evidence to adjust.
Compare what they said against the JD and resume. Flag any numerical inconsistencies.
JD: {jt} Resume: {rt} Transcript: {tt}
Return JSON: {{"technical_knowledge":0,"practical_experience":0,"communication":0,
"problem_solving":0,"domain_knowledge":0,
"evidence":{{"technical_knowledge":"","practical_experience":"","communication":"",
"problem_solving":"","domain_knowledge":""}},
"flags":{{"numerical_mismatches":[],"vague_answers":[],"overall_honesty_score":10}}}}""",
        "Expert interview evaluator. Score actual interview performance. Valid JSON only.")
        int_sc = parse_json(int_r) or pre_sc
    else:
        int_sc = pre_sc

    # Stage 3: Final score = weighted average
    # Match-weighted formula: 25% pre-score + 40% interview + 35% match data
    categories = ["technical_knowledge", "practical_experience", "communication", "problem_solving", "domain_knowledge"]
    match_anchor = {
        "technical_knowledge": round(match_skill / 10, 1) if match_skill else 5,
        "practical_experience": round(match_exp / 10, 1) if match_exp else 5,
        "communication": round(match_overall / 10, 1) if match_overall else 5,
        "problem_solving": round(match_overall / 10, 1) if match_overall else 5,
        "domain_knowledge": round(match_domain / 10, 1) if match_domain else 5,
    }
    final_sc = {}
    for cat in categories:
        pre_val = pre_sc.get(cat, 5)
        int_val = int_sc.get(cat, 5)
        match_val = match_anchor.get(cat, 5)
        if tt.strip():
            weighted = (pre_val * 0.25 + int_val * 0.40 + match_val * 0.35)
        else:
            weighted = (pre_val * 0.50 + match_val * 0.50)
        final_sc[cat] = round(weighted, 1)

    final_sc["evidence"] = int_sc.get("evidence", {}) if tt.strip() else pre_sc.get("evidence", {})
    final_sc["flags"] = int_sc.get("flags", {})
    final_sc["pre_score"] = pre_sc
    final_sc["interview_score"] = int_sc
    final_sc["match_anchor"] = match_anchor
    final_sc["match_data"] = match_data

    with get_db() as conn:
        exist = conn.execute("SELECT id FROM candidate_evaluations WHERE session_id=?", (body.session_id,)).fetchone()
        if exist:
            conn.execute("UPDATE candidate_evaluations SET scores=? WHERE session_id=?", (json.dumps(final_sc), body.session_id))
        else:
            conn.execute("INSERT INTO candidate_evaluations (id, session_id, scores) VALUES (?,?,?)", (str(uuid.uuid4()), body.session_id, json.dumps(final_sc)))
        conn.commit()
    return {"scores": final_sc, "pre_score": pre_sc, "interview_score": int_sc}

# ──── Bluff ────
@app.post("/api/v1/bluff/analyze")
async def analyze_bluff(body: BluffInput):
    with get_db() as conn:
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (body.session_id,)).fetchone()
        if not s:
            raise HTTPException(404, "Session not found")
        re = conn.execute("SELECT raw_text FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
        jd = conn.execute("SELECT raw_text FROM job_descriptions WHERE id=?", (s["jd_id"],)).fetchone()
    CURRENT_YEAR = 2026
    rt, tt, jt = (re["raw_text"] or "")[:2000], (s["transcript"] or "")[:3000], (jd["raw_text"] or "")[:1000] if jd else ""
    r = await call_ollama(f"""Current year is {CURRENT_YEAR}. Analyze for bluffing between resume and interview transcript.
Compare dates and years carefully using {CURRENT_YEAR} as the current date — e.g. "July 2023 to Present" is {(2026 - 2023)} years.
JD: {jt}
Resume: {rt}
Transcript: {tt}
Return JSON: {{"bluff_risk":"Low|Medium|High","numerical_inconsistencies":[{{"resume_claim":"","transcript_claim":"","severity":"","detail":""}}],
"inconsistencies":[{{"claim":"","evidence":"","severity":""}}],
"vague_answers":[{{"topic":"","what_was_missing":""}}],
"confidence_in_assessment":"Low|Medium|High","supporting_evidence":[]}}""",
    "Expert fraud/embellishment detector. Flag any numerical mismatch. Valid JSON only.")
    bl = parse_json(r) or {"bluff_risk": "Low", "numerical_inconsistencies": [], "inconsistencies": [], "vague_answers": []}
    with get_db() as conn:
        exist = conn.execute("SELECT id FROM candidate_evaluations WHERE session_id=?", (body.session_id,)).fetchone()
        if exist:
            conn.execute("UPDATE candidate_evaluations SET bluff_analysis=? WHERE session_id=?", (json.dumps(bl), body.session_id))
        else:
            conn.execute("INSERT INTO candidate_evaluations (id, session_id, bluff_analysis) VALUES (?,?,?)", (str(uuid.uuid4()), body.session_id, json.dumps(bl)))
        conn.commit()
    return {"bluff_analysis": bl}

@app.post("/api/v1/bluff/check-chunk")
async def check_bluff_chunk(body: BluffInput):
    with get_db() as conn:
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (body.session_id,)).fetchone()
        if not s:
            raise HTTPException(404, "Session not found")
        re = conn.execute("SELECT raw_text FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
    rt, tt = (re["raw_text"] or "")[:2000], (s["transcript"] or "")[:3000]
    r = await call_ollama(f"""Current year is 2026. Check if this interview excerpt contradicts the resume.
Use 2026 as today's date for calculating years from date ranges.
Resume claims: {rt}
Interview excerpt: {tt}
Return JSON with detected mismatches:
{{"numerical_flags":[{{"resume_value":"","transcript_value":"","detail":""}}],
"skill_exaggerations":[],"confidence":"Low|Medium|High"}}""",
    "Detect resume vs interview contradictions. Valid JSON only.")
    return parse_json(r) or {"numerical_flags": [], "skill_exaggerations": [], "confidence": "Low"}

# ──── Report ────
@app.post("/api/v1/report/generate")
async def generate_report(body: ReportInput):
    with get_db() as conn:
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (body.session_id,)).fetchone()
        if not s:
            raise HTTPException(404, "Session not found")
        ev = conn.execute("SELECT * FROM candidate_evaluations WHERE session_id=?", (body.session_id,)).fetchone()
        jd = conn.execute("SELECT raw_text, title FROM job_descriptions WHERE id=?", (s["jd_id"],)).fetchone()
        re = conn.execute("SELECT raw_text, candidate_name FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
    jt, jtle, rt, cn = (jd["raw_text"] or "")[:1500], jd["title"], (re["raw_text"] or "")[:1500], re["candidate_name"]
    tt, sc, bl = (s["transcript"] or "")[:3000], json.loads(ev["scores"]) if ev and ev["scores"] else {}, json.loads(ev["bluff_analysis"]) if ev and ev["bluff_analysis"] else {}
    r = await call_ollama(f"""Client-ready evaluation report.
Candidate:{cn} Position:{jtle} Resume:{rt} Transcript:{tt} Scores:{json.dumps(sc)} Bluff:{json.dumps(bl)}
Return JSON: {{"candidate_summary":"","primary_skills":[{{"skill":"","years":0}}],
"strengths":[],"concerns":[],"recommendation":"Strongly Recommend|Recommend|Borderline|Do Not Recommend",
"confidence_score":0,"recommendation_rationale":"","email_draft":"Professional email body to client",
"honesty_assessment":"","numerical_discrepancies_found":[],"key_red_flags":[]}}""",
    "Senior recruiter writing client-ready evaluation. Valid JSON only.")
    rp = parse_json(r) or {"candidate_summary": "Evaluation report generated.", "recommendation": "Borderline", "confidence_score": 50, "email_draft": ""}
    rec, conf = rp.get("recommendation", "Borderline"), rp.get("confidence_score", 50)
    with get_db() as conn:
        conn.execute("UPDATE candidate_evaluations SET report=?, recommendation=?, confidence_score=? WHERE session_id=?",
                     (json.dumps(rp), rec, conf, body.session_id))
        conn.commit()
    return {"report": rp}

@app.get("/api/v1/report/{session_id}")
async def get_report(session_id: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM candidate_evaluations WHERE session_id=?", (session_id,)).fetchone()
    if not r:
        raise HTTPException(404, "Report not found")
    d = dict(r)
    for k in ["match_data", "scores", "bluff_analysis", "report"]:
        if d.get(k):
            d[k] = json.loads(d[k])
    return d

# ──── PDF Report ────
@app.get("/api/v1/report/{session_id}/pdf")
async def download_report_pdf(session_id: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM candidate_evaluations WHERE session_id=?", (session_id,)).fetchone()
        if not r:
            raise HTTPException(404, "Report not found")
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (session_id,)).fetchone()
        cn = ""
        if s and s["resume_id"]:
            re = conn.execute("SELECT candidate_name FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
            cn = re["candidate_name"] if re else ""
    rp = json.loads(r["report"]) if isinstance(r["report"], str) else r["report"] or {}
    rec = r["recommendation"] if r["recommendation"] else "N/A"
    conf = r["confidence_score"] if r["confidence_score"] else 0
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Arial", "B", 16)
    pdf.cell(0, 10, "Candidate Evaluation Report", ln=True, align="C")
    pdf.set_font("Arial", "", 12)
    pdf.ln(10)
    pdf.cell(0, 8, f"Candidate: {cn}", ln=True)
    pdf.cell(0, 8, f"Recommendation: {rec}", ln=True)
    pdf.cell(0, 8, f"Confidence: {conf}/100", ln=True)
    pdf.ln(5)
    pdf.set_font("Arial", "B", 11)
    pdf.cell(0, 8, "Summary", ln=True)
    pdf.set_font("Arial", "", 11)
    pdf.multi_cell(0, 6, rp.get("candidate_summary", ""))
    pdf.ln(5)
    pdf.set_font("Arial", "B", 11)
    pdf.cell(0, 8, "Strengths", ln=True)
    pdf.set_font("Arial", "", 11)
    for s in rp.get("strengths", []):
        pdf.cell(0, 6, f"  - {s}", ln=True)
    pdf.ln(3)
    pdf.set_font("Arial", "B", 11)
    pdf.cell(0, 8, "Concerns", ln=True)
    pdf.set_font("Arial", "", 11)
    for c in rp.get("concerns", []):
        pdf.cell(0, 6, f"  - {c}", ln=True)
    pdf.ln(3)
    pdf.set_font("Arial", "B", 11)
    pdf.cell(0, 8, f"Recommendation Rationale", ln=True)
    pdf.set_font("Arial", "", 11)
    pdf.multi_cell(0, 6, rp.get("recommendation_rationale", ""))
    fn = f"report_{cn.replace(' ','_').lower()}_{session_id[:8]}.pdf"
    pdf.output(fn)
    with open(fn, "rb") as f:
        data = f.read()
    os.remove(fn)
    return StreamingResponse(io.BytesIO(data), media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={fn}"})

# ──── Cheat Sheet PDF ────
@app.get("/api/v1/questions/{jd_id}/{resume_id}/cheatsheet")
async def download_cheatsheet(jd_id: str, resume_id: str, difficulty: str = "mid"):
    with get_db() as conn:
        jd = conn.execute("SELECT raw_text, title FROM job_descriptions WHERE id=?", (jd_id,)).fetchone()
        re = conn.execute("SELECT raw_text, candidate_name FROM resumes WHERE id=?", (resume_id,)).fetchone()
    jt, jtle, rt, cn = (jd["raw_text"] or "")[:2000], jd["title"], (re["raw_text"] or "")[:2000], re["candidate_name"]
    level = LEVEL_MAP.get(difficulty, "intermediate/moderate")
    r = await call_ollama(f"""Generate {level} interview questions for interviewer cheat sheet.
Each question needs a detailed ideal answer (3-5 sentences) that references specific JD and resume details.
3 per category (12 total). Each: {{"question":"","keywords":["kw1","kw2"],"expected_answer":"3-5 sentence ideal answer"}}
Return JSON: {{"technical_deep_dive":[],"resume_validation":[],"bluff_detection":[],"behavioral":[]}}
JD: {jt} Resume: {rt}""", "You are a senior technical interviewer. Generate detailed Q&A cheat sheet with ideal answers matching JD requirements. Valid JSON only.")
    data = parse_json(r) or {}
    cat_labels = {"technical_deep_dive": "Technical Deep Dive", "resume_validation": "Resume Validation", "bluff_detection": "Bluff Detection", "behavioral": "Behavioral"}
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Arial", "B", 14)
    pdf.cell(0, 10, "Interview Cheat Sheet", ln=True, align="C")
    pdf.set_font("Arial", "", 10)
    pdf.cell(0, 6, f"Candidate: {cn} | Position: {jtle} | Difficulty: {difficulty.upper()}", ln=True)
    pdf.ln(5)
    for cat, qs in data.items():
        if qs:
            pdf.set_font("Arial", "B", 11)
            pdf.set_fill_color(230, 240, 255)
            pdf.cell(0, 8, f"  {cat_labels.get(cat, cat)}", ln=True, fill=True)
            pdf.set_font("Arial", "", 10)
            for i, q in enumerate(qs):
                qq = q if isinstance(q, dict) else {"question": q, "keywords": [], "expected_answer": ""}
                pdf.multi_cell(0, 6, f"Q{i+1}: {qq.get('question', '')}")
                if qq.get("keywords"):
                    pdf.set_font("Arial", "I", 9)
                    pdf.cell(0, 5, f"  Keywords: {', '.join(qq['keywords'])}", ln=True)
                if qq.get("expected_answer"):
                    pdf.set_font("Arial", "I", 9)
                    pdf.cell(0, 5, f"  Expected: {qq['expected_answer']}", ln=True)
                pdf.set_font("Arial", "", 10)
                pdf.ln(2)
            pdf.ln(3)
    fn = f"cheatsheet_{cn.replace(' ','_').lower()}_{jd_id[:8]}.pdf"
    pdf.output(fn)
    with open(fn, "rb") as f:
        data = f.read()
    os.remove(fn)
    return StreamingResponse(io.BytesIO(data), media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={fn}"})

# ──── Email Draft ────
@app.get("/api/v1/report/{session_id}/email")
async def get_email_draft(session_id: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM candidate_evaluations WHERE session_id=?", (session_id,)).fetchone()
        if not r:
            raise HTTPException(404, "Report not found")
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (session_id,)).fetchone()
        cn = ""
        if s and s["resume_id"]:
            re = conn.execute("SELECT candidate_name FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
            cn = re["candidate_name"] if re else ""
    rp = json.loads(r["report"]) if isinstance(r["report"], str) else r["report"] or {}
    ed = rp.get("email_draft", "") or f"Hi Team,\n\nAttached is the evaluation report for {cn}.\nRecommendation: {r['recommendation']}\nConfidence Score: {r['confidence_score']}/100\n\nRegards,\nRecruiter Copilot"
    return {"email_draft": ed, "candidate_name": cn, "recommendation": r["recommendation"], "confidence": r["confidence_score"]}

# ──── CSV Export ────
@app.get("/api/v1/candidates/export/csv")
async def export_csv():
    with get_db() as conn:
        rows = conn.execute("""
            SELECT ce.recommendation, ce.confidence_score, r.candidate_name, jd.title as jd_title,
                   es.status, es.pipeline_status, es.duration_mins, es.started_at as created_at
            FROM candidate_evaluations ce
            JOIN interview_sessions es ON ce.session_id = es.id
            LEFT JOIN resumes r ON es.resume_id = r.id
            LEFT JOIN job_descriptions jd ON es.jd_id = jd.id
            ORDER BY es.started_at DESC
        """).fetchall()
    output = io.StringIO()
    w = csv.writer(output)
    w.writerow(["Candidate", "Position", "Recommendation", "Confidence", "Pipeline Status", "Duration (min)", "Date"])
    for r in rows:
        w.writerow([r["candidate_name"], r["jd_title"], r["recommendation"], r["confidence_score"], r["pipeline_status"], r["duration_mins"], r["created_at"]])
    output.seek(0)
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=candidates.csv"})

# ──── Candidates ────
@app.get("/api/v1/candidates")
async def list_candidates():
    with get_db() as conn:
        rows = conn.execute("""
            SELECT ce.*, es.jd_id, es.resume_id, es.pipeline_status, es.status as session_status,
                   r.candidate_name, jd.title as jd_title
            FROM candidate_evaluations ce
            JOIN interview_sessions es ON ce.session_id = es.id
            LEFT JOIN resumes r ON es.resume_id = r.id
            LEFT JOIN job_descriptions jd ON es.jd_id = jd.id
            ORDER BY ce.created_at DESC
        """).fetchall()
    result = []
    for row in rows:
        d = dict(row)
        for k in ["match_data", "scores", "bluff_analysis", "report"]:
            if d.get(k):
                d[k] = json.loads(d[k])
        result.append(d)
    return result

# ──── Compare ────
@app.post("/api/v1/candidates/compare")
async def compare_candidates(body: CompareInput):
    results = []
    for sid in body.session_ids[:2]:
        with get_db() as conn:
            r = conn.execute("SELECT ce.*, es.jd_id, es.resume_id, r.candidate_name, jd.title as jd_title, es.transcript, es.duration_mins, es.pipeline_status FROM candidate_evaluations ce JOIN interview_sessions es ON ce.session_id = es.id LEFT JOIN resumes r ON es.resume_id = r.id LEFT JOIN job_descriptions jd ON es.jd_id = jd.id WHERE ce.session_id=?", (sid,)).fetchone()
        if r:
            d = dict(r)
            for k in ["match_data", "scores", "bluff_analysis", "report"]:
                if d.get(k): d[k] = json.loads(d[k])
            results.append(d)
    return {"candidates": results}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
