CREATE TABLE `shadow_picks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_email` text NOT NULL,
	`pick_key` text NOT NULL,
	`pick_date` text NOT NULL,
	`source` text DEFAULT 'shortlist' NOT NULL,
	`sport` text NOT NULL,
	`league` text,
	`event_id` text,
	`event_name` text NOT NULL,
	`market_type` text NOT NULL,
	`direction` text,
	`line` real,
	`selection_label` text NOT NULL,
	`odds` real NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`model_probability` real,
	`market_probability` real,
	`closing_odds` real,
	`kickoff` text,
	`created_at` text NOT NULL,
	`settled_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_shadow_picks_owner_key` ON `shadow_picks` (`owner_email`,`pick_key`);