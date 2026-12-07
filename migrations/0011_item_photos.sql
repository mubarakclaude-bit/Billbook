-- A photo for each product, so a customer sees what a curtain model or cloth looks like (2026-12-07).
-- Every photo is cropped to the same 4:3 shape and shrunk to about 100 KB on the phone before it is saved.
-- photo_v counts changes (so a new photo shows at once instead of the old one from the phone's memory):
-- above 0 the product has a photo; below 0 it had one that was removed (the count is kept, never reused).
ALTER TABLE items ADD COLUMN photo_v INTEGER NOT NULL DEFAULT 0;
-- The picture itself, as base64 text. (Demo mode keeps pictures in the KV store instead; see src/lib/photos.ts.)
CREATE TABLE item_photos (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  data TEXT NOT NULL
);
