import { Paragraph } from "@components/Paragraph";
import definePlugin from "@utils/types";
import { React, useEffect, useState } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";

type Years = { current: string; years: string[] };
type Factory = (key: string, definition: Record<string, unknown>) => unknown;

const FIRST_YEAR = 2015;

const switchTo = (year: string) => {
    document.cookie = `client_era=${year}; path=/; max-age=31536000; samesite=lax`;
    location.assign("/channels/@me");
};

function YearPicker() {
    const [available, setAvailable] = useState<Years | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        fetch("/era/years.json")
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
            .then(setAvailable)
            .catch(() => setFailed(true));
    }, []);

    if (failed) return <Paragraph>The list of years couldn't be loaded. Reload the page to try again.</Paragraph>;
    if (!available) return <Paragraph>Loading…</Paragraph>;

    const last = Number(available.current);
    const years = Array.from({ length: last - FIRST_YEAR + 1 }, (_, index) => String(FIRST_YEAR + index));
    return (
        <div role="radiogroup" aria-label="Client year" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: 8 }}>
            {years.map((year) => {
                const selected = year === available.current;
                const usable = selected || available.years.includes(year);
                return (
                    <button
                        key={year}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={!usable}
                        onClick={() => !selected && switchTo(year)}
                        style={{
                            padding: "12px 8px",
                            borderRadius: 8,
                            border: `2px solid ${selected ? "var(--brand-500, #5865f2)" : "var(--border-subtle, #3f4147)"}`,
                            background: "var(--background-surface-high, #2b2d31)",
                            color: "var(--text-default, #dbdee1)",
                            cursor: usable ? "pointer" : "not-allowed",
                            opacity: usable ? 1 : 0.5,
                        }}
                    >
                        <strong style={{ display: "block", fontSize: 16 }}>{year}</strong>
                        <span style={{ fontSize: 12 }}>{selected ? "In use" : usable ? "Switch" : "Not added"}</span>
                    </button>
                );
            })}
        </div>
    );
}

export default definePlugin({
    name: "FosscordClientYear",
    description: "Adds a Client year section to Appearance settings that switches to the real client from an earlier year",
    authors: [FosscordAuthor],
    required: true,

    category(category: Factory, item: Factory) {
        const picker = item("client_year_picker", { useSearchTerms: () => ["client year", "old client", "2015"], Component: () => <YearPicker /> });
        return category("client_year_category", {
            useTitle: () => "Client year",
            useSubtitle: () => "Use the real client from an earlier year. The page reloads, and you can switch back from the old client's Appearance settings.",
            buildLayout: () => [picker],
        });
    },

    patches: [
        {
            find: ".APPEARANCE_TYPING_INDICATOR_CATEGORY,{useTitle:",
            replacement: {
                match: /(\(0,(\i\.\i)\)\(\i\.\i\.APPEARANCE_TYPING_INDICATOR,\{[\s\S]+?\(0,(\i\.\i)\)\(\i\.\i\.APPEARANCE_TYPING_INDICATOR_CATEGORY,\{[\s\S]+?)(\i=\(0,\i\.\i\)\(\i\.\i\.APPEARANCE_PANEL,\{[\s\S]+?buildLayout:\(\)=>\[\i,)/,
                replace: "$1fcClientYear=$self.category($3,$2),$4fcClientYear,",
            },
        },
    ],
});
