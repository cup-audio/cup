-- Allows the `unsupported-content-type` failure category. Foreign keys stay enforced inside the
-- migration transaction, so the conversion table and the audio segments referencing it are rebuilt
-- together and renamed into place once the old ones are dropped.
CREATE TABLE `__new_conversions` (
	`conversion_id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`source_url` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`workflow_started_at_ms` integer,
	`status` text NOT NULL,
	`last_started_phase` text,
	`completed_at_ms` integer,
	`title` text,
	`audiobook_reference_json` text,
	`has_cover_image` integer,
	`narration_language` text,
	`measurements_json` text,
	`provider_usage_json` text,
	`failure_category` text,
	`explanation` text,
	`diagnostic_reference` text,
	`cleanup_state` text,
	`stage_started_at_ms` integer,
	`stuck_reported_at_ms` integer,
	CONSTRAINT "conversion_status" CHECK("__new_conversions"."status" IN ('pending', 'ready', 'failed')),
	CONSTRAINT "conversion_phase" CHECK("__new_conversions"."last_started_phase" IN ('conversion-start', 'source-material-preparation', 'narration-content-selection', 'narration-document-creation', 'audio-segment-production', 'audiobook-assembly', 'audiobook-storage', 'finalization')),
	CONSTRAINT "conversion_failure_category" CHECK("__new_conversions"."failure_category" IS NULL OR "__new_conversions"."failure_category" IN ('workflow-start', 'source-preparation', 'unsupported-content-type', 'content-selection', 'content-limit', 'narration-synthesis', 'audiobook-assembly', 'workflow-platform', 'internal')),
	CONSTRAINT "conversion_cleanup_state" CHECK("__new_conversions"."cleanup_state" IS NULL OR "__new_conversions"."cleanup_state" IN ('pending', 'complete', 'cleanup_failed')),
	CONSTRAINT "conversion_reference_json" CHECK("__new_conversions"."audiobook_reference_json" IS NULL OR json_valid("__new_conversions"."audiobook_reference_json")),
	CONSTRAINT "conversion_measurements_json" CHECK("__new_conversions"."measurements_json" IS NULL OR json_valid("__new_conversions"."measurements_json")),
	CONSTRAINT "conversion_usage_json" CHECK("__new_conversions"."provider_usage_json" IS NULL OR json_valid("__new_conversions"."provider_usage_json")),
	CONSTRAINT "conversion_terminal_outcome" CHECK((
        "__new_conversions"."last_started_phase" IS NOT NULL AND (
          ("__new_conversions"."status" = 'pending' AND "__new_conversions"."completed_at_ms" IS NULL AND "__new_conversions"."audiobook_reference_json" IS NULL AND "__new_conversions"."failure_category" IS NULL AND "__new_conversions"."explanation" IS NULL)
          OR ("__new_conversions"."status" = 'ready' AND "__new_conversions"."completed_at_ms" IS NOT NULL AND "__new_conversions"."title" IS NOT NULL AND "__new_conversions"."audiobook_reference_json" IS NOT NULL AND "__new_conversions"."failure_category" IS NULL AND "__new_conversions"."explanation" IS NULL)
          OR ("__new_conversions"."status" = 'failed' AND "__new_conversions"."completed_at_ms" IS NOT NULL AND "__new_conversions"."audiobook_reference_json" IS NULL AND "__new_conversions"."failure_category" IS NOT NULL AND "__new_conversions"."explanation" IS NOT NULL)
        )
      ))
);
--> statement-breakpoint
INSERT INTO `__new_conversions` (
	`conversion_id`, `idempotency_key`, `source_url`, `created_at_ms`, `workflow_started_at_ms`,
	`status`, `last_started_phase`, `completed_at_ms`, `title`, `audiobook_reference_json`,
	`has_cover_image`, `narration_language`, `measurements_json`, `provider_usage_json`,
	`failure_category`, `explanation`, `diagnostic_reference`, `cleanup_state`,
	`stage_started_at_ms`, `stuck_reported_at_ms`
) SELECT
	`conversion_id`, `idempotency_key`, `source_url`, `created_at_ms`, `workflow_started_at_ms`,
	`status`, `last_started_phase`, `completed_at_ms`, `title`, `audiobook_reference_json`,
	`has_cover_image`, `narration_language`, `measurements_json`, `provider_usage_json`,
	`failure_category`, `explanation`, `diagnostic_reference`, `cleanup_state`,
	`stage_started_at_ms`, `stuck_reported_at_ms`
FROM `conversions`;
--> statement-breakpoint
CREATE TABLE `__new_audio_segments` (
	`conversion_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`narration_text_characters` integer NOT NULL,
	`estimated_milliseconds` integer NOT NULL,
	`state` text NOT NULL,
	`actual_milliseconds` integer NOT NULL,
	`charged_milliseconds` integer NOT NULL,
	`operation_id` text NOT NULL,
	PRIMARY KEY(`conversion_id`, `sequence`),
	FOREIGN KEY (`conversion_id`) REFERENCES `__new_conversions`(`conversion_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`operation_id`) REFERENCES `credit_operations`(`operation_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "audio_segment_sequence" CHECK("__new_audio_segments"."sequence" >= 0),
	CONSTRAINT "audio_segment_characters" CHECK("__new_audio_segments"."narration_text_characters" > 0),
	CONSTRAINT "audio_segment_estimate" CHECK("__new_audio_segments"."estimated_milliseconds" > 0),
	CONSTRAINT "audio_segment_duration" CHECK("__new_audio_segments"."charged_milliseconds" >= 0 AND "__new_audio_segments"."charged_milliseconds" <= "__new_audio_segments"."actual_milliseconds"),
	CONSTRAINT "audio_segment_state" CHECK(("__new_audio_segments"."state" = 'settled' AND "__new_audio_segments"."actual_milliseconds" > 0) OR ("__new_audio_segments"."state" IN ('reserved', 'released') AND "__new_audio_segments"."actual_milliseconds" = 0 AND "__new_audio_segments"."charged_milliseconds" = 0))
);
--> statement-breakpoint
INSERT INTO `__new_audio_segments` (
	`conversion_id`, `sequence`, `narration_text_characters`, `estimated_milliseconds`, `state`,
	`actual_milliseconds`, `charged_milliseconds`, `operation_id`
) SELECT
	`conversion_id`, `sequence`, `narration_text_characters`, `estimated_milliseconds`, `state`,
	`actual_milliseconds`, `charged_milliseconds`, `operation_id`
FROM `audio_segments`;
--> statement-breakpoint
DROP TABLE `audio_segments`;
--> statement-breakpoint
DROP TABLE `conversions`;
--> statement-breakpoint
ALTER TABLE `__new_conversions` RENAME TO `conversions`;
--> statement-breakpoint
ALTER TABLE `__new_audio_segments` RENAME TO `audio_segments`;
--> statement-breakpoint
CREATE UNIQUE INDEX `conversions_idempotency_key_unique` ON `conversions` (`idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `audio_segments_operation_id_unique` ON `audio_segments` (`operation_id`);
