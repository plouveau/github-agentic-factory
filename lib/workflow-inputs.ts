import { parseDocument } from "yaml";
import { MAX_WORKFLOW_SOURCE_BYTES } from "./workflow-parser.ts";

export type WorkflowInput = { name: string; description: string; type: "string" | "boolean" | "choice" | "number" | "environment"; required: boolean; defaultValue?: string; options: string[] };

export function workflowInputs(source: string): WorkflowInput[] | null {
  if (source.length > MAX_WORKFLOW_SOURCE_BYTES) throw new Error("Définition de workflow trop volumineuse.");
  const document = parseDocument(source, { uniqueKeys: true });
  if (document.errors.length) throw new Error("Définition YAML du workflow invalide.");
  const workflow = document.toJS({ maxAliasCount: 0 }) as unknown;
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) throw new Error("Définition du workflow invalide.");
  const on = (workflow as Record<string, unknown>).on;
  if (on === "workflow_dispatch" || (Array.isArray(on) && on.includes("workflow_dispatch"))) return [];
  if (!on || typeof on !== "object" || Array.isArray(on) || !Object.hasOwn(on, "workflow_dispatch")) return null;
  const dispatch = (on as Record<string, unknown>).workflow_dispatch;
  if (dispatch === null) return [];
  if (!dispatch || typeof dispatch !== "object" || Array.isArray(dispatch)) throw new Error("Configuration workflow_dispatch invalide.");
  const inputs = (dispatch as Record<string, unknown>).inputs;
  if (inputs === undefined || inputs === null) return [];
  if (typeof inputs !== "object" || Array.isArray(inputs) || Object.keys(inputs).length > 25) throw new Error("Paramètres workflow_dispatch invalides.");
  return Object.entries(inputs).map(([name, value]) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Paramètre de workflow invalide.");
    const input = value as Record<string, unknown>;
    const type = input.type ?? "string";
    if (!["string", "boolean", "choice", "number", "environment"].includes(String(type)) || typeof type !== "string") throw new Error("Type de paramètre non pris en charge.");
    if (input.required !== undefined && typeof input.required !== "boolean") throw new Error("Paramètre required invalide.");
    if (input.description !== undefined && typeof input.description !== "string") throw new Error("Description de paramètre invalide.");
    if (input.default !== undefined && !["string", "number", "boolean"].includes(typeof input.default)) throw new Error("Valeur par défaut invalide.");
    if (type === "choice" && (!Array.isArray(input.options) || input.options.length === 0 || !input.options.every((option) => typeof option === "string" || typeof option === "number"))) throw new Error("Options de paramètre invalides.");
    return {
      name, description: (input.description as string | undefined) ?? "", type: type as WorkflowInput["type"],
      required: input.required === true, defaultValue: input.default === undefined ? undefined : String(input.default),
      options: type === "choice" ? (input.options as (string | number)[]).map(String) : [],
    };
  });
}

export function validateInputs(schema: WorkflowInput[], supplied: Record<string, string>): Record<string, string> {
  if (Object.keys(supplied).some((name) => !schema.some((input) => input.name === name))) throw new Error("Paramètre de workflow inconnu.");
  const result: Record<string, string> = Object.create(null);
  for (const input of schema) {
    const value = supplied[input.name];
    if (value === undefined || (value === "" && (input.type !== "string" || input.required))) {
      if (input.required && input.defaultValue === undefined) throw new Error(`Le paramètre ${input.name} est obligatoire.`);
      continue;
    }
    if (input.type === "boolean" && value !== "true" && value !== "false") throw new Error(`Valeur booléenne invalide pour ${input.name}.`);
    if (input.type === "choice" && !input.options.includes(value)) throw new Error(`Choix invalide pour ${input.name}.`);
    if (input.type === "number" && (!Number.isFinite(Number(value)) || !value.trim())) throw new Error(`Nombre invalide pour ${input.name}.`);
    result[input.name] = value;
  }
  if (JSON.stringify(result).length > 65_535) throw new Error("Paramètres trop volumineux.");
  return result;
}
