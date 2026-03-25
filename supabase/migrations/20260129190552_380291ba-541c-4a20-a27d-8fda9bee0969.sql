-- Add location column to staff table
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT 'Gaia Aarhus';

-- Add location column to schedules table for easier filtering
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS location text;