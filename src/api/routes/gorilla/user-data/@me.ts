import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { selectClasses, userData } from "@spacebar/api/util/utility/lastMeadow";

const router = Router({ mergeParams: true });

router.get("/", route({ description: "Last Meadow Online: your classes, level and stats" }), async (req: Request, res: Response) => {
    res.json(await userData(req.user_id));
});

router.post("/", route({ description: "Last Meadow Online: pick `crafting_class` and `combat_class`, once an hour" }), async (req: Request, res: Response) => {
    res.json(await selectClasses(req.user_id, req.body ?? {}));
});

export default router;
