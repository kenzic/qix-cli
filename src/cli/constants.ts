import { createRequire } from "node:module";

export const VERSION = createRequire(import.meta.url)("../../package.json")
  .version as string;
export const HELP_EXAMPLES = `
Examples:
  qix make backup --template
  qix add ./deploy.sh
  qix search deploy --json
  qix run deploy --env staging
  source <(qix completion bash)
`;
