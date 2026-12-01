#!/usr/bin/env node
import { loadConfig } from "./config.ts";
import { checkOnce } from "./checker.ts";

interface CliArgs {
	config?: string;
	check?: boolean;
	help?: boolean;
}

function parseArgs(argv: string[]): CliArgs {
	const args: CliArgs = {};
	for (let i = 0; i < argv.length; i++) {
		switch (argv[i]) {
			case "--config":
			case "-c":
				args.config = argv[++i];
				break;
			case "--check":
				args.check = true;
				break;
			case "--help":
			case "-h":
				args.help = true;
				break;
		}
	}
	return args;
}

function usage(): void {
	console.log(`Usage: doctolib-checker [options]

Options:
  -c, --config <path>   Path to JSON config (default: ./doctolib-checker.json)
      --check           Validate config, run a single pass, then exit
  -h, --help            Show this help

Providers and notifiers are configured in the JSON config file.
`);
}

async function main(): Promise<void> {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		usage();
		return;
	}

	const config = loadConfig(args.config);

	// Single-pass model: the GitHub scheduler (or cron) invokes us per run.
	await checkOnce(config);
}

main().catch((error) => {
	console.error(`Fatal: ${error instanceof Error ? error.message : String(error)}`);
	process.exit(1);
});