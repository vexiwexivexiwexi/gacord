import { FormSwitch } from "@components/FormSwitch";
import { Link } from "@components/Link";
import { Paragraph } from "@components/Paragraph";
import definePlugin from "@utils/types";
import { useEffect, useState } from "@webpack/common";
import type { ComponentType } from "react";

import { FosscordAuthor } from "../fosscordCore/shared";
import { bridgeStatus, BridgeStatus, isBuiltIn, isEnabled, setEnabled, startBridge, stopBridge, subscribe } from "./bridge";

const STATUS_TEXT: Record<BridgeStatus, string> = {
    off: "",
    searching: "Not connected. Start arRPC on this computer and this page connects by itself.",
    connected: "Connected. Games and apps you open on this computer show on your profile.",
};

function GameSwitch() {
    const [, refresh] = useState(0);
    useEffect(() => subscribe(() => refresh((count) => count + 1)), []);
    return (
        <div style={{ marginBottom: 24 }}>
            <FormSwitch
                title="Show games and apps from this computer"
                description={
                    isBuiltIn ? (
                        "The app finds the games and apps you open on this computer and shows them on your profile."
                    ) : (
                        <>
                            A browser can't see your games, so a small free program called <Link href="https://github.com/OpenAsar/arrpc#readme">arRPC</Link> has to run next to it.
                            Install Node.js, run <code>npx arrpc</code> and leave it open. If your browser asks to access apps on this device, allow it.
                        </>
                    )
                }
                value={isEnabled()}
                onChange={setEnabled}
                hideBorder
            />
            {isEnabled() && <Paragraph role="status">{STATUS_TEXT[bridgeStatus()]}</Paragraph>}
        </div>
    );
}

export default definePlugin({
    name: "FosscordRichPresence",
    description: "Shows games and apps on this computer as your activity, through a local arRPC server.",
    authors: [FosscordAuthor],
    required: true,

    withGameSwitch(setting: { Component: ComponentType }) {
        const Original = setting.Component;
        return {
            ...setting,
            Component: () => (
                <>
                    <GameSwitch />
                    <Original />
                </>
            ),
        };
    },

    start: startBridge,
    stop: stopBridge,

    patches: [
        {
            find: ".ACTIVITY_PRIVACY_PER_GUILD_SETTING,{",
            replacement: {
                match: /(\(0,\i\.\i\))\((\i\.\i\.ACTIVITY_PRIVACY_PER_GUILD_SETTING),\{/,
                replace: "((key,setting)=>$1(key,$self.withGameSwitch(setting)))($2,{",
            },
        },
    ],
});
