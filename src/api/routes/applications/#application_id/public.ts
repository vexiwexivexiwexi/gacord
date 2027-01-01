import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { DiscordApiErrors } from "@spacebar/util";
import { remoteApplication } from "@spacebar/api/util/utility/remoteApplications";
import { findPublicApplications } from "@spacebar/api/util/handlers/Application";
import { PREMIUM_APPLICATION, PREMIUM_APPLICATION_ID } from "@spacebar/api/util/utility/gifts";

const router = Router({ mergeParams: true });

router.get("/", route({}), async (req: Request, res: Response) => {
    if (req.params.application_id === PREMIUM_APPLICATION_ID) return res.json(PREMIUM_APPLICATION);
    const id = req.params.application_id as string;
    const app = (await findPublicApplications([id]))[0] ?? (await remoteApplication(id));
    if (!app) throw DiscordApiErrors.UNKNOWN_APPLICATION;
    res.json(app);
});

export default router;
