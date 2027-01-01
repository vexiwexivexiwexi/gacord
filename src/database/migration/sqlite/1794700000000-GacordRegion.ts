import type { MigrationInterface, QueryRunner } from "typeorm";

export class GacordRegion1794700000000 implements MigrationInterface {
    name = "GacordRegion1794700000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "guilds" SET "region" = 'gacord' WHERE "region" = 'spacebar'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "guilds" SET "region" = 'spacebar' WHERE "region" = 'gacord'`);
    }
}
