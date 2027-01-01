import { Request, Response, Router } from "express";
import { route } from "@spacebar/api/middlewares";
import { remoteApplication } from "@spacebar/api/util/utility/remoteApplications";
import { findPublicApplications } from "@spacebar/api/util/handlers/Application";

const MAX_REMOTE = 20;
const router = Router({ mergeParams: true });

router.get("/", route({}), async (req: Request, res: Response) => {
    const raw = req.query.application_ids;
    const ids = (Array.isArray(raw) ? raw : [raw])
        .flatMap((x) => String(x ?? "").split(","))
        .filter((id) => /^\d{1,20}$/.test(id))
        .slice(0, 100);
    const local = await findPublicApplications(ids);
    const known = new Set<string>(local.map((app) => app.id));
    const missing = [...new Set(ids)].filter((id) => !known.has(id)).slice(0, MAX_REMOTE);
    const remote = (await Promise.all(missing.map(remoteApplication))).filter((app) => app !== null);
    res.json([...local, ...remote]);
});

export default router;
