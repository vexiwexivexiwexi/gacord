import type { MigrationInterface, QueryRunner } from "typeorm";

const hasColumn = async (queryRunner: QueryRunner, table: string, column: string): Promise<boolean> =>
    (await queryRunner.query(`PRAGMA table_info("${table}")`)).some((row: { name: string }) => row.name === column);

export class BadgePayments1794600018273 implements MigrationInterface {
    name = "BadgePayments1794600018273";

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!(await hasColumn(queryRunner, "badge_orders", "payment_verified_at"))) await queryRunner.query(`ALTER TABLE "badge_orders" ADD COLUMN "payment_verified_at" datetime`);
        if (!(await hasColumn(queryRunner, "users", "booster_since"))) await queryRunner.query(`ALTER TABLE "users" ADD COLUMN "booster_since" datetime`);
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "badge_quotes" ("id" bigint PRIMARY KEY NOT NULL, "user_id" bigint NOT NULL, "amount_sol" varchar NOT NULL, "amount_usd" varchar, "sol_usd" varchar, "address" varchar NOT NULL, "created_at" datetime NOT NULL, "tx_signature" varchar, CONSTRAINT "FK_badge_quotes_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
        );
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_badge_quotes_user_id" ON "badge_quotes" ("user_id")`);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_badge_quotes_tx_signature" ON "badge_quotes" ("tx_signature")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "badge_quotes"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "booster_since"`);
        await queryRunner.query(`ALTER TABLE "badge_orders" DROP COLUMN "payment_verified_at"`);
    }
}
