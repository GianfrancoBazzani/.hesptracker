CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`platform_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`platform_id`) REFERENCES `platform`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `activity` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`actor` text NOT NULL,
	`agent_id` text,
	`type` text NOT NULL,
	`status` text NOT NULL,
	`data` text NOT NULL,
	`request_id` text,
	`reviewed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `activity_user_id_idx` ON `activity` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `activity_agent_id_request_id_uidx` ON `activity` (`agent_id`,`request_id`) WHERE request_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `agent` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`oauth_client_id` text NOT NULL,
	`callsign` text NOT NULL,
	`name` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`removed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_user_id_idx` ON `agent` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_user_id_oauth_client_id_uidx` ON `agent` (`user_id`,`oauth_client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_user_id_callsign_uidx` ON `agent` (`user_id`,`callsign`);--> statement-breakpoint
CREATE TABLE `asset` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`symbol` text NOT NULL,
	`name` text NOT NULL,
	`asset_class` text NOT NULL,
	`owner_user_id` text,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_source_symbol_uidx` ON `asset` (`source`,`symbol`) WHERE owner_user_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `asset_source_symbol_owner_uidx` ON `asset` (`source`,`symbol`,`owner_user_id`) WHERE owner_user_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `exchange_connection` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`encrypted_key` text NOT NULL,
	`encrypted_secret` text NOT NULL,
	`key_version` integer NOT NULL,
	`cursor` text,
	`locked_at` text,
	`last_sync_at` text,
	`last_error` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `exchange_connection_user_id_idx` ON `exchange_connection` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_connection_account_id_uidx` ON `exchange_connection` (`account_id`);--> statement-breakpoint
CREATE TABLE `operation` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`type` text NOT NULL,
	`quantity` text NOT NULL,
	`unit_price` text NOT NULL,
	`fee` text NOT NULL,
	`currency` text NOT NULL,
	`executed_at` text NOT NULL,
	`origin` text NOT NULL,
	`agent_id` text,
	`activity_id` text,
	`external_id` text,
	`note` text,
	`voided_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `operation_user_id_idx` ON `operation` (`user_id`);--> statement-breakpoint
CREATE INDEX `operation_user_id_executed_at_idx` ON `operation` (`user_id`,`executed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `operation_account_id_external_id_uidx` ON `operation` (`account_id`,`external_id`) WHERE external_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `platform` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `platform_slug_uidx` ON `platform` (`slug`);--> statement-breakpoint
CREATE TABLE `price` (
	`asset_id` text NOT NULL,
	`currency` text NOT NULL,
	`date` text NOT NULL,
	`close` text NOT NULL,
	`fetched_at` text NOT NULL,
	PRIMARY KEY(`asset_id`, `currency`, `date`),
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `tool_call` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`tool_name` text NOT NULL,
	`arguments` text NOT NULL,
	`status` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`activity_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tool_call_user_id_idx` ON `tool_call` (`user_id`);--> statement-breakpoint
CREATE INDEX `tool_call_agent_id_created_at_idx` ON `tool_call` (`agent_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`base_currency` text,
	`time_zone` text,
	`locale` text DEFAULT 'en-US' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
