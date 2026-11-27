import ts from 'typescript';
import {recoveryTool} from './hermes-guard-policy.mjs';

// Decode only literal arguments. Never execute the submitted JavaScript.
function literal(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) {
    const result = Object.create(null);
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property) ||
          !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) throw Error('Dynamic property');
      result[property.name.text] = literal(property.initializer);
    }
    return result;
  }
  throw Error('Dynamic argument');
}

export function wrappedRecovery(payload, readOnly) {
  const code = payload.tool_input?.code ?? payload.tool_input;
  if (typeof code !== 'string') return false;
  const source = ts.createSourceFile('request.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  if (source.parseDiagnostics.length || !source.statements.length) return false;
  try {
    return source.statements.every(statement => {
      if (!ts.isExpressionStatement(statement)) return false;
      let expression = statement.expression;
      if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression) &&
          expression.expression.text === 'text' && expression.arguments.length === 1) {
        expression = expression.arguments[0];
      }
      if (!ts.isAwaitExpression(expression)) return false;
      const call = expression.expression;
      if (!ts.isCallExpression(call) || call.arguments.length !== 1 ||
          !ts.isPropertyAccessExpression(call.expression) ||
          !ts.isIdentifier(call.expression.expression) || call.expression.expression.text !== 'tools') return false;
      const name = call.expression.name.text;
      const args = literal(call.arguments[0]);
      return recoveryTool(name) || readOnly({...payload, tool_name: name, tool_input: args});
    });
  } catch {
    return false;
  }
}
