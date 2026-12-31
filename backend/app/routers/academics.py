"""Staff tools for rosters, attendance and reusable questions."""
import csv
from asyncio import to_thread
from io import BytesIO, StringIO
from uuid import uuid4
from zipfile import ZipFile

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from psycopg.types.json import Jsonb
from pydantic import Field, ValidationError

from app.database import connection, transactional
from app.middleware.auth import require_roles
from app.models.exam import Exam
from app.models.user import User
from app.schemas.auth import RegisterRequest
from app.schemas.exam import QuestionIn

staff = require_roles("admin", "superadmin")
router = APIRouter(prefix="/academics", tags=["academics"], dependencies=[Depends(staff)])


class StudentRow(RegisterRequest):
    department: str = Field("", max_length=100)
    semester: str = Field("", max_length=40)
    class_name: str = Field("", max_length=100)


def parse_roster(raw: bytes, excel: bool) -> list[StudentRow]:
    book = None
    try:
        if excel:
            from openpyxl import load_workbook
            with ZipFile(BytesIO(raw)) as archive:
                if sum(f.file_size for f in archive.infolist()) > 8_000_000:
                    raise HTTPException(422, "Workbook is too large")
            book = load_workbook(BytesIO(raw), read_only=True, keep_links=False)
            rows = book.worksheets[0].iter_rows(values_only=True)
        else:
            rows = csv.reader(StringIO(raw.decode("utf-8-sig")), strict=True)
        columns = [str(c or "").strip() for c in next(rows, [])]
        required = {"name", "email", "password"}
        optional = {"rollNumber", "institution", "department", "semester", "className"}
        if not required <= set(columns) or set(columns) - required - optional or len(set(columns)) != len(columns):
            raise HTTPException(422, "Use the template column names including name, email and password")
        students = []
        emails, rolls = set(), set()
        password_index = columns.index("password")
        for line, values in enumerate(rows, 2):
            if not any(v is not None and str(v).strip() for v in values):
                continue
            if len(students) >= 100:
                raise HTTPException(422, "Import at most 100 students per file")
            if len(values) != len(columns):
                raise HTTPException(422, f"Row {line} has a different column count")
            password = values[password_index]
            if not isinstance(password, str) or password != password.strip():
                raise HTTPException(422, f"Use text without leading or trailing spaces for the password in row {line}")
            entry = {k: str(v).strip() for k, v in zip(columns, values) if v is not None and str(v).strip()}
            if any(v.startswith("=") for v in entry.values()):
                raise HTTPException(422, f"Row {line} must contain plain values")
            try:
                student = StudentRow.model_validate(entry)
            except ValidationError as exc:
                field = exc.errors()[0]["loc"][0]
                raise HTTPException(422, f"Check {field} in row {line}") from None
            student.email = student.email.lower()
            if student.email in emails or (student.roll_number and student.roll_number in rolls):
                raise HTTPException(422, f"Duplicate email or roll number in row {line}")
            if len(student.password.encode()) > 72:
                raise HTTPException(422, f"Password in row {line} exceeds 72 bytes")
            emails.add(student.email)
            if student.roll_number:
                rolls.add(student.roll_number)
            students.append(student)
        if not students:
            raise HTTPException(422, "No student rows found")
        return students
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "Use a UTF-8 CSV or XLSX workbook with a header row") from None
    finally:
        if book:
            book.close()


@transactional
async def insert_students(students):
    for student in students:
        await student.insert()


@router.post("/students")
async def import_students(file: UploadFile, preview: bool = True):
    name = (file.filename or "").lower()
    raw = await file.read(1_000_001)
    if not name.endswith((".xlsx", ".csv")) or len(raw) > 1_000_000:
        raise HTTPException(422, "Choose a CSV or XLSX file up to 1 MB")
    rows = await to_thread(parse_roster, raw, name.endswith(".xlsx"))
    if await User.count("email = ANY(%s) OR roll_number = ANY(%s)",
                        ([r.email for r in rows], [r.roll_number for r in rows if r.roll_number])):
        raise HTTPException(409, "An email or roll number already exists. No students imported.")
    if not preview:
        # Hash outside the transaction so the database remains available during large imports.
        students = [User(**row.model_dump()) for row in rows]
        for student in students:
            await to_thread(student.hash_password)
        await insert_students(students)
    return {"success": True, "data": [row.model_dump(by_alias=True, exclude={"password"}) for row in rows]}


class BankQuestion(QuestionIn):
    subject: str = Field(min_length=1, max_length=200)


@router.post("/questions", status_code=201)
async def save_question(body: BankQuestion, user: dict = Depends(staff)):
    if (not body.subject.strip() or not body.text.strip() or any(not o.text.strip() for o in body.options)
            or sum(o.is_correct for o in body.options) != 1):
        raise HTTPException(422, "Enter a subject, question, four options and one answer")
    question = body.model_dump(by_alias=True, exclude={"subject", "id"})
    async with connection() as conn:
        await conn.execute("INSERT INTO question_bank(id,subject,question,created_by) VALUES (%s,%s,%s,%s)",
                           (uuid4().hex, body.subject.strip(), Jsonb(question), user["id"]))
    return {"success": True}


@router.get("/questions")
async def list_questions(search: str = "", difficulty: str = "", offset: int = 0):
    term = f"%{search.strip()}%"
    async with connection() as conn:
        rows = await conn.execute("""
            SELECT id, subject, question FROM question_bank
            WHERE (subject ILIKE %s OR question->>'text' ILIKE %s)
              AND (%s = '' OR question->>'difficulty' = %s)
            ORDER BY created_at DESC, id LIMIT 31 OFFSET %s
        """, (term, term, difficulty, difficulty, max(offset, 0)))
        return {"success": True, "data": await rows.fetchall()}


@router.get("/attendance/{exam_id}")
async def attendance(exam_id: str):
    exam = await Exam.get(exam_id)
    if not exam:
        raise HTTPException(404, "Exam not found")
    roster = exam.allowed_students
    async with connection() as conn:
        result = await conn.execute("""
            SELECT u.name, u.roll_number AS "rollNumber", u.department, u.semester, u.class_name AS "className",
                   u.is_active AS active, coalesce(a.status,'not_started') AS status,
                   a.started_at AS "startedAt", a.submitted_at AS "submittedAt"
            FROM users u LEFT JOIN attempts a ON a.student_id=u.id AND a.exam_id=%s
            WHERE u.role='student' AND (a.id IS NOT NULL OR u.id=ANY(%s) OR (%s AND u.is_active))
            ORDER BY u.name,u.id
        """, (exam_id, roster, not roster))
        return {"success": True, "data": await result.fetchall()}
