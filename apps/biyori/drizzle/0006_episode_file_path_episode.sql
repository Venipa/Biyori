DROP INDEX `episode_file_path_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `episode_file_path_episode_idx` ON `episode_file` (`path`,`episode`);