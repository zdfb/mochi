// Loaded by Pi only for an explicitly granted chat turn.
export default function register(pi) {
  pi.registerMcpServer("mochi", {
    url: process.env.MOCHI_MCP_URL,
    headers: { Authorization: "Bearer " + process.env.MOCHI_MCP_TOKEN },
    exposure: "direct",
  });
}
