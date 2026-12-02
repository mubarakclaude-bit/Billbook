-- Made-up running costs for the last six months, so the Money screens have something to show.
-- Every row has the details "Demo"; remove them with: DELETE FROM expenses WHERE description = 'Demo';
INSERT INTO expenses (exp_date, category, description, amount) VALUES
  ('2026-05-03', 'Rent', 'Demo', 800000), ('2026-05-30', 'Wages', 'Demo', 1400000), ('2026-05-14', 'Transport', 'Demo', 220000), ('2026-05-21', 'Electricity', 'Demo', 160000),
  ('2026-06-03', 'Rent', 'Demo', 800000), ('2026-06-30', 'Wages', 'Demo', 1500000), ('2026-06-11', 'Transport', 'Demo', 310000), ('2026-06-19', 'Stitching', 'Demo', 650000),
  ('2026-07-03', 'Rent', 'Demo', 800000), ('2026-07-31', 'Wages', 'Demo', 1500000), ('2026-07-09', 'Electricity', 'Demo', 210000), ('2026-07-24', 'Stitching', 'Demo', 420000),
  ('2026-08-03', 'Rent', 'Demo', 800000), ('2026-08-31', 'Wages', 'Demo', 1650000), ('2026-08-13', 'Transport', 'Demo', 380000), ('2026-08-20', 'Stitching', 'Demo', 900000),
  ('2026-09-03', 'Rent', 'Demo', 800000), ('2026-09-30', 'Wages', 'Demo', 1650000), ('2026-09-10', 'Electricity', 'Demo', 240000), ('2026-09-18', 'Transport', 'Demo', 270000),
  ('2026-10-03', 'Rent', 'Demo', 800000), ('2026-10-06', 'Transport', 'Demo', 190000), ('2026-10-08', 'Stitching', 'Demo', 350000);
