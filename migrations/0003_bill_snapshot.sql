-- A bill keeps its own copy of what the estimate covered and totalled on the day it was raised,
-- so editing the estimate later does not change a bill the customer already has.
ALTER TABLE bills ADD COLUMN work TEXT NOT NULL DEFAULT '';
ALTER TABLE bills ADD COLUMN estimate_total INTEGER NOT NULL DEFAULT 0;
