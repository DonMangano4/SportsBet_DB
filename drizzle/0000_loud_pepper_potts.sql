CREATE TABLE `lessons` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_email` text NOT NULL,
	`selection_id` integer,
	`category` text NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`selection_id`) REFERENCES `selections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `selections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`sport` text NOT NULL,
	`event_name` text NOT NULL,
	`market_type` text NOT NULL,
	`direction` text,
	`line` real,
	`selection_label` text NOT NULL,
	`odds` real NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`score` text,
	`confidence` integer,
	`value_score` integer,
	`rationale` text,
	`builder_components` text,
	FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_email` text NOT NULL,
	`external_id` text,
	`ticket_date` text NOT NULL,
	`ticket_time` text,
	`title` text NOT NULL,
	`sport` text DEFAULT 'Football' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`total_odds` real NOT NULL,
	`stake` real,
	`source` text DEFAULT 'manual' NOT NULL,
	`note` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_tickets_owner_external_id` ON `tickets` (`owner_email`,`external_id`);