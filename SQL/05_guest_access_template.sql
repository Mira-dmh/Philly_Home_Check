-- Run as philly_admin after replacing the quoted password locally.
-- Do NOT commit a real password to GitHub.
-- CREATE ROLE philly_guest LOGIN PASSWORD 'replace-with-a-strong-secret';

GRANT CONNECT ON DATABASE philly_homecheck TO philly_guest;
GRANT USAGE ON SCHEMA public TO philly_guest;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO philly_guest;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO philly_guest;
