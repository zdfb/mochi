export const modes = ["Chat", "Quick", "Task", "Spec"];
export function recommend(text) {
  const q = text.trim();
  if (!q) return "Spec";
  if (
    /^(解释|分析一下|讨论|请问|为什么|如何|怎么|what\b|why\b|how\b|explain\b|discuss\b)/i.test(
      q,
    ) ||
    /仅讨论|不要修改|只读分析/.test(q)
  )
    return "Chat";
  if (
    q.length > 180 ||
    /架构|迁移|跨模块|权限|安全|数据库|重构|新系统|兼容|协议|支付|登录|认证|migration|schema|security|auth\b|refactor|breaking change/i.test(
      q,
    )
  )
    return "Spec";
  if (
    q.length <= 80 &&
    /错别字|拼写|文案|颜色|字号|间距|注释|typo|spelling|padding|margin|font size/i.test(
      q,
    )
  )
    return "Quick";
  if (/[?？]$/.test(q) && !/实现|修改|修复|开发|增加|添加|更新/.test(q))
    return "Chat";
  return "Task";
}
