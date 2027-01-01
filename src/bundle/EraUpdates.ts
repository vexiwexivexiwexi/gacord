import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SCRIPTS = ["era-client", "last-meadow", "hypesquad"].map((name) => ({ name, file: path.join(__dirname, "..", "..", "scripts", `${name}.js`) }));

export const updateOldClients = () => {
    if (process.env.ERA_AUTO_UPDATE === "false") return;
    for (const { name, file } of SCRIPTS) {
        if (!fs.existsSync(file)) continue;
        const child = spawn(process.execPath, [file, "--outdated"], { stdio: ["ignore", "inherit", "inherit"] });
        child.on("error", (error) => console.error(`[${name}] couldn't start the update`, error.message));
        child.unref();
    }
};
