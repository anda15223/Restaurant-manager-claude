INSERT INTO units (code, description) VALUES
  ('box', 'Box/Æske'),
  ('bunch', 'Bunch/Bundt'),
  ('canister', 'Canister/Dunk')
ON CONFLICT (code) DO NOTHING;