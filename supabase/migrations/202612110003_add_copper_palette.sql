-- Allow the 'copper' palette alongside 'violet' and 'forest' in public.profiles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_palette_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_palette_check
  CHECK (palette IN ('violet', 'forest', 'copper'));

ALTER TABLE public.profiles
  ALTER COLUMN palette SET DEFAULT 'copper';
