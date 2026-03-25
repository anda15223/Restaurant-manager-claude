-- First remove any existing duplicates, keeping only the latest entry
DELETE FROM schedules a
USING schedules b
WHERE a.id < b.id
  AND a.staff_id = b.staff_id
  AND a.date = b.date
  AND a.start_time = b.start_time
  AND a.end_time = b.end_time;

-- Add unique constraint to prevent future duplicates
ALTER TABLE schedules ADD CONSTRAINT schedules_staff_date_time_unique
  UNIQUE (staff_id, date, start_time, end_time);