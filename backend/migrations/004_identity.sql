-- Email-only accounts remain valid. Phone-only students do not need a placeholder email.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN phone text UNIQUE;
ALTER TABLE users ADD CONSTRAINT user_contact CHECK (email IS NOT NULL OR (role='student' AND phone IS NOT NULL));
ALTER TABLE users ADD COLUMN totp_secret text;
ALTER TABLE users ADD COLUMN totp_counter bigint;
ALTER TABLE users ADD COLUMN totp_pending text;
ALTER TABLE users ADD COLUMN notify_email boolean NOT NULL DEFAULT false;
ALTER TABLE notification_queue ADD COLUMN recipient_id text;

CREATE TABLE login_codes (
    id text PRIMARY KEY,
    purpose text NOT NULL,
    destination text NOT NULL,
    user_id text REFERENCES users ON DELETE CASCADE,
    version bigint,
    digest text NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes',
    UNIQUE (purpose, destination)
);
CREATE INDEX login_code_expiry ON login_codes(expires_at);
