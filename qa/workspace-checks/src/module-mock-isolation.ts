import ts from "typescript";

export type VitestPackage = {
  name: string;
  directory: string;
  sourceFiles: string[];
  readFile: (relativePath: string) => Promise<string>;
  vitestConfigFiles: string[];
  isIsolated: (configFile: string) => Promise<boolean>;
};

const MODULE_MOCK_METHODS = new Set(["mock", "doMock"]);
const MODULE_MOCK_TEXT = /\bvi\s*\.\s*(?:mock|doMock)\b/;
const LIST_FORMAT = new Intl.ListFormat("en-GB", { type: "conjunction" });

export async function findModuleMockIsolationProblems(
  packages: VitestPackage[],
): Promise<string[]> {
  const problems: string[] = [];

  for (const vitestPackage of packages) {
    const methods = new Set<string>();
    const mockingFiles: string[] = [];
    for (const file of vitestPackage.sourceFiles) {
      const fileMethods = findModuleMockMethods(file, await vitestPackage.readFile(file));
      if (fileMethods.length > 0) {
        mockingFiles.push(`${vitestPackage.directory}/${file}`);
        fileMethods.forEach((method) => methods.add(method));
      }
    }
    if (mockingFiles.length === 0) {
      continue;
    }

    for (const configFile of vitestPackage.vitestConfigFiles) {
      if (!(await vitestPackage.isIsolated(configFile))) {
        problems.push(
          `\`${vitestPackage.name}\` calls ${LIST_FORMAT.format([...methods].map((method) => `\`vi.${method}\``))} in ${LIST_FORMAT.format(mockingFiles)}, but ${vitestPackage.directory}/${configFile} runs test files without isolation; set \`test.isolate: true\` there, because test files that share a worker share loaded modules, so a mock has no effect once another file in the worker loaded the real module.`,
        );
      }
    }
  }
  return problems;
}

function findModuleMockMethods(filePath: string, text: string): string[] {
  if (!MODULE_MOCK_TEXT.test(text)) {
    return [];
  }

  const methods: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "vi" &&
      MODULE_MOCK_METHODS.has(node.expression.name.text)
    ) {
      methods.push(node.expression.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest));
  return methods;
}
