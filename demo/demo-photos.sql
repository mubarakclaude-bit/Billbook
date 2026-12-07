-- The demo's sample photos (demo/make-photos.py) belong to the ten curtain types, ids 16 to 25.
UPDATE items SET photo_v = 1 WHERE id BETWEEN 16 AND 25;
-- The sample estimates use the catalogue names so their lines show the photos.
UPDATE estimate_lines SET description = 'Pleat curtain' WHERE description IN ('Pleat Curtain', 'Pleat Long Curtain');
UPDATE estimate_lines SET description = 'Venetian blinds' WHERE description = 'Venetian Blinds';
UPDATE estimate_lines SET description = 'Roman blinds' WHERE description = 'Roman Stitchless';
