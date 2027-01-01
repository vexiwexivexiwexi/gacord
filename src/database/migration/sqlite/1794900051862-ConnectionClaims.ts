import type { MigrationInterface, QueryRunner } from "typeorm";

export class ConnectionClaims1794900051862 implements MigrationInterface {
    name = "ConnectionClaims1794900051862";

    public async up(queryRunner: QueryRunner): Promise<void> {
        const columns: { name: string }[] = await queryRunner.query(`PRAGMA table_info("connected_accounts")`);
        if (!columns.some(({ name }) => name === "claim_key")) await queryRunner.query(`ALTER TABLE "connected_accounts" ADD COLUMN "claim_key" varchar`);
        await queryRunner.query(
            `UPDATE "connected_accounts" SET "claim_key" = "type" || ':id:' || "external_id" WHERE "claim_key" IS NULL AND "id" IN (SELECT MIN("id") FROM "connected_accounts" GROUP BY "type", "external_id")`,
        );
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_connected_accounts_claim_key" ON "connected_accounts" ("claim_key")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_connected_accounts_claim_key"`);
        await queryRunner.query(`ALTER TABLE "connected_accounts" DROP COLUMN "claim_key"`);
    }
}
