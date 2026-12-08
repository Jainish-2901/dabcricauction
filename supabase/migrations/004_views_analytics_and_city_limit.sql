-- ==============================================================================
-- Migration 004: Spectator Views, Peak Live Viewers, Device Analytics & City Limit
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Click "Run"
-- ==============================================================================

-- 1. Add Views, Peak Live Viewers & Per-City Player Limit columns to tournaments
ALTER TABLE public.tournaments
ADD COLUMN IF NOT EXISTS views_count BIGINT NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS peak_live_viewers BIGINT NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS max_players_per_city INTEGER DEFAULT NULL;

-- 2. Create Spectator View Logs table (Device, City/State/Country & Per-Device Opens)
CREATE TABLE IF NOT EXISTS public.tournament_view_logs (
    _id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL,
    visitor_key TEXT NOT NULL,
    device_type TEXT,
    os TEXT,
    browser TEXT,
    device_label TEXT,
    city TEXT,
    region TEXT,
    country TEXT,
    location_label TEXT,
    ip_address TEXT,
    open_count BIGINT NOT NULL DEFAULT 1,
    first_opened_at TIMESTAMPTZ DEFAULT NOW(),
    last_opened_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tournament_view_logs_tourney
ON public.tournament_view_logs (tournament_id, last_opened_at DESC);

-- 3. Enable RLS & Allow API Access
ALTER TABLE public.tournament_view_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all tournament_view_logs" ON public.tournament_view_logs;
CREATE POLICY "Allow all tournament_view_logs" ON public.tournament_view_logs FOR ALL USING (true) WITH CHECK (true);
