# Gacord

A self-hosted chat server that speaks Discord's API, written in TypeScript and run with Bun. It serves a patched copy of the Discord web client that you download when you build it.

Gacord is early alpha and only fit for testing.

## Self-hosting

You need a Linux host with Docker, a domain pointing at it and a public IPv4 address for voice. Follow the [setup guide](docs/self-hosting/setup.md), or the [native Linux guide](docs/self-hosting/native.md) to run it under systemd. [docs/README.md](docs/README.md) lists every other page.

## Contributing

Read [CONTRIBUTING.MD](CONTRIBUTING.MD) for the conventions and the commands to run before pushing.

## License

AGPL-3.0-only, see [LICENSE](LICENSE). Code inherited from before this fork is by [Spacebar](https://github.com/spacebarchat/server) and its contributors.
