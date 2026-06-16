import os, json, uuid, sqlite3, fitz, docx, httpx, asyncio, tempfile, shutil, csv, io, zipfile, re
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
            transcript TEXT DEFAULT '', duration_mins INTEGER DEFAULT 0, jd_coverage TEXT DEFAULT '{}');
        CREATE TABLE IF NOT EXISTS candidate_evaluations (
            id TEXT PRIMARY KEY, session_id TEXT UNIQUE, match_data TEXT, scores TEXT,
            bluff_analysis TEXT, report TEXT, recommendation TEXT, confidence_score INTEGER,
            created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS custom_questions (
            id TEXT PRIMARY KEY, user_id TEXT, jd_id TEXT, category TEXT, question TEXT,
            keywords TEXT, expected_answer TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE IF NOT EXISTS audio_chunks (
            id TEXT PRIMARY KEY, session_id TEXT, file_url TEXT, created_at TEXT DEFAULT (datetime('now')));
        """)
init_db()

async def call_ollama(prompt: str, system: str = "", model: str = OLLAMA_MODEL) -> str:
    async with ai_semaphore:
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(f"{OLLAMA_BASE_URL}/api/generate", json={"model": model, "prompt": prompt, "stream": False, "system": system or None})
                resp.raise_for_status()
                return resp.json().get("response", "")
        except Exception as e:
            print(f"Ollama error: {e}")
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
            s = s.split("```")[1]
            if s.startswith("json"):
                s = s[4:]
        return json.loads(s)
    except json.JSONDecodeError:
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
class CompareInput(BaseModel): session_ids: List[str]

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
    op = "=" if not archived else "!="
    with get_db() as conn:
        return rows_to_list(conn.execute(f"SELECT * FROM job_descriptions WHERE is_active{op}1 ORDER BY created_at DESC").fetchall())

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
    r = await call_ollama(f"""Extract from this resume as JSON:
{{"candidate_name":"","total_experience_years":0,"relevant_experience_years":0,
"technical_skills":[{{"skill":"","years":0}}],"certifications":[],"education":[],
"domain_experience":[],"notable_projects":[{{"name":"","tech_used":[],"role":""}}]}}
Resume: {body.text}""", "You are a resume parser. Return valid JSON only.")
    return parse_json(r) or {"candidate_name": "Candidate", "technical_skills": []}

@app.get("/api/v1/resume")
async def list_resumes():
    with get_db() as conn:
        return rows_to_list(conn.execute("SELECT * FROM resumes ORDER BY created_at DESC").fetchall())

# ──── Matching ────
@app.post("/api/v1/match")
async def match_jd_resume(body: MatchInput):
    r = await call_ollama(f"""Compare JD and Resume. Return JSON:
{{"overall_match_pct":0,"skill_match_pct":0,"experience_match_pct":0,"domain_match_pct":0,
"strengths":[],"missing_skills":[],"potential_concerns":[],"recommended_probe_areas":[]}}
JD: {body.jd_text}
Resume: {body.resume_text}""", "You are a senior technical recruiter. Return valid JSON only.")
    return parse_json(r) or {"overall_match_pct": 0}

# ──── Questions ────
LEVEL_MAP = {"junior": "basic/fundamental", "mid": "intermediate/moderate", "senior": "advanced/complex/expert"}

@app.post("/api/v1/questions/generate")
async def generate_questions(body: QuestionInput):
    level = LEVEL_MAP.get(body.difficulty, "intermediate/moderate")
    r = await call_ollama(f"""Generate {level} interview questions.
Each question: {{"question":"","keywords":["kw1","kw2"],"expected_answer":"1-2 line answer"}}
Return JSON: {{"technical_deep_dive":[...],"resume_validation":[...],"bluff_detection":[...],"behavioral":[...]}}
3 questions per category (12 total). JD: {body.jd_text} Resume: {body.resume_text}""",
    "You are a technical interview question generator. Return valid JSON only.")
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
    with get_db() as conn:
        conn.execute("INSERT INTO interview_sessions (id, jd_id, resume_id, status) VALUES (?,?,?,?)", (sid, body.jd_id, body.resume_id, "active"))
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
            if kws:
                all_keywords.extend(kws)
            matched = [kw for kw in all_keywords if kw.lower() in chunk.lower()]
            r = await call_ollama(f"Candidate: \"{chunk}\"\nReturn JSON: {{\"follow_up_question\":\"\",\"vagueness_flag\":false,\"reason\":\"\"}}",
                                  "Real-time interview assistant. Suggest ONE follow-up question.")
            sug = parse_json(r) or {"follow_up_question": r, "vagueness_flag": False, "reason": ""}
            sug["matched_keywords"] = matched
            await websocket.send_json({"type": "suggestion", "data": sug})
    except WebSocketDisconnect:
        pass

# ──── STT ────
@app.post("/api/v1/stt/transcribe")
async def transcribe_audio(audio: UploadFile = File(...)):
    ext = os.path.splitext(audio.filename)[1] or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        shutil.copyfileobj(audio.file, tmp)
        p = tmp.name
    text = ""
    try:
        try:
            import speech_recognition as sr
            with sr.AudioFile(p) as src:
                text = sr.Recognizer().recognize_google(sr.Recognizer().record(src))
        except Exception:
            try:
                from pydub import AudioSegment
                mp3 = p + ".mp3"
                AudioSegment.from_file(p).export(mp3, format="mp3")
                import speech_recognition as sr
                with sr.AudioFile(mp3) as src:
                    text = sr.Recognizer().recognize_google(sr.Recognizer().record(src))
                os.remove(mp3)
            except Exception:
                text = extract_text_from_file(p) if ext in [".pdf", ".docx"] else ""
    finally:
        os.remove(p)
    return {"text": text}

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
    r = await call_ollama(f"""Score candidate (0-10 each) with evidence.
JD: {jt} Resume: {rt} Transcript: {tt}
Return JSON: {{"technical_knowledge":0,"practical_experience":0,"communication":0,
"problem_solving":0,"domain_knowledge":0,
"evidence":{{"technical_knowledge":"","practical_experience":"","communication":"",
"problem_solving":"","domain_knowledge":""}}}}""",
    "Expert interview evaluator. Return valid JSON only.")
    sc = parse_json(r) or {"technical_knowledge": 5, "practical_experience": 5, "communication": 5, "problem_solving": 5, "domain_knowledge": 5}
    with get_db() as conn:
        exist = conn.execute("SELECT id FROM candidate_evaluations WHERE session_id=?", (body.session_id,)).fetchone()
        if exist:
            conn.execute("UPDATE candidate_evaluations SET scores=? WHERE session_id=?", (json.dumps(sc), body.session_id))
        else:
            conn.execute("INSERT INTO candidate_evaluations (id, session_id, scores) VALUES (?,?,?)", (str(uuid.uuid4()), body.session_id, json.dumps(sc)))
        conn.commit()
    return {"scores": sc}

# ──── Bluff ────
@app.post("/api/v1/bluff/analyze")
async def analyze_bluff(body: BluffInput):
    with get_db() as conn:
        s = conn.execute("SELECT * FROM interview_sessions WHERE id=?", (body.session_id,)).fetchone()
        if not s:
            raise HTTPException(404, "Session not found")
        re = conn.execute("SELECT raw_text FROM resumes WHERE id=?", (s["resume_id"],)).fetchone()
    rt, tt = (re["raw_text"] or "")[:2000], (s["transcript"] or "")[:3000]
    r = await call_ollama(f"""Analyze for bluffing between resume and transcript.
Resume: {rt} Transcript: {tt}
Return JSON: {{"bluff_risk":"Low|Medium|High","inconsistencies":[{{"claim":"","evidence":"","severity":""}}],
"vague_answers":[{{"topic":"","what_was_missing":""}}],"confidence_in_assessment":"Low|Medium|High","supporting_evidence":[]}}""",
    "Expert at detecting inflated resume claims. Valid JSON only.")
    bl = parse_json(r) or {"bluff_risk": "Low", "inconsistencies": [], "vague_answers": []}
    with get_db() as conn:
        exist = conn.execute("SELECT id FROM candidate_evaluations WHERE session_id=?", (body.session_id,)).fetchone()
        if exist:
            conn.execute("UPDATE candidate_evaluations SET bluff_analysis=? WHERE session_id=?", (json.dumps(bl), body.session_id))
        else:
            conn.execute("INSERT INTO candidate_evaluations (id, session_id, bluff_analysis) VALUES (?,?,?)", (str(uuid.uuid4()), body.session_id, json.dumps(bl)))
        conn.commit()
    return {"bluff_analysis": bl}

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
"confidence_score":0,"recommendation_rationale":"","email_draft":"Professional email body to client"}}""",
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
3 per category (12 total). Each: {{"question":"","keywords":["kw1","kw2"],"expected_answer":"1-2 lines"}}
Return JSON: {{"technical_deep_dive":[],"resume_validation":[],"bluff_detection":[],"behavioral":[]}}
JD: {jt} Resume: {rt}""", "Interview question generator.")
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
