import type { MigrationInterface, QueryRunner } from "typeorm";

export class ClearUserTags1795000064173 implements MigrationInterface {
    name = "ClearUserTags1795000064173";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "users" SET "discriminator" = '0' WHERE "bot" = false AND "discriminator" NOT IN ('0', '0000') AND LOWER("username") NOT IN (SELECT LOWER("username") FROM "users" WHERE "bot" = false AND "username" IS NOT NULL GROUP BY LOWER("username") HAVING COUNT(*) > 1)`,
        );
    }

    public async down(): Promise<void> {}
}
