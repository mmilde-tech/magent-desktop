/** Match session workspace paths (Windows drive casing, slashes). */
export function workspacePathKey(path: string): string {
  const p = path.trim().replace(/\//g, "\\");
  if (!p) return "";
  return p.replace(/\\/g, "/").toLowerCase();
}

export function sameWorkspace(a: string, b: string): boolean {
  return workspacePathKey(a) === workspacePathKey(b);
}