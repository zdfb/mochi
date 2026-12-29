export const protocols = { codex: "responses", claude: "messages" };
export function managedProvider(key, value) {
  if (!value.protocol && !value.endpoint) return {};
  if (!Object.hasOwn(protocols, key) || protocols[key] !== value.protocol)
    throw Error("CLI 不支持此协议");
  if (
    !value.model ||
    !value.keychain ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(value.model)
  )
    throw Error("托管服务需指定模型和钥匙串账号");
  const url = new URL(value.endpoint);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href)
  )
    throw Error("请使用 HTTPS 或本机回环地址，禁止内嵌凭据和查询参数");
  return {
    protocol: value.protocol,
    endpoint: url.href.replace(/\/+$/, ""),
    vision: value.vision === "on" || value.vision === true,
  };
}
