-- How many result pages of each search query have been examined for a loved
-- track. A first scan reads one; asking for more candidates reads further, so
-- a match that sits past the first page can still be found and offered.
ALTER TABLE lastfm_loved_matches
  ADD COLUMN IF NOT EXISTS search_depth INTEGER NOT NULL DEFAULT 1;
