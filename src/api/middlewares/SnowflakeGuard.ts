import { FieldErrors, findDisguisedSnowflake, isDisguisedSnowflake } from "@spacebar/util";
import { NextFunction, Request, Response } from "express";

export const notSnowflake = (field: string) => FieldErrors({ [field]: { code: "NUMBER_TYPE_COERCE", message: "Value is not snowflake." } });

const decoded = (segment: string) => {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
};

export function SnowflakeGuard(req: Request, _res: Response, next: NextFunction) {
    if (req.path.split("/").some((segment) => isDisguisedSnowflake(decoded(segment)))) throw notSnowflake("id");
    const field = findDisguisedSnowflake(req.query) ?? findDisguisedSnowflake(req.body);
    if (field) throw notSnowflake(field);
    next();
}
