import { openModal } from "@utils/modal";
import definePlugin from "@utils/types";
import { extractAndLoadChunksLazy, findByPropsLazy, findComponentByCodeLazy } from "@webpack";

import { FosscordAuthor } from "../fosscordCore/shared";

const TEMPLATE_LINK = /^(?:https?:\/\/)?(?:(?:www\.)?discord\.new|[^/\s]+\/template)\/([\w-]+)\/?$/i;

const templateCode = (input: string) => input.trim().match(TEMPLATE_LINK)?.[1] ?? null;

const TemplateActions = findByPropsLazy("resolveGuildTemplate", "loadTemplatesForGuild");
const TemplateWindow = findComponentByCodeLazy("guildTemplate:", "handleSubmit:", '"xxl"');
const loadTemplateWindow = extractAndLoadChunksLazy(
    [".GUILD_TEMPLATE_BROWSER]:{scope:"],
    /\.GUILD_TEMPLATE_BROWSER\]:[\s\S]{0,500}?Promise\.all\(\[(\i\.\i\([^\]]+?)\]\)\.then\(\i\.bind\(\i,(\d+)\)\)/,
);

export default definePlugin({
    name: "FosscordTemplateLinks",
    description: "Opens discord.new and other template links from chat and from the Join a Server box",
    authors: [FosscordAuthor],
    required: true,

    templateCode,

    async openTemplate(input: string, close?: () => void) {
        const code = templateCode(input);
        if (!code) return false;
        const { guildTemplate } = await TemplateActions.resolveGuildTemplate(code);
        if (!guildTemplate || !(await loadTemplateWindow())) return false;
        close?.();
        openModal((props) => <TemplateWindow {...props} guildTemplate={guildTemplate} />);
        return true;
    },

    patches: [
        {
            find: "(invite|template)\\/",
            replacement: [
                {
                    match: /(\i)=(\i)\(window\.GLOBAL_ENV\.GUILD_TEMPLATE_HOST\),/,
                    replace: '$&fcDiscordNew=$2("discord.new"),',
                },
                {
                    match: /(\i\.\i)\.escape\(\i\.host\?\?""\),/,
                    replace: '$&$1.escape("discord.new"),',
                },
                {
                    match: /(?<=\i=(\i)\(\i,(\i)\),\i=)\1\(\i,\2\)(?=,\i=\1\()/,
                    replace: "$&??$1(fcDiscordNew,$2)",
                },
            ],
        },
        {
            find: '"hTKzmak"',
            replacement: [
                {
                    match: /(let (\i)=\i\.trim\(\);if\(""===\2\)return null;)(let \i=\2\.includes\("\/"\))/,
                    replace: "$1if($self.templateCode($2))return $self.templateCode($2);$3",
                },
                {
                    match: /onBack:\i,onCreate:\i,onClose:(\i),[\s\S]{0,1200}?let (\i)=\i\.trim\(\);if\(""===\2\)return void \i\([^;]+?\);/,
                    replace: "$&if(await $self.openTemplate($2,$1))return;",
                },
            ],
        },
        {
            find: "wumpus-friends, hTKzmak",
            replacement: {
                match: /(onBack:\i,onComplete:(\i),[\s\S]{0,600}?useCallback\()(\i=>\{\i\.preventDefault\(\);let (\i)=\i\.trim\(\);if\(""===\4\)return void \i\([^;]+?\);)/,
                replace: "$1async $3if(await $self.openTemplate($4,$2))return;",
            },
        },
    ],
});
