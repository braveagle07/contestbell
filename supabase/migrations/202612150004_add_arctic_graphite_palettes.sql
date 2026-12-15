-- Allow 'arctic' and 'graphite' palettes alongside copper (default), violet, and forest
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_palette_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_palette_check
  CHECK (palette IN ('copper', 'violet', 'forest', 'arctic', 'graphite'));

ALTER TABLE public.profiles
  ALTER COLUMN palette SET DEFAULT 'copper';
