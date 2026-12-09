-- 003: Newer Supabase projects do not grant table access automatically.
-- Gives the server-side secret key (service_role) access to the app's tables.
-- The public browser key (anon) gets nothing: the dashboard reads only through the server.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
NOTIFY pgrst, 'reload schema';
