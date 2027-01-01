import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from "typeorm";
import { BaseClassWithoutId } from "./BaseClass";
import { User } from "./User";

export type GorillaStats = {
    resource_contribution: Record<string, number>;
    resource_consumption: Record<string, number>;
    activity_completion: Record<string, number>;
    profession_completion: Record<string, number>;
};

@Entity({
    name: "gorilla_players",
})
export class GorillaPlayer extends BaseClassWithoutId {
    @PrimaryColumn({ type: "int8" })
    user_id: string;

    @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_gorilla_players_user_id" })
    @OneToOne(() => User, { onDelete: "CASCADE" })
    user: User;

    @Column({ type: "varchar", nullable: true })
    crafting_class: string | null;

    @Column({ type: "varchar", nullable: true })
    combat_class: string | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    class_selected_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    gathering_started_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    crafting_started_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    combat_started_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    gathering_ended_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    crafting_ended_at: Date | null;

    @Column({ type: "timestamp with time zone", nullable: true })
    combat_ended_at: Date | null;

    @Column({ type: "integer", default: 0 })
    xp: number;

    @Column({ type: "simple-json" })
    stats: GorillaStats;
}

@Entity({
    name: "gorilla_counters",
})
export class GorillaCounter extends BaseClassWithoutId {
    @PrimaryColumn({ type: "varchar" })
    id: string;

    @Column({ type: "integer", default: 0 })
    count: number;
}
