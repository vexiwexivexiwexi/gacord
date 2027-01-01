import type { MigrationInterface, QueryRunner } from "typeorm";

export class TypingIndicatorStyle1795100000000 implements MigrationInterface {
    name = "TypingIndicatorStyle1795100000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        const columns: { name: string }[] = await queryRunner.query(`PRAGMA table_info("users")`);
        if (!columns.some(({ name }) => name === "typing_indicator_style")) await queryRunner.query(`ALTER TABLE "users" ADD COLUMN "typing_indicator_style" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "typing_indicator_style"`);
    }
}
