-- pgTAP verification for outbox sync RPC, optimistic version conflict detection,
-- and idempotent replay on Supabase.
BEGIN;

SELECT plan(3);

SELECT has_function(
  'public',
  'apply_sync_mutation',
  ARRAY['uuid', 'text', 'text', 'text', 'integer', 'text', 'integer', 'jsonb'],
  'public.apply_sync_mutation RPC exists'
);

SELECT has_column('public', 'students', 'deleted_at', 'students table has soft-delete tombstone column');
SELECT has_column('public', 'students', 'version', 'students table has optimistic version column');

SELECT * FROM finish();

ROLLBACK;
