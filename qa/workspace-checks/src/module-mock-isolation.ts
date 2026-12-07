import ts from "typescript";
import { configDefaults } from "vitest/config";

export type VitestTestOptions = {
  isolate?: boolean | undefined;
  projects?: unknown[] | undefined;
};

export type WorkspacePackage = {
  name: string;
  directory: string;
  sourceFiles: string[];
  readFile: (relativePath: string) => Promise<string>;
  readVitestTestOptions: (configFile: string) => Promise<VitestTestOptions>;
};

const MODULE_MOCK_METHODS = ["mock", "doMock"];
const POSSIBLE_MODULE_MOCK = new RegExp(
  String.raw`\bvi\s*\.\s*(?:${MODULE_MOCK_METHODS.join("|")})\b`,
);
const VITEST_CONFIG_FILE = /^vitest(?:\.[\w-]+)?\.config\.[cm]?[jt]s$/;
const LIST_FORMAT = new Intl.ListFormat("en-GB", { type: "conjunction" });

export async function findModuleMockIsolationProblems(
  packages: WorkspacePackage[],
): Promise<string[]> {
  const problems: string[] = [];

  for (const workspacePackage of packages) {
    const methods = new Set<string>();
    const mockingFiles: string[] = [];
    for (const file of workspacePackage.sourceFiles) {
      const fileMethods = findModuleMockMethods(file, await workspacePackage.readFile(file));
      if (fileMethods.length > 0) {
        mockingFiles.push(`${workspacePackage.directory}/${file}`);
        fileMethods.forEach((method) => methods.add(method));
      }
    }
    if (mockingFiles.length === 0) {
      continue;
    }

    const mockCalls = `\`${workspacePackage.name}\` calls ${LIST_FORMAT.format([...methods].map((method) => `\`vi.${method}\``))} in ${LIST_FORMAT.format(mockingFiles)}`;
    const configFiles = workspacePackage.sourceFiles.filter((file) =>
      VITEST_CONFIG_FILE.test(file),
    );
    for (const configFile of configFiles) {
      const configPath = `${workspacePackage.directory}/${configFile}`;
      const options = await workspacePackage.readVitestTestOptions(configFile);
      if (options.projects !== undefined) {
        problems.push(
          `${mockCalls}, but ${configPath} defines \`test.projects\`, whose isolation this check does not read; extend the check to read each project's \`test.isolate\`.`,
        );
      } else if (!(options.isolate ?? configDefaults.isolate)) {
        problems.push(
          `${mockCalls}, but ${configPath} runs test files without isolation; set \`test.isolate: true\` there.`,
        );
      }
    }
  }
  return problems;
}

function findModuleMockMethods(filePath: string, text: string): string[] {
  if (!POSSIBLE_MODULE_MOCK.test(text)) {
    return [];
  }

  const methods: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "vi" &&
      MODULE_MOCK_METHODS.includes(node.expression.name.text)
    ) {
      methods.push(node.expression.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest));
  return methods;
}
