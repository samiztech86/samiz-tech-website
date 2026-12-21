BEGIN;

ALTER TABLE public.growth_prospects
ADD COLUMN IF NOT EXISTS buyer_score smallint;

ALTER TABLE public.growth_prospects
DROP CONSTRAINT IF EXISTS growth_prospects_buyer_score_check;

ALTER TABLE public.growth_prospects
ADD CONSTRAINT growth_prospects_buyer_score_check
CHECK (buyer_score IS NULL OR buyer_score BETWEEN 0 AND 100);

ALTER TABLE public.growth_opportunities
ADD COLUMN IF NOT EXISTS buyer_score smallint;

ALTER TABLE public.growth_opportunities
DROP CONSTRAINT IF EXISTS growth_opportunities_buyer_score_check;

ALTER TABLE public.growth_opportunities
ADD CONSTRAINT growth_opportunities_buyer_score_check
CHECK (buyer_score IS NULL OR buyer_score BETWEEN 0 AND 100);

COMMIT;