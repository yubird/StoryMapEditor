export const MIN_MCP_PORT = 1024;
export const MAX_MCP_PORT = 65535;
export const DEFAULT_MCP_PORT = 39291;

/**
 * MCPが待受に使用できるポート番号か判定する。
 * @param value 検証する値
 * @returns 許容範囲内の整数ならtrue
 */
export function validMcpPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_MCP_PORT && value <= MAX_MCP_PORT;
}
