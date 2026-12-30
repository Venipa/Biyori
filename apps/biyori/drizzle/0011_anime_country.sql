ALTER TABLE `anime` ADD `country` text;--> statement-breakpoint
DELETE FROM `app_setting` WHERE `key` LIKE 'anilist.listSyncedAt.%';