import type { MigrationInterface, QueryRunner } from "typeorm";

export class TypingIndicatorStyle1795100000000 implements MigrationInterface {
    name = "TypingIndicatorStyle1795100000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "typing_indicator_style" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "typing_indicator_style"`);
    }
}
