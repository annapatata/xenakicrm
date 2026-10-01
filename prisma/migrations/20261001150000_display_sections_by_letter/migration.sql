-- Sections lost their shelf number ("Β3" -> "Β"): a product listed on several shelves of one area is kept once
DELETE FROM "DisplayItem" a
USING "DisplayItem" b
WHERE a."productId" = b."productId"
  AND left(a."section", 1) = left(b."section", 1)
  AND a."id" > b."id";

UPDATE "DisplayItem" SET "section" = left("section", 1);
