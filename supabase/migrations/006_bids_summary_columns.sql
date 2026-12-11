-- ==============================================================================
-- Migration 006: Add bid_number & total_bids to bids for per-team highest bid summary
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Click "Run"
-- ==============================================================================

ALTER TABLE public.bids
ADD COLUMN IF NOT EXISTS bid_number INT,
ADD COLUMN IF NOT EXISTS total_bids INT;
