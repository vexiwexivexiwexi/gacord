import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { badgeStoreSettings, updateBadgeStore } from "@spacebar/api/util/utility/badgeStore";

const router = Router({ mergeParams: true });

router.get(
    "/",
    route({ right: "OPERATOR", spacebarOnly: true, description: "The badge store's payment address, prices and which badges are for sale" }),
    async (req: Request, res: Response) => {
        res.json(await badgeStoreSettings());
    },
);

router.patch(
    "/",
    route({
        right: "OPERATOR",
        spacebarOnly: true,
        description: "Change the badge store. Body: any of `{ enabled, sol_address, price_usd, fixed_price_sol, not_for_sale }`, where `not_for_sale` is a list of badge ids.",
    }),
    async (req: Request, res: Response) => {
        const before = await badgeStoreSettings();
        const after = await updateBadgeStore(req.body ?? {});
        if (before.sol_address !== after.sol_address) console.log(`[Badge store] ${req.user_id} changed the payment address from ${before.sol_address} to ${after.sol_address}`);
        res.json(after);
    },
);

export default router;
