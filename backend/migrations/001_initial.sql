CREATE TABLE users (
    id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
    password text NOT NULL, role text NOT NULL, roll_number text UNIQUE,
    institution text, avatar text, is_active boolean NOT NULL, last_login timestamptz,
    created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE exams (
    id text PRIMARY KEY, title text NOT NULL, subject text NOT NULL, grade text NOT NULL,
    description text, duration integer NOT NULL CHECK (duration > 0),
    total_marks integer NOT NULL, passing_marks integer NOT NULL,
    scheduled_at timestamptz NOT NULL, ends_at timestamptz, status text NOT NULL,
    questions jsonb NOT NULL, allowed_students jsonb NOT NULL, proctor_settings jsonb NOT NULL,
    created_by text NOT NULL REFERENCES users, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE attempts (
    id text PRIMARY KEY, exam_id text NOT NULL REFERENCES exams, student_id text NOT NULL REFERENCES users,
    status text NOT NULL, answers jsonb NOT NULL, flags jsonb NOT NULL,
    started_at timestamptz NOT NULL, submitted_at timestamptz, time_remaining integer NOT NULL,
    score double precision, percentage double precision, grade text, passed boolean,
    ip_address text, browser_info text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
    UNIQUE (exam_id, student_id)
);
CREATE INDEX attempts_student_history ON attempts(student_id, created_at DESC);
CREATE INDEX exams_schedule ON exams(status, scheduled_at);
CREATE TABLE platform_settings (
    id text PRIMARY KEY, key text NOT NULL UNIQUE, proctor jsonb NOT NULL, notifications jsonb NOT NULL,
    institution_name text NOT NULL, default_passing_marks integer NOT NULL,
    max_exam_duration integer NOT NULL, updated_at timestamptz NOT NULL
);
