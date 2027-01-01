import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { FieldErrors } from "@spacebar/util";
import { isHouse, setHouse } from "@spacebar/api/util/utility/hypesquad";

const router = Router({ mergeParams: true });

router.post("/", route({ description: "Join a HypeSquad house: `house_id` 1 is Bravery, 2 Brilliance, 3 Balance" }), async (req: Request, res: Response) => {
    const house = req.body?.house_id;
    if (!isHouse(house)) throw FieldErrors({ house_id: { code: "BASE_TYPE_CHOICES", message: "Pick house 1, 2 or 3" } });
    await setHouse(req.user_id, house);
    res.sendStatus(204);
});

router.delete("/", route({ description: "Leave your HypeSquad house" }), async (req: Request, res: Response) => {
    await setHouse(req.user_id, null);
    res.sendStatus(204);
});

export default router;
