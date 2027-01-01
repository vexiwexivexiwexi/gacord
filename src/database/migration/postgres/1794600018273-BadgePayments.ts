import type { MigrationInterface, QueryRunner } from "typeorm";

export class BadgePayments1794600018273 implements MigrationInterface {
    name = "BadgePayments1794600018273";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "badge_orders" ADD COLUMN IF NOT EXISTS "payment_verified_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "booster_since" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "badge_quotes" ("id" bigint PRIMARY KEY NOT NULL, "user_id" bigint NOT NULL, "amount_sol" character varying NOT NULL, "amount_usd" character varying, "sol_usd" character varying, "address" character varying NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL, "tx_signature" character varying, CONSTRAINT "FK_badge_quotes_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
        );
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_badge_quotes_user_id" ON "badge_quotes" ("user_id")`);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_badge_quotes_tx_signature" ON "badge_quotes" ("tx_signature")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "badge_quotes"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "booster_since"`);
        await queryRunner.query(`ALTER TABLE "badge_orders" DROP COLUMN IF EXISTS "payment_verified_at"`);
    }
}
