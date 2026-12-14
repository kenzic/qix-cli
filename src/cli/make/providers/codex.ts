import type { MakeProvider } from "../types.js";
import { launchProvider } from "./launch.js";

export const codexProvider: MakeProvider = {
  id: "codex",
  description: "Codex CLI",
  async launch({ prompt, request, cwd }) {
    return launchProvider(
      "codex",
      "QIX_MAKE_CODEX_BIN",
      [`${prompt}\n\n${request}`],
      cwd,
    );
  },
};
