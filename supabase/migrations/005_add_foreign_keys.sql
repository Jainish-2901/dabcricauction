-- ==============================================================================
-- Migration 005: Add Foreign Key Relationships for Supabase Schema Visualizer
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Click "Run"
-- ==============================================================================

-- 1. Clean up any orphaned references so foreign key creation succeeds cleanly
UPDATE public.tournaments
SET active_slot_id = NULL
WHERE active_slot_id IS NOT NULL
  AND active_slot_id NOT IN (SELECT _id FROM public.slots);

UPDATE public.tournaments
SET current_bidding_player_id = NULL
WHERE current_bidding_player_id IS NOT NULL
  AND current_bidding_player_id NOT IN (SELECT _id FROM public.players);

UPDATE public.users
SET tournament_id = NULL
WHERE tournament_id IS NOT NULL
  AND tournament_id NOT IN (SELECT _id FROM public.tournaments);

UPDATE public.users
SET team_id = NULL
WHERE team_id IS NOT NULL
  AND team_id NOT IN (SELECT _id FROM public.teams);

UPDATE public.players
SET slot_id = NULL
WHERE slot_id IS NOT NULL
  AND slot_id NOT IN (SELECT _id FROM public.slots);

UPDATE public.players
SET sold_to_team_id = NULL
WHERE sold_to_team_id IS NOT NULL
  AND sold_to_team_id NOT IN (SELECT _id FROM public.teams);

DELETE FROM public.bids
WHERE tournament_id NOT IN (SELECT _id FROM public.tournaments)
   OR player_id NOT IN (SELECT _id FROM public.players)
   OR team_id NOT IN (SELECT _id FROM public.teams);

DELETE FROM public.transfers
WHERE tournament_id NOT IN (SELECT _id FROM public.tournaments);

DELETE FROM public.tournament_view_logs
WHERE tournament_id NOT IN (SELECT _id FROM public.tournaments);

DELETE FROM public.players
WHERE tournament_id IS NOT NULL
  AND tournament_id NOT IN (SELECT _id FROM public.tournaments);

DELETE FROM public.slots
WHERE tournament_id IS NOT NULL
  AND tournament_id NOT IN (SELECT _id FROM public.tournaments);

DELETE FROM public.teams
WHERE tournament_id IS NOT NULL
  AND tournament_id NOT IN (SELECT _id FROM public.tournaments);

-- 2. Add explicit Foreign Key constraints (idempotent)
ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS fk_teams_tournament;
ALTER TABLE public.teams
    ADD CONSTRAINT fk_teams_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.slots DROP CONSTRAINT IF EXISTS fk_slots_tournament;
ALTER TABLE public.slots
    ADD CONSTRAINT fk_slots_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS fk_players_tournament;
ALTER TABLE public.players
    ADD CONSTRAINT fk_players_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS fk_players_slot;
ALTER TABLE public.players
    ADD CONSTRAINT fk_players_slot
    FOREIGN KEY (slot_id) REFERENCES public.slots(_id) ON DELETE SET NULL;

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS fk_players_sold_team;
ALTER TABLE public.players
    ADD CONSTRAINT fk_players_sold_team
    FOREIGN KEY (sold_to_team_id) REFERENCES public.teams(_id) ON DELETE SET NULL;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS fk_users_tournament;
ALTER TABLE public.users
    ADD CONSTRAINT fk_users_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS fk_users_team;
ALTER TABLE public.users
    ADD CONSTRAINT fk_users_team
    FOREIGN KEY (team_id) REFERENCES public.teams(_id) ON DELETE SET NULL;

ALTER TABLE public.bids DROP CONSTRAINT IF EXISTS fk_bids_tournament;
ALTER TABLE public.bids
    ADD CONSTRAINT fk_bids_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.bids DROP CONSTRAINT IF EXISTS fk_bids_player;
ALTER TABLE public.bids
    ADD CONSTRAINT fk_bids_player
    FOREIGN KEY (player_id) REFERENCES public.players(_id) ON DELETE CASCADE;

ALTER TABLE public.bids DROP CONSTRAINT IF EXISTS fk_bids_team;
ALTER TABLE public.bids
    ADD CONSTRAINT fk_bids_team
    FOREIGN KEY (team_id) REFERENCES public.teams(_id) ON DELETE CASCADE;

ALTER TABLE public.transfers DROP CONSTRAINT IF EXISTS fk_transfers_tournament;
ALTER TABLE public.transfers
    ADD CONSTRAINT fk_transfers_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.tournament_view_logs DROP CONSTRAINT IF EXISTS fk_view_logs_tournament;
ALTER TABLE public.tournament_view_logs
    ADD CONSTRAINT fk_view_logs_tournament
    FOREIGN KEY (tournament_id) REFERENCES public.tournaments(_id) ON DELETE CASCADE;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS fk_tournaments_active_slot;
ALTER TABLE public.tournaments
    ADD CONSTRAINT fk_tournaments_active_slot
    FOREIGN KEY (active_slot_id) REFERENCES public.slots(_id) ON DELETE SET NULL;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS fk_tournaments_current_player;
ALTER TABLE public.tournaments
    ADD CONSTRAINT fk_tournaments_current_player
    FOREIGN KEY (current_bidding_player_id) REFERENCES public.players(_id) ON DELETE SET NULL;
