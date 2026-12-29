// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { QueryField } from "./field.tsx";
import { DesktopShell, ListHeader, Sidebar } from "./shell.tsx";
import { Button } from "./button.tsx";
import { TagChip } from "./tag.tsx";
import { rowFill } from "./tree.tsx";
import { FINDINGS } from "../sample.ts";

/// The health list with one finding focused (by its first tag, or its check name) and its detail.
export function HealthView(props: { selected: string; detail?: Markup; layer?: Markup; bulk?: number }): Markup {
  return (
    <DesktopShell
      query={<QueryField state="empty" width="w-96" />}
      sidebar={<Sidebar active="health" />}
      hints={[["↑↓", "瀏覽"], ["Enter", "執行建議的操作"], ["/", "搜尋"]]}
      detail={props.detail}
      layer={props.layer}
    >
      <ListHeader
        path={["健康檢查"]}
        trailing={<span class="text-caption text-muted">{FINDINGS.length} 個發現 · 上次檢查 2 分鐘前</span>}
      />
      {FINDINGS.map((finding) => (
        <div
          class={`flex h-10 shrink-0 items-center gap-3 border-b border-border px-3 ${
            rowFill(finding.check === props.selected || finding.tags[0] === props.selected ? "focus" : "default")
          }`}
        >
          <span class="w-40 shrink-0 truncate text-caption font-medium text-muted">{finding.check ?? ""}</span>
          <div class="flex min-w-0 flex-1 items-center gap-1">
            {finding.tags.map((tag) => <TagChip path={tag} />)}
            {finding.note ? <span class="truncate text-caption text-muted">{finding.note}</span> : ""}
          </div>
          {props.bulk && finding.check === "空標籤"
            ? <Button label={`清除全部空標籤（${props.bulk}）…`} tone="secondary" />
            : ""}
          <Button label={finding.action} tone="secondary" />
        </div>
      ))}
    </DesktopShell>
  );
}
