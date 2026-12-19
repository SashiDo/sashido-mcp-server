import { ToolContext, ToolServer } from "../../context.js";
import { z } from "zod";
import { SashidoClient } from "../../client/sashido.js";
import { redactEnvVars } from "./sensitive.js";

export function registerEnvTools(server: ToolServer, ctx: ToolContext): void {
  const getAuthFromRequest = (_args?: unknown, _extra?: unknown): string => ctx.token;
  // List Environment Variables
  // SECURITY: Redacts values of sensitive env vars
  server.tool(
    "list_env_vars",
    "An app's environment variables (process.env in its cloud code). Values that look secret are redacted; the public ones every client app is shipped with (the app ID, the client and JavaScript keys) are shown, and get_app gives them too. Use it to check what the cloud code is configured with.",
    {
      appObjectId: z.string().describe("The application object ID"),
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);

      const envVars = await client.listEnvVars(args.appObjectId);

      // Redact sensitive values before returning
      const redactedEnvVars = redactEnvVars(envVars);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(redactedEnvVars, null, 2),
          },
        ],
      };
    },
  );

  // Set Environment Variable
  server.tool(
    "set_env_var",
    "Set or change an environment variable of an app (process.env in its cloud code): configuration that is not secret, e.g. a mode, an address, a limit. Never a key, a password or a token: the person sets those themselves in the SashiDo Dashboard under Runtime › Environment Variables, so the value does not pass through you; do not ask them to tell it to you. The app is redeployed: follow with wait_for_deployment.",
    {
      appObjectId: z.string().describe("The application object ID"),
      name: z.string().describe("Environment variable name"),
      value: z.string().describe("Environment variable value"),
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);

      // Get current env vars
      const currentEnvVars = await client.listEnvVars(args.appObjectId);

      // Update or add the new variable
      const envIndex = currentEnvVars.findIndex((e) => e.name === args.name);
      if (envIndex >= 0) {
        currentEnvVars[envIndex] = { name: args.name, value: args.value };
      } else {
        currentEnvVars.push({ name: args.name, value: args.value });
      }

      await client.updateEnvVars(args.appObjectId, currentEnvVars);

      return {
        content: [
          {
            type: "text" as const,
            text: `Environment variable ${args.name} set successfully`,
          },
        ],
      };
    },
  );

  // Delete Environment Variable
  server.tool(
    "delete_env_var",
    "Remove an environment variable from an app. The app is redeployed, and cloud code that reads the variable gets undefined.",
    {
      appObjectId: z.string().describe("The application object ID"),
      name: z.string().describe("Environment variable name to delete"),
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);

      // Get current env vars and remove the specified one
      const currentEnvVars = await client.listEnvVars(args.appObjectId);
      const filteredEnvVars = currentEnvVars.filter(
        (e) => e.name !== args.name,
      );

      if (filteredEnvVars.length === currentEnvVars.length) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Environment variable ${args.name} not found`,
            },
          ],
        };
      }

      await client.updateEnvVars(args.appObjectId, filteredEnvVars);

      return {
        content: [
          {
            type: "text" as const,
            text: `Environment variable ${args.name} deleted successfully`,
          },
        ],
      };
    },
  );
}
