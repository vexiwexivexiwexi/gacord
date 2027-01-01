type LegalSection = { heading: string; rules: string[] };

const CONDUCT: string[] = [
    "Don't threaten, harass or stalk anyone, and don't organize others to do it.",
    "Don't post hate or attack people for who they are.",
    "Don't sexualize anyone under 18, in any form. Accounts that do are removed.",
    "Don't share private information or intimate images of someone without their permission.",
    "Don't pretend to be another person or organization.",
    "Don't scam people, phish for passwords or spread malware.",
    "Don't use the service for anything illegal.",
];

const FAIR_USE: string[] = [
    "Don't spam, mass-create accounts or apps, or fake member counts.",
    "Don't try to break, overload or get around the limits of the service.",
    "If you find a security problem, report it to the staff and don't use it.",
];

export const LEGAL_DEFAULTS: Record<"terms" | "privacy" | "guidelines", LegalSection[]> = {
    terms: [
        {
            heading: "Your account",
            rules: [
                "You must be at least 13, or older if your country asks for more.",
                "Keep your password to yourself. You are responsible for what happens on your account.",
                "You can delete your account at any time in User Settings.",
            ],
        },
        { heading: "What you can't do", rules: CONDUCT },
        { heading: "Fair use", rules: FAIR_USE },
        {
            heading: "What you post",
            rules: [
                "What you post stays yours. You let __INSTANCE_NAME__ store it and show it to the people you share it with.",
                "Only post things you have the right to share.",
                "Staff can remove content, servers and accounts that break these rules.",
            ],
        },
        {
            heading: "The service",
            rules: [
                "__INSTANCE_NAME__ is run independently and isn't affiliated with Discord.",
                "It is provided as it is, and it can change, go down or lose data.",
                "These terms can change. If you keep using the service, the new version applies to you.",
            ],
        },
    ],
    privacy: [
        {
            heading: "What is stored",
            rules: [
                "Your username, your profile and the email address or phone number you add, if you add one.",
                "Your password, as a hash and not as readable text.",
                "The messages and files you send, the servers you join and your settings.",
                "The IP address, the device type and the time of your sign-ins, to protect accounts and stop abuse.",
                "Error details when the app crashes: the page, the error and your browser version.",
            ],
        },
        {
            heading: "Who can see it",
            rules: [
                "People see what you share with them, in line with the channel and your privacy settings.",
                "Staff who run the instance can access stored data to keep the service running and to handle reports.",
                "Messages in text channels and direct messages are not end-to-end encrypted.",
            ],
        },
        {
            heading: "Your choices",
            rules: ["You can edit your profile and delete your messages.", "You can delete your account in User Settings."],
        },
    ],
    guidelines: [
        { heading: "Be decent", rules: CONDUCT },
        { heading: "Play fair", rules: FAIR_USE },
        {
            heading: "When something is wrong",
            rules: [
                "Report messages, people or servers that break these rules from their menu in the app.",
                "Server owners are responsible for keeping their own servers within these rules.",
                "Breaking the rules can lead to a warning, a limit on your account or its removal.",
            ],
        },
    ],
};
