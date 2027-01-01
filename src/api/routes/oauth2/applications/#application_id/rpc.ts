import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { DiscordApiErrors } from "@spacebar/util";
import { remoteApplication } from "@spacebar/api/util/utility/remoteApplications";
import { findPublicApplications } from "@spacebar/api/util/handlers/Application";

const router = Router({ mergeParams: true });

router.get("/", route({}), async (req: Request, res: Response) => {
    const id = req.params.application_id as string;
    const app = (await findPublicApplications([id]))[0] ?? (await remoteApplication(id));
    if (!app) throw DiscordApiErrors.UNKNOWN_APPLICATION;
    res.json({ ...app, rpc_origins: [] });
});

export default router;
