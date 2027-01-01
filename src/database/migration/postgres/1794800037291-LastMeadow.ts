import type { MigrationInterface, QueryRunner } from "typeorm";

export class LastMeadow1794800037291 implements MigrationInterface {
    name = "LastMeadow1794800037291";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "gorilla_players" ("user_id" bigint PRIMARY KEY NOT NULL, "crafting_class" character varying, "combat_class" character varying, "class_selected_at" TIMESTAMP WITH TIME ZONE, "gathering_started_at" TIMESTAMP WITH TIME ZONE, "crafting_started_at" TIMESTAMP WITH TIME ZONE, "combat_started_at" TIMESTAMP WITH TIME ZONE, "gathering_ended_at" TIMESTAMP WITH TIME ZONE, "crafting_ended_at" TIMESTAMP WITH TIME ZONE, "combat_ended_at" TIMESTAMP WITH TIME ZONE, "xp" integer NOT NULL DEFAULT 0, "stats" text NOT NULL, CONSTRAINT "FK_gorilla_players_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE)`,
        );
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS "gorilla_counters" ("id" character varying PRIMARY KEY NOT NULL, "count" integer NOT NULL DEFAULT 0)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "gorilla_counters"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "gorilla_players"`);
    }
}
