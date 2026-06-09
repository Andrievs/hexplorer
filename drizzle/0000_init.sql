CREATE TABLE `hex_links` (
	`id` text PRIMARY KEY NOT NULL,
	`hex_id` text NOT NULL,
	`target_level_id` text NOT NULL,
	`target_q` integer DEFAULT 0 NOT NULL,
	`target_r` integer DEFAULT 0 NOT NULL,
	`label` text,
	FOREIGN KEY (`hex_id`) REFERENCES `hexes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_level_id`) REFERENCES `levels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hexes` (
	`id` text PRIMARY KEY NOT NULL,
	`level_id` text NOT NULL,
	`q` integer NOT NULL,
	`r` integer NOT NULL,
	`title` text,
	`color` text,
	`icon` text,
	`public_desc` text,
	`private_desc` text,
	`revealed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`level_id`) REFERENCES `levels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hexes_level_q_r` ON `hexes` (`level_id`,`q`,`r`);--> statement-breakpoint
CREATE INDEX `hexes_level` ON `hexes` (`level_id`);--> statement-breakpoint
CREATE TABLE `levels` (
	`id` text PRIMARY KEY NOT NULL,
	`world_id` text NOT NULL,
	`name` text NOT NULL,
	`width` integer DEFAULT 100 NOT NULL,
	`height` integer DEFAULT 100 NOT NULL,
	`focus_q` integer DEFAULT 0 NOT NULL,
	`focus_r` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`world_id`) REFERENCES `worlds`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`hex_id` text NOT NULL,
	`author_id` text NOT NULL,
	`visibility` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`hex_id`) REFERENCES `hexes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notes_hex` ON `notes` (`hex_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE TABLE `world_members` (
	`world_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`world_id`) REFERENCES `worlds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `world_members_world_user` ON `world_members` (`world_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `worlds` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_id` text NOT NULL,
	`root_level_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
