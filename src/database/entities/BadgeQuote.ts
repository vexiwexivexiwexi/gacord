import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { BaseClassWithoutId } from "./BaseClass";
import { User } from "./User";

@Entity({
    name: "badge_quotes",
})
export class BadgeQuote extends BaseClassWithoutId {
    @PrimaryColumn({ type: "int8" })
    id: string;

    @Index("IDX_badge_quotes_user_id")
    @Column({ type: "int8" })
    user_id: string;

    @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_badge_quotes_user_id" })
    @ManyToOne(() => User, { onDelete: "CASCADE" })
    user: User;

    @Column({ type: "varchar" })
    amount_sol: string;

    @Column({ type: "varchar", nullable: true })
    amount_usd: string | null;

    @Column({ type: "varchar", nullable: true })
    sol_usd: string | null;

    @Column({ type: "varchar" })
    address: string;

    @Column({ type: "timestamp with time zone" })
    created_at: Date;

    @Index("IDX_badge_quotes_tx_signature", { unique: true })
    @Column({ type: "varchar", nullable: true })
    tx_signature: string | null;
}
