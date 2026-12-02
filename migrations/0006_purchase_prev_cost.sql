-- Buying a cloth sets that cloth's purchase price. This keeps what the price was before, so that
-- deleting a purchase typed by mistake can put the cloth's price back. NULL = not a cloth, or not known.
ALTER TABLE expenses ADD COLUMN prev_cost INTEGER;
