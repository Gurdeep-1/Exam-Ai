ALTER TABLE users ADD COLUMN department text NOT NULL DEFAULT '',
                  ADD COLUMN semester text NOT NULL DEFAULT '',
                  ADD COLUMN class_name text NOT NULL DEFAULT '';
ALTER TABLE exams ADD COLUMN shuffle_questions boolean NOT NULL DEFAULT false,
                  ADD COLUMN shuffle_options boolean NOT NULL DEFAULT false;
CREATE TABLE question_bank (
    id text PRIMARY KEY, subject text NOT NULL, question jsonb NOT NULL,
    created_by text NOT NULL REFERENCES users, created_at timestamptz NOT NULL DEFAULT now()
);
