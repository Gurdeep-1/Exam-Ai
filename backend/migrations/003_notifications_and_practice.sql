-- Delivery is queued in the same transaction as the flag or submission.
CREATE TABLE notification_queue (
    event_id text NOT NULL,
    channel text NOT NULL CHECK (channel IN ('email', 'sms', 'dashboard')),
    exam_id text NOT NULL,
    message text NOT NULL,
    tries integer NOT NULL DEFAULT 0,
    due_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, channel)
);
CREATE INDEX notification_due ON notification_queue(due_at) WHERE tries < 4;

-- Practice activity never counts toward an official grade.
CREATE TABLE practice_sessions (
    id text PRIMARY KEY,
    student_id text NOT NULL REFERENCES users ON DELETE CASCADE,
    daily_date date,
    questions jsonb NOT NULL,
    answers jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(student_id, daily_date)
);
CREATE INDEX practice_history ON practice_sessions(student_id, created_at DESC);
