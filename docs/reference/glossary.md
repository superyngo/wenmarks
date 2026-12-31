# Glossary

Terms for this repo's own domain vocabulary.

| Term | Meaning |
|---|---|
| **Backend** | A bookmark service the client reads from and writes to through one interface (Raindrop.io first; Karakeep or others later) |
| **Bookmark** | One saved URL with its title, note and **Tags**; the unit the client classifies. _Avoid_: item, resource, raindrop (except when speaking of the Raindrop API) |
| **Plain tag** | A **Tag** that is one name without a leading `/` (`repo`); it has no place in the tree. UI tag. _Avoid_: keyword tag, label |
| **Path tag** | A **Tag** written as a path with a leading `/`, `/area/sub`; it has a place in the tree, which the client derives from the `/` separators (`taganize-design`). UI path tag. _Avoid_: tag string |
| **Tag** | A **Plain tag** or a **Path tag**. In the tree every prefix of a path tag is one (`/dev`, `/dev/web`), also an ancestor no **Bookmark** carries directly. _Avoid_: folder, node |
| **Keyword** | One name (`web`), as a **Plain tag** or as a segment anywhere in the tree; picked ones filter the list in three groups, 必須, 任一 and 排除. _Avoid_: label |
| **Root** | The top of the tree, over every **Path tag**. It can be selected; with no place selected at all, every **Bookmark** is listed. Its count is every **Bookmark**, untagged ones too. Not a **Tag**: it has no menu and is never stored. UI root |
| **Child tag** | A **Tag** one level below another (`/dev/web` under `/dev`); UI 子 tag. _Avoid_: subfolder, child node |
| **Folder row** | A list row standing for a **Child tag** of the shown **Tag** under 只列這層 (D42); it can be picked, multi-selected and dragged like a bookmark row. UI 資料夾列. Not a side-tree tag row |
| **Empty tag** | A **Tag** with no **Bookmark** under it, kept because it is listed in the **Tag catalog** |
| **Tag catalog** | The client's record of declared **Tags** and their descriptions; it is what keeps an **Empty tag** alive. _Avoid_: meta raindrop (that is how the Raindrop backend stores it) |
| **Collection** | The one group a **Bookmark** belongs to in the backend (a Raindrop collection, a Karakeep list); in wenmarks a read-only filter, never a classification. _Avoid_: folder |
| **Saved query** | The keywords, text and place kept under a name in the **Tag catalog**, listed with their current count. UI 已存查詢. _Avoid_: smart folder |
| **Pivot** | Every tag holding one keyword, re-rooted at it with their descendants merged. UI 彙整. A pivot row is not a **Tag** |
| **Chip** | A picked **Keyword** in the search bar, its group told by its look. The tags on a bookmark row are tag chips |
| **Any group** | The picked **Keywords** of which a **Bookmark** needs at least one. UI 任一. _Avoid_: OR group |
| **Inbox** | The **Bookmarks** with no **Tag** of either kind, shown as `(untagged)`; where bookmarks saved elsewhere wait to be classified. _Avoid_: unsorted (a Raindrop collection) |
| **Destinations** | The block at the top of the left panel that lists the app's screens beside the one view (收件匣, 健康檢查, 設定); one of them is a **Destination**. In Chinese 導覽區. _Avoid_: nav, menu |

## Operations

One UI word per operation, in every menu, hint, toast and dialog (D60).

| Term | UI | Meaning |
|---|---|---|
| **Move** | 移動到… | Replace the shown **Tag** with the target; a **Child tag** moves with its subtree |
| **Add tag** | 加 tag… | Give **Bookmarks** another **Tag** and keep theirs; T, ⌘C ⌘V and a ⇧-drop of bookmarks. _Avoid_: link (for bookmarks) |
| **Link** | 連結到… | Give a **Tag** or **Child tag** a second place: its bookmarks gain the matching paths under the target; the original stays. Bookmarks are never "linked" |
| **Remove** | 移除 | Take the shown **Tag** (in 含子 tag, the tags inside it) off **Bookmarks**; never deletes; Del. _Avoid_: 拿掉, 去掉 |
| **Delete** | 刪除 | Send **Bookmarks** to the Raindrop trash (⌘⌫), or delete a **Tag** with its subtree from every bookmark |
| **Rename** | 重新命名 | Change a **Tag**'s last segment; its child tags follow. _Avoid_: 改名 |
| **Rename everywhere** | 全部重新命名 | Change a **Keyword** in every **Tag** that has it, after a list of them |
| **Describe** | 描述 | Set a **Tag**'s description in the **Tag catalog**. _Avoid_: 說明 |
| **Take out** | 拿掉 | Drop a **Keyword** from the filters; changes them only, never a bookmark |
| **Browse** | 瀏覽 | Move the cursor (↑↓); the hint bar keeps 移動 for **Move** only |
