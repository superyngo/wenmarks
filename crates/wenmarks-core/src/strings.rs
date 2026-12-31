//! Every user-facing string the core produces (spec §3.1: the core owns them), in the four
//! languages of spec §8.10. Texts the design pages show are copied from
//! `design/system/pages/*.tsx` and `design/system/sample.ts` (繁體中文); 简体中文 uses mainland
//! terms, not a character conversion.
//!
//! The language is ambient: [`set_lang`] sets it for the current thread and every function here
//! reads it. The Session sets it at each entry point from the account setting or the browser.

use std::cell::Cell;

use serde::{Deserialize, Serialize};

use crate::backend::{BackendError, subtree_move};
use crate::catalog::{CATALOG_LIMIT, CATALOG_TITLE};
use crate::health::Check;
use crate::ops::{Edit, Op, PathErrorKind, Refusal};
use crate::query::QueryError;
use crate::sync::SyncError;

/// A client language (spec §8.10).
#[derive(
    Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
pub enum Lang {
    #[default]
    #[serde(rename = "zh-Hant")]
    ZhHant,
    #[serde(rename = "zh-Hans")]
    ZhHans,
    #[serde(rename = "en")]
    En,
    #[serde(rename = "ja")]
    Ja,
}

impl Lang {
    /// 跟瀏覽器: the first of `navigator.languages` that matches; `zh-Hans`, `zh-CN`, `zh-SG` give
    /// 简体中文, any other `zh` 繁體中文; no match gives 繁體中文.
    pub fn from_browser(languages: &[String]) -> Lang {
        for tag in languages {
            let t = tag.to_ascii_lowercase().replace('_', "-");
            let mut parts = t.split('-');
            match parts.next() {
                Some("zh") => {
                    let rest: Vec<&str> = parts.collect();
                    if rest.contains(&"hant") {
                        return Lang::ZhHant;
                    }
                    if rest.iter().any(|p| matches!(*p, "hans" | "cn" | "sg")) {
                        return Lang::ZhHans;
                    }
                    return Lang::ZhHant;
                }
                Some("ja") => return Lang::Ja,
                Some("en") => return Lang::En,
                _ => {}
            }
        }
        Lang::ZhHant
    }
}

thread_local! {
    static LANG: Cell<Lang> = const { Cell::new(Lang::ZhHant) };
}

/// Sets the language of every string this thread produces.
pub fn set_lang(l: Lang) {
    LANG.with(|c| c.set(l));
}

pub fn lang() -> Lang {
    LANG.with(Cell::get)
}

/// One text per language; only the chosen one is evaluated.
macro_rules! pick {
    ($hant:expr, $hans:expr, $en:expr, $ja:expr $(,)?) => {
        match lang() {
            Lang::ZhHant => $hant,
            Lang::ZhHans => $hans,
            Lang::En => $en,
            Lang::Ja => $ja,
        }
    };
}

/// English count with its noun: `1 bookmark`, `2 bookmarks`.
fn en_n(n: usize, one: &str, many: &str) -> String {
    if n == 1 {
        format!("1 {one}")
    } else {
        format!("{n} {many}")
    }
}

fn en_bm(n: usize) -> String {
    en_n(n, "bookmark", "bookmarks")
}

fn en_tags(n: usize) -> String {
    en_n(n, "tag", "tags")
}

// ------------------------------------------------------------------ status line (pages 40–43)

pub fn status_not_connected() -> &'static str {
    pick!("未連接", "未连接", "Not connected", "未接続")
}
pub fn status_offline() -> &'static str {
    pick!(
        "離線 · 唯讀",
        "离线 · 只读",
        "Offline · read-only",
        "オフライン · 閲覧のみ"
    )
}
pub fn status_first_pull() -> &'static str {
    pick!(
        "首次拉取中",
        "首次拉取中",
        "Downloading bookmarks",
        "初回取得中"
    )
}
pub fn status_syncing() -> &'static str {
    pick!("同步中", "同步中", "Syncing", "同期中")
}

pub fn status_rate_limited(seconds: u64) -> String {
    pick!(
        format!("Raindrop 限流 · {seconds} 秒後繼續"),
        format!("Raindrop 限流 · {seconds} 秒后继续"),
        format!("Raindrop rate limit · resuming in {seconds} s"),
        format!("Raindrop のレート制限 · {seconds} 秒後に再開"),
    )
}

pub fn banner_token_rejected() -> &'static str {
    pick!(
        "Raindrop 拒絕了這個 token。換一個之前不能同步或編輯。",
        "Raindrop 拒绝了这个 token。更换之前无法同步或编辑。",
        "Raindrop rejected this token. Syncing and editing stop until you replace it.",
        "Raindrop がこのトークンを拒否しました。差し替えるまで同期も編集もできません。",
    )
}
pub fn banner_token_action() -> &'static str {
    pick!("到設定", "去设置", "Go to Settings", "設定を開く")
}

/// `1250` → `1,250`.
pub fn thousands(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}

fn duration(seconds: u64) -> String {
    let (m, s) = (seconds / 60, seconds % 60);
    match lang() {
        Lang::En => match (m, s) {
            (0, s) => format!("{s} s"),
            (m, 0) => format!("{m} min"),
            (m, s) => format!("{m} min {s} s"),
        },
        Lang::Ja => match (m, s) {
            (0, s) => format!("{s}秒"),
            (m, 0) => format!("{m}分"),
            (m, s) => format!("{m}分{s}秒"),
        },
        _ => match (m, s) {
            (0, s) => format!("{s} 秒"),
            (m, 0) => format!("{m} 分"),
            (m, s) => format!("{m} 分 {s} 秒"),
        },
    }
}

/// The first-pull banner (page 40): "已收到 1,250 個書籤（約 13%），約 1 分 45 秒後完成。"
pub fn banner_first_pull(loaded: u64, total: Option<u64>, seconds_left: u64) -> String {
    let n = thousands(loaded);
    let en_noun = if loaded == 1 { "bookmark" } else { "bookmarks" };
    match total {
        Some(t) if t > 0 => {
            let p = loaded * 100 / t;
            let d = duration(seconds_left);
            pick!(
                format!("已收到 {n} 個書籤（約 {p}%），約 {d}後完成。"),
                format!("已收到 {n} 个书签（约 {p}%），约 {d}后完成。"),
                format!("Received {n} {en_noun} (about {p}%), about {d} left."),
                format!("{n} 件のブックマークを受信（約 {p}%）。あと約 {d}で完了します。"),
            )
        }
        _ => pick!(
            format!("已收到 {n} 個書籤。"),
            format!("已收到 {n} 个书签。"),
            format!("Received {n} {en_noun}."),
            format!("{n} 件のブックマークを受信しました。"),
        ),
    }
}

// ------------------------------------------------------------------ dialogs (pages 22, 24, 42)

pub fn cancel() -> &'static str {
    pick!("取消", "取消", "Cancel", "キャンセル")
}
pub fn later() -> &'static str {
    pick!("稍後", "稍后", "Later", "後で")
}
pub fn start() -> &'static str {
    pick!("開始", "开始", "Start", "開始")
}
pub fn delete() -> &'static str {
    pick!("刪除", "删除", "Delete", "削除")
}
pub fn delete_tag() -> &'static str {
    pick!("刪除 tag", "删除 tag", "Delete tag", "タグを削除")
}
pub fn cleanup() -> &'static str {
    pick!("清除", "清除", "Clean up", "削除")
}
pub fn cleanup_title(tags: usize) -> String {
    pick!(
        format!("清除 {tags} 個空 tag？"),
        format!("清除 {tags} 个空 tag？"),
        format!("Clean up {}?", en_n(tags, "empty tag", "empty tags")),
        format!("空のタグ {tags} 件を削除しますか？"),
    )
}
pub fn cleanup_described(n: usize) -> String {
    pick!(
        format!("其中 {n} 個有描述，描述會一起刪除。"),
        format!("其中 {n} 个有描述，描述会一起删除。"),
        format!(
            "{}; the description goes too.",
            en_n(n, "tag has a description", "tags have a description")
        ),
        format!("うち {n} 件には説明があり、説明も削除されます。"),
    )
}
pub fn rebuild() -> &'static str {
    pick!("重建", "重建", "Rebuild", "再作成")
}

pub fn delete_tag_title(tag: &str) -> String {
    pick!(
        format!("刪除 tag {tag}？"),
        format!("删除 tag {tag}？"),
        format!("Delete tag {tag}?"),
        format!("タグ {tag} を削除しますか？"),
    )
}

pub fn with_subtags() -> &'static str {
    pick!(
        "連同子 tag",
        "连同子 tag",
        "Including its child tags",
        "子タグも含む"
    )
}

pub fn delete_tag_counts(bookmarks: usize, to_inbox: usize) -> String {
    if to_inbox == 0 {
        pick!(
            format!("{bookmarks} 個書籤會移除這些 tag。"),
            format!("{bookmarks} 个书签会移除这些 tag。"),
            format!("{} lose these tags.", en_bm(bookmarks)),
            format!("{bookmarks} 件のブックマークからこれらのタグが外れます。"),
        )
    } else {
        pick!(
            format!(
                "{bookmarks} 個書籤會移除這些 tag；其中 {to_inbox} 個沒有其他 tag，會回到收件匣。"
            ),
            format!(
                "{bookmarks} 个书签会移除这些 tag；其中 {to_inbox} 个没有其他 tag，会回到收件箱。"
            ),
            format!(
                "{} lose these tags; {}.",
                en_bm(bookmarks),
                if to_inbox == 1 {
                    "1 of them has no other tag and goes back to the Inbox".to_string()
                } else {
                    format!("{to_inbox} of them have no other tag and go back to the Inbox")
                }
            ),
            format!(
                "{bookmarks} 件のブックマークからこれらのタグが外れます。そのうち {to_inbox} 件はほかのタグがないため受信箱に戻ります。"
            ),
        )
    }
}

pub fn bookmarks_kept() -> &'static str {
    pick!(
        "書籤本身不會被刪除。",
        "书签本身不会被删除。",
        "The bookmarks themselves are not deleted.",
        "ブックマーク自体は削除されません。",
    )
}

// Subtree mode (`view.subtree-mode`, design pages 26 and 35).
pub fn move_() -> &'static str {
    pick!("移動", "移动", "Move", "移動")
}
pub fn link() -> &'static str {
    pick!("連結", "链接", "Link", "リンク")
}
pub fn link_folder_title(tag: &str, to: &str) -> String {
    pick!(
        format!("把 {tag} 連結到 {to}？"),
        format!("把 {tag} 链接到 {to}？"),
        format!("Link {tag} to {to}?"),
        format!("{tag} を {to} にリンクしますか？"),
    )
}
/// Link folder's confirmation: the bookmarks that gain tags and the tags made under the target.
pub fn link_folder_counts(bookmarks: usize, tags: usize) -> String {
    pick!(
        format!("{bookmarks} 個書籤加上對應的路徑，共 {tags} 個 tag（含空 tag 與描述）。"),
        format!("{bookmarks} 个书签加上对应的路径，共 {tags} 个 tag（含空 tag 与描述）。"),
        format!(
            "{} get the matching paths, {} in all (empty tags and descriptions too).",
            en_bm(bookmarks),
            en_tags(tags)
        ),
        format!(
            "{bookmarks} 件のブックマークに対応するパスを追加します（タグ {tags} 個、空のタグと説明も含む）。"
        ),
    )
}
pub fn source_kept() -> &'static str {
    pick!(
        "原本的 tag 和書籤都不變。",
        "原本的 tag 和书签都不变。",
        "The original tags and bookmarks stay as they are.",
        "元のタグとブックマークはそのままです。"
    )
}
pub fn take_out() -> &'static str {
    pick!("移除", "移除", "Remove", "外す")
}

/// "移動這個書籤的 2 個 tag？" / "移動 3 個書籤的 5 個 tag？"
pub fn move_within_title(bookmarks: usize, tags: usize) -> String {
    if bookmarks == 1 {
        pick!(
            format!("移動這個書籤的 {tags} 個 tag？"),
            format!("移动这个书签的 {tags} 个 tag？"),
            format!("Move this bookmark's {}?", en_tags(tags)),
            format!("このブックマークの {tags} 個のタグを移動しますか？"),
        )
    } else {
        pick!(
            format!("移動 {bookmarks} 個書籤的 {tags} 個 tag？"),
            format!("移动 {bookmarks} 个书签的 {tags} 个 tag？"),
            format!("Move {} on {}?", en_tags(tags), en_bm(bookmarks)),
            format!("{bookmarks} 件のブックマークの {tags} 個のタグを移動しますか？"),
        )
    }
}

pub fn move_within_line(to: &str) -> String {
    pick!(
        format!("都換成 {to}；其他 tag 保留。"),
        format!("都换成 {to}；其他 tag 保留。"),
        format!("All become {to}; other tags stay."),
        format!("すべて {to} に置き換え、ほかのタグはそのままです。"),
    )
}

/// "從 開發/rust 移除 5 個書籤？"
pub fn remove_within_title(root: &str, bookmarks: usize) -> String {
    pick!(
        format!("從 {root} 移除 {bookmarks} 個書籤？"),
        format!("从 {root} 移除 {bookmarks} 个书签？"),
        format!("Remove {} from {root}?", en_bm(bookmarks)),
        format!("{root} から {bookmarks} 件のブックマークを外しますか？"),
    )
}

pub fn remove_within_counts(tags: usize, to_inbox: usize) -> String {
    if to_inbox == 0 {
        pick!(
            format!("共 {tags} 個 tag；其他 tag 保留。"),
            format!("共 {tags} 个 tag；其他 tag 保留。"),
            format!("{} in all; other tags stay.", en_tags(tags)),
            format!("合計 {tags} 個のタグ。ほかのタグはそのままです。"),
        )
    } else {
        pick!(
            format!("共 {tags} 個 tag；其中 {to_inbox} 個書籤沒有其他 tag，會回到收件匣。"),
            format!("共 {tags} 个 tag；其中 {to_inbox} 个书签没有其他 tag，会回到收件箱。"),
            format!(
                "{} in all; {}.",
                en_tags(tags),
                if to_inbox == 1 {
                    "1 bookmark has no other tag and goes back to the Inbox".to_string()
                } else {
                    format!("{to_inbox} bookmarks have no other tag and go back to the Inbox")
                }
            ),
            format!(
                "合計 {tags} 個のタグ。そのうち {to_inbox} 件のブックマークはほかのタグがないため受信箱に戻ります。"
            ),
        )
    }
}

pub fn delete_bookmarks_title(n: usize) -> String {
    if n == 1 {
        pick!(
            "刪除這個書籤？",
            "删除这个书签？",
            "Delete this bookmark?",
            "このブックマークを削除しますか？"
        )
        .into()
    } else {
        pick!(
            format!("刪除 {n} 個書籤？"),
            format!("删除 {n} 个书签？"),
            format!("Delete {n} bookmarks?"),
            format!("{n} 件のブックマークを削除しますか？"),
        )
    }
}

pub fn to_trash() -> &'static str {
    pick!(
        "會移到 Raindrop 的垃圾桶，可以在 Raindrop 裡還原。",
        "会移到 Raindrop 的回收站，可以在 Raindrop 里还原。",
        "They go to Raindrop's Trash and can be restored there.",
        "Raindrop のゴミ箱に移ります。Raindrop で元に戻せます。",
    )
}

/// A batch's call note (pages 24, 42).
pub fn calls_note(op: &Op, requests: usize, catalog: usize, seconds: u64, large: bool) -> String {
    let x = requests.saturating_sub(catalog);
    match (large, catalog) {
        (true, 0) => pick!(
            format!("Raindrop 呼叫 {requests} 次，約 {seconds} 秒"),
            format!("Raindrop 调用 {requests} 次，约 {seconds} 秒"),
            format!(
                "{}, about {seconds} s",
                en_n(requests, "Raindrop request", "Raindrop requests")
            ),
            format!("Raindrop へのリクエスト {requests} 回、約 {seconds} 秒"),
        ),
        (true, c) => pick!(
            format!("Raindrop 呼叫 {requests} 次（書籤 {x}＋tag 目錄 {c}），約 {seconds} 秒"),
            format!("Raindrop 调用 {requests} 次（书签 {x}＋tag 目录 {c}），约 {seconds} 秒"),
            format!(
                "{requests} Raindrop requests ({x} bookmarks + {c} tag catalog), about {seconds} s"
            ),
            format!(
                "Raindrop へのリクエスト {requests} 回（ブックマーク {x}＋タグ目録 {c}）、約 {seconds} 秒"
            ),
        ),
        (false, 0) => calls_count(requests),
        (false, c) if requests == c => calls_count(requests),
        (false, c) => {
            let v = verb(op);
            pick!(
                format!("Raindrop 呼叫 {requests} 次：{v} {x} 次＋tag 目錄 {c} 次"),
                format!("Raindrop 调用 {requests} 次：{v} {x} 次＋tag 目录 {c} 次"),
                format!("{requests} Raindrop requests: {v} {x} + tag catalog {c}"),
                format!("Raindrop へのリクエスト {requests} 回：{v} {x} 回＋タグ目録 {c} 回"),
            )
        }
    }
}

pub fn calls_count(requests: usize) -> String {
    pick!(
        format!("Raindrop 呼叫 {requests} 次"),
        format!("Raindrop 调用 {requests} 次"),
        en_n(requests, "Raindrop request", "Raindrop requests"),
        format!("Raindrop へのリクエスト {requests} 回"),
    )
}

pub fn calls_about(requests: usize) -> String {
    pick!(
        format!("Raindrop 呼叫約 {requests} 次"),
        format!("Raindrop 调用约 {requests} 次"),
        format!(
            "About {}",
            en_n(requests, "Raindrop request", "Raindrop requests")
        ),
        format!("Raindrop へのリクエスト約 {requests} 回"),
    )
}

/// The confirmation title of a large batch (page 24): "移動 34 個書籤？"
pub fn batch_title(op: &Op, bookmarks: usize) -> String {
    let n = bookmarks;
    match op {
        Op::AddTag { .. } => pick!(
            format!("加 tag {n} 個書籤？"),
            format!("加 tag {n} 个书签？"),
            format!("Add a tag to {}?", en_bm(n)),
            format!("{n} 件のブックマークにタグを追加しますか？"),
        ),
        Op::RemoveTag { .. } | Op::RemoveWithin { .. } => pick!(
            format!("移除 tag {n} 個書籤？"),
            format!("移除 tag {n} 个书签？"),
            format!("Remove a tag from {}?", en_bm(n)),
            format!("{n} 件のブックマークからタグを外しますか？"),
        ),
        Op::MoveTag { .. } | Op::MoveWithin { .. } => pick!(
            format!("移動 {n} 個書籤？"),
            format!("移动 {n} 个书签？"),
            format!("Move {}?", en_bm(n)),
            format!("{n} 件のブックマークを移動しますか？"),
        ),
        _ => {
            let l = label(op);
            pick!(
                format!("{l}？"),
                format!("{l}？"),
                format!("{l}?"),
                format!("「{l}」を実行しますか？")
            )
        }
    }
}

/// Chinese text goes on after `s` with a space when it ends in "tag": "加 tag 停在", "編輯書籤停在".
fn spaced(s: &str) -> String {
    let gap = match lang() {
        Lang::ZhHant | Lang::ZhHans if s.ends_with("tag") => " ",
        _ => "",
    };
    format!("{s}{gap}")
}

pub fn failed_title(op: &Op, at: usize) -> String {
    let v = spaced(verb(op));
    pick!(
        format!("{v}停在第 {at} 個"),
        format!("{v}停在第 {at} 个"),
        format!("{v} stopped at item {at}"),
        format!("{v}が {at} 件目で止まりました"),
    )
}

pub fn failed_item(title: &str, reason: &str) -> String {
    pick!(
        format!("「{title}」沒有寫入：{reason}"),
        format!("「{title}」没有写入：{reason}"),
        format!("“{title}” was not written: {reason}"),
        format!("「{title}」は書き込まれていません：{reason}"),
    )
}

pub fn failed_reason(reason: &str) -> String {
    pick!(
        format!("沒有寫入：{reason}"),
        format!("没有写入：{reason}"),
        format!("Not written: {reason}"),
        format!("書き込まれていません：{reason}"),
    )
}

/// What the first bookmarks of a stopped batch already have done, named by the operation
/// (page 42: "加上 閱讀/書"), to follow 已經 / "The first N" / 済み.
fn done_phrase(op: &Op) -> String {
    let moved = subtree_move(op).map(|(_, to)| to.format());
    match op {
        Op::AddTag { tag, .. }
        | Op::MoveTag {
            from: None,
            to: tag,
            ..
        } => {
            let t = tag.format();
            pick!(
                format!("加上 {t}"),
                format!("加上 {t}"),
                format!("got {t}"),
                format!("{t} を追加")
            )
        }
        Op::MoveTag { to, .. } | Op::MoveWithin { to, .. } => {
            let t = to.format();
            pick!(
                format!("移到 {t}"),
                format!("移到 {t}"),
                format!("moved to {t}"),
                format!("{t} へ移動")
            )
        }
        Op::RemoveTag { tag, .. } | Op::DeleteTag { tag } => {
            let t = tag.format();
            pick!(
                format!("移除 {t}"),
                format!("移除 {t}"),
                format!("lost {t}"),
                format!("{t} を外す")
            )
        }
        Op::RemoveWithin { root, .. } => {
            let t = root.format();
            pick!(
                format!("移除 {t} 底下的 tag"),
                format!("移除 {t} 下的 tag"),
                format!("lost the tags under {t}"),
                format!("{t} 以下のタグを外す"),
            )
        }
        Op::Rename { .. } | Op::Reparent { .. } | Op::Merge { .. } if moved.is_some() => {
            let t = moved.unwrap_or_default();
            pick!(
                format!("改成 {t}"),
                format!("改成 {t}"),
                format!("changed to {t}"),
                format!("{t} へ変更")
            )
        }
        Op::LinkFolder { tag, parent } => {
            let t = crate::ops::link_target(tag, parent.as_ref()).format();
            pick!(
                format!("連結到 {t}"),
                format!("链接到 {t}"),
                format!("got the tags under {t}"),
                format!("{t} へリンク")
            )
        }
        Op::DeleteBookmarks { .. } => pick!(
            "移到垃圾桶".into(),
            "移到回收站".into(),
            "went to the Trash".into(),
            "ゴミ箱へ移動".into(),
        ),
        _ => pick!(
            "完成".into(),
            "完成".into(),
            "are done".into(),
            "処理".into()
        ),
    }
}

pub fn failed_counts(op: &Op, done: usize, left: usize) -> String {
    let d = done_phrase(op);
    pick!(
        format!("前 {done} 個已經{d}，剩下 {left} 個沒動。"),
        format!("前 {done} 个已经{d}，剩下 {left} 个没动。"),
        format!("The first {done} {d}; the other {left} are untouched."),
        format!("最初の {done} 件は{d}済み、残り {left} 件はまだ手つかずです。"),
    )
}

/// A network error: the request may have landed with only its response lost (D18).
pub fn unsure_item(title: &str, reason: &str) -> String {
    pick!(
        format!("「{title}」不確定有沒有寫入：{reason}"),
        format!("「{title}」不确定有没有写入：{reason}"),
        format!("Not sure “{title}” was written: {reason}"),
        format!("「{title}」が書き込まれたか不明です：{reason}"),
    )
}

pub fn unsure_reason(reason: &str) -> String {
    pick!(
        format!("不確定有沒有寫入：{reason}"),
        format!("不确定有没有写入：{reason}"),
        format!("Not sure it was written: {reason}"),
        format!("書き込まれたか不明です：{reason}"),
    )
}

pub fn unsure_counts(op: &Op, done: usize, left: usize) -> String {
    let d = done_phrase(op);
    pick!(
        format!("前 {done} 個已經{d}，剩下 {left} 個還沒確認。"),
        format!("前 {done} 个已经{d}，剩下 {left} 个还没确认。"),
        format!("The first {done} {d}; the other {left} are not confirmed yet."),
        format!("最初の {done} 件は{d}済み、残り {left} 件はまだ確認できていません。"),
    )
}

pub fn retry_rest(left: usize) -> String {
    pick!(
        format!("重試剩下 {left} 個"),
        format!("重试剩下 {left} 个"),
        format!("Retry the other {left}"),
        format!("残り {left} 件を再試行"),
    )
}

pub fn catalog_lost_title() -> &'static str {
    pick!(
        "tag 目錄不見了",
        "tag 目录不见了",
        "The tag catalog is gone",
        "タグ目録が見つかりません"
    )
}

pub fn catalog_lost_body() -> [String; 2] {
    let t = CATALOG_TITLE;
    pick!(
        [
            format!("「{t}」在 Raindrop 的垃圾桶裡，或已經刪除。空 tag 與 tag 描述都存在它裡面。"),
            "要用這個瀏覽器快取的副本重建嗎？".into(),
        ],
        [
            format!("「{t}」在 Raindrop 的回收站里，或已经删除。空 tag 与 tag 描述都存在它里面。"),
            "要用这个浏览器缓存的副本重建吗？".into(),
        ],
        [
            format!(
                "“{t}” is in Raindrop's Trash or deleted. Empty tags and tag descriptions are stored in it."
            ),
            "Rebuild it from this browser's cached copy?".into(),
        ],
        [
            format!(
                "「{t}」が Raindrop のゴミ箱にあるか、削除されています。空のタグとタグの説明はここに保存されています。"
            ),
            "このブラウザのキャッシュから再作成しますか？".into(),
        ],
    )
}

// ------------------------------------------------------------------ operations

/// The dialog of a keyword renamed everywhere (`op.rename-keyword`).
pub fn rename_keyword_title(name: &str, to: &str) -> String {
    pick!(
        format!("把所有「{name}」重新命名為「{to}」？"),
        format!("把所有「{name}」重命名为「{to}」？"),
        format!("Rename every “{name}” to “{to}”?"),
        format!("すべての「{name}」を「{to}」に変更しますか？"),
    )
}

pub fn rename_keyword_counts(tags: usize, bookmarks: usize) -> String {
    pick!(
        format!("上面 {tags} 個 tag，連同它們的子 tag，共 {bookmarks} 個書籤。"),
        format!("上面 {tags} 个 tag，连同它们的子 tag，共 {bookmarks} 个书签。"),
        format!(
            "The {} above, with their child tags, on {}.",
            en_tags(tags),
            en_bm(bookmarks)
        ),
        format!("上のタグ {tags} 件とその子タグ、ブックマーク {bookmarks} 件。"),
    )
}

pub fn rename_all() -> &'static str {
    pick!("全部重新命名", "全部重命名", "Rename all", "すべて変更")
}

/// The verb of an operation, as in "加 tag 停在第 19 個".
pub fn verb(op: &Op) -> &'static str {
    match op {
        Op::AddTag { .. } => pick!("加 tag", "加 tag", "Add tag", "タグ追加"),
        Op::RemoveTag { .. } | Op::RemoveWithin { .. } => {
            pick!("移除 tag", "移除 tag", "Remove tag", "タグを外す")
        }
        Op::MoveTag { .. } | Op::MoveWithin { .. } => pick!("移動", "移动", "Move", "移動"),
        Op::CreateTag { .. } => pick!("新增 tag", "新建 tag", "New tag", "タグ作成"),
        Op::Describe { .. } => pick!("tag 描述", "tag 描述", "Tag description", "タグの説明"),
        Op::Rename { .. } => pick!("重新命名", "重命名", "Rename", "名前変更"),
        Op::RenameKeyword { .. } => pick!(
            "全部重新命名",
            "全部重命名",
            "Rename everywhere",
            "すべて名前変更"
        ),
        Op::Reparent { .. } => pick!("移動 tag", "移动 tag", "Move tag", "タグ移動"),
        Op::LinkFolder { .. } => pick!("連結 tag", "链接 tag", "Link tag", "タグをリンク"),
        Op::Merge { .. } => pick!("合併 tag", "合并 tag", "Merge tags", "タグ統合"),
        Op::SaveQuery { .. } => pick!("儲存查詢", "保存查询", "Save query", "検索を保存"),
        Op::RenameQuery { .. } => pick!(
            "重新命名查詢",
            "重命名查询",
            "Rename query",
            "検索の名前変更"
        ),
        Op::DeleteQuery { .. } => pick!("刪除查詢", "删除查询", "Delete query", "検索を削除"),
        Op::CleanupEmpty => pick!(
            "清除空 tag",
            "清除空 tag",
            "Clean up empty tags",
            "空のタグを削除"
        ),
        Op::DeleteTag { .. } => pick!("刪除 tag", "删除 tag", "Delete tag", "タグ削除"),
        Op::DeleteBookmarks { .. } => {
            pick!(
                "刪除書籤",
                "删除书签",
                "Delete bookmarks",
                "ブックマーク削除"
            )
        }
        Op::EditBookmark { .. } => {
            pick!("編輯書籤", "编辑书签", "Edit bookmark", "ブックマーク編集")
        }
        Op::CreateBookmark { .. } => {
            pick!("新增書籤", "新建书签", "New bookmark", "ブックマーク追加")
        }
        Op::SetLang { .. } | Op::SetTheme { .. } => pick!("設定", "设置", "Settings", "設定"),
        Op::Restore { undo: true, .. } => undo_button(),
        Op::Restore { undo: false, .. } => redo_button(),
        Op::Group { ops } => match group(ops).kind {
            GroupKind::Move => pick!("移動", "移动", "Move", "移動"),
            GroupKind::Link => pick!("連結", "链接", "Link", "リンク"),
            GroupKind::Delete => pick!("刪除 tag", "删除 tag", "Delete tags", "タグ削除"),
        },
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum GroupKind {
    Move,
    Link,
    Delete,
}

/// What a group of picks does (D55): its kind, how many folders and bookmarks, and the target
/// (`None`: the top level).
struct Group {
    kind: GroupKind,
    folders: usize,
    bookmarks: usize,
    target: Option<String>,
}

fn group(ops: &[Op]) -> Group {
    let mut g = Group {
        kind: GroupKind::Move,
        folders: 0,
        bookmarks: 0,
        target: None,
    };
    for op in crate::ops::group_parts(ops) {
        match op {
            Op::Reparent { parent, .. } => {
                g.folders += 1;
                g.target = parent.as_ref().map(|p| p.format());
            }
            Op::LinkFolder { parent, .. } => {
                g.folders += 1;
                g.kind = GroupKind::Link;
                g.target = parent.as_ref().map(|p| p.format());
            }
            Op::DeleteTag { .. } => {
                g.folders += 1;
                g.kind = GroupKind::Delete;
            }
            Op::MoveTag { ids, to, .. } | Op::MoveWithin { ids, to, .. } => {
                g.bookmarks += ids.len();
                g.target = Some(to.format());
            }
            Op::AddTag { ids, tag } => {
                g.bookmarks += ids.len();
                g.kind = GroupKind::Link;
                g.target = Some(tag.format());
            }
            _ => {}
        }
    }
    g
}

/// "3 個子 tag、2 個書籤" (D55).
fn group_counts(g: &Group) -> String {
    let (f, b) = (g.folders, g.bookmarks);
    let parts: Vec<String> = [
        (f > 0).then(|| {
            pick!(
                format!("{f} 個子 tag"),
                format!("{f} 个子 tag"),
                en_n(f, "child tag", "child tags"),
                format!("子タグ {f} 件")
            )
        }),
        (b > 0).then(|| {
            pick!(
                format!("{b} 個書籤"),
                format!("{b} 个书签"),
                en_bm(b),
                format!("ブックマーク {b} 件")
            )
        }),
    ]
    .into_iter()
    .flatten()
    .collect();
    let sep = pick!("、", "、", " and ", "と");
    parts.join(sep)
}

fn group_target(g: &Group) -> String {
    match &g.target {
        Some(t) => pick!(
            format!("「{t}」"),
            format!("「{t}」"),
            format!("“{t}”"),
            format!("「{t}」")
        ),
        None => pick!(
            "最上層".into(),
            "顶层".into(),
            "the top level".into(),
            "最上位".into()
        ),
    }
}

/// The label of a group (D55), as in "3 個子 tag、2 個書籤移到「工作」".
fn group_label(ops: &[Op]) -> String {
    let g = group(ops);
    let (c, t, n) = (spaced(&group_counts(&g)), group_target(&g), g.folders);
    match g.kind {
        GroupKind::Move => pick!(
            format!("{c}移到{t}"),
            format!("{c}移到{t}"),
            format!("Move {c} to {t}"),
            format!("{c}を{t}へ移動")
        ),
        GroupKind::Link => pick!(
            format!("{c}連結到{t}"),
            format!("{c}链接到{t}"),
            format!("Link {c} to {t}"),
            format!("{c}を{t}にリンク")
        ),
        GroupKind::Delete => pick!(
            format!("刪除 {n} 個 tag"),
            format!("删除 {n} 个 tag"),
            format!("Delete {}", en_tags(n)),
            format!("タグ {n} 件を削除")
        ),
    }
}

/// The button of a finish toast that undoes it, and of an undo's toast that redoes it (D46).
pub fn undo_button() -> &'static str {
    pick!("復原", "复原", "Undo", "元に戻す")
}

pub fn redo_button() -> &'static str {
    pick!("重做", "重做", "Redo", "やり直し")
}

pub fn nothing_to_undo() -> &'static str {
    pick!(
        "沒有可以復原的變更",
        "没有可以复原的更改",
        "Nothing to undo",
        "元に戻せる変更はありません",
    )
}

pub fn nothing_to_redo() -> &'static str {
    pick!(
        "沒有可以重做的變更",
        "没有可以重做的更改",
        "Nothing to redo",
        "やり直せる変更はありません",
    )
}

/// ⌘Z while a write runs: its record exists only once it finishes.
pub fn undo_busy() -> &'static str {
    pick!(
        "寫入中，完成後再復原",
        "写入中，完成后再复原",
        "Still writing; undo when it finishes",
        "書き込み中です。終わってから元に戻してください",
    )
}

/// A toast's button whose change is no longer the latest.
pub fn undo_not_latest() -> &'static str {
    pick!(
        "只能復原最近一次的變更",
        "只能复原最近一次的更改",
        "Only the latest change can be undone",
        "元に戻せるのは直前の変更だけです",
    )
}

/// An operation with its target, as in the batch progress "加 tag 閱讀/書：18 / 40".
pub fn label(op: &Op) -> String {
    let v = verb(op);
    match op {
        Op::AddTag { tag, .. }
        | Op::RemoveTag { tag, .. }
        | Op::CreateTag { tag, .. }
        | Op::Describe { tag, .. }
        | Op::Rename { tag, .. }
        | Op::Reparent { tag, .. }
        | Op::DeleteTag { tag } => format!("{v} {}", tag.format()),
        Op::RemoveWithin { root, .. } => format!("{v} {}", root.format()),
        Op::MoveTag { to, .. } | Op::MoveWithin { to, .. } => {
            let t = to.format();
            pick!(
                format!("移動到 {t}"),
                format!("移动到 {t}"),
                format!("Move to {t}"),
                format!("{t} へ移動")
            )
        }
        Op::Merge { from, into } => format!("{v} {} → {}", from.format(), into.format()),
        Op::LinkFolder { tag, parent } => format!(
            "{v} {} → {}",
            tag.format(),
            crate::ops::link_target(tag, parent.as_ref()).format()
        ),
        Op::SaveQuery { name, .. } | Op::DeleteQuery { name } => format!("{v} {name}"),
        Op::RenameKeyword { name, .. } => format!("{v} {name}"),
        Op::RenameQuery { from, .. } => format!("{v} {from}"),
        Op::CleanupEmpty
        | Op::DeleteBookmarks { .. }
        | Op::EditBookmark { .. }
        | Op::CreateBookmark { .. }
        | Op::SetLang { .. }
        | Op::SetTheme { .. } => v.into(),
        Op::Group { ops } => group_label(ops),
        Op::Restore { record, .. } => {
            let l = &record.label;
            pick!(
                format!("{v}：{l}"),
                format!("{v}：{l}"),
                format!("{v}: {l}"),
                format!("{v}：{l}")
            )
        }
    }
}

pub fn progress(op: &Op, done: usize, total: usize) -> String {
    let l = label(op);
    pick!(
        format!("{l}：{done} / {total}"),
        format!("{l}：{done} / {total}"),
        format!("{l}: {done} / {total}"),
        format!("{l}：{done} / {total}"),
    )
}

/// The toast when a batch finishes (page 21: "2 個書籤加上「閱讀/待讀」，已離開收件匣").
pub fn done(op: &Op, edit: &Edit) -> String {
    let n = edit.tags.len();
    let left = match edit.from_inbox {
        0 => String::new(),
        k if k == n => pick!(
            "，已離開收件匣".into(),
            "，已离开收件箱".into(),
            "; they left the Inbox".into(),
            "。受信箱から出ました".into(),
        ),
        k => pick!(
            format!("，其中 {k} 個離開收件匣"),
            format!("，其中 {k} 个离开收件箱"),
            format!("; {k} left the Inbox"),
            format!("。うち {k} 件が受信箱から出ました"),
        ),
    };
    let back = match edit.to_inbox {
        0 => String::new(),
        k => pick!(
            format!("，{k} 個回到收件匣"),
            format!("，{k} 个回到收件箱"),
            format!("; {k} went back to the Inbox"),
            format!("。{k} 件が受信箱に戻りました"),
        ),
    };
    let name = |title: &String, link: &String| {
        let name = if title.trim().is_empty() { link } else { title };
        name.trim().to_string()
    };
    match op {
        Op::Group { ops } => {
            let g = group(ops);
            let (c, t, k) = (spaced(&group_counts(&g)), group_target(&g), g.folders);
            match g.kind {
                GroupKind::Move => pick!(
                    format!("{c}已移到{t}"),
                    format!("{c}已移到{t}"),
                    format!("Moved {c} to {t}"),
                    format!("{c}を{t}へ移動しました"),
                ),
                GroupKind::Link => pick!(
                    format!("{c}已連結到{t}"),
                    format!("{c}已链接到{t}"),
                    format!("Linked {c} to {t}"),
                    format!("{c}を{t}にリンクしました"),
                ),
                GroupKind::Delete => pick!(
                    format!("已刪除 {k} 個 tag{back}"),
                    format!("已删除 {k} 个 tag{back}"),
                    format!("Deleted {}{back}", en_tags(k)),
                    format!("タグ {k} 件を削除しました{back}"),
                ),
            }
        }
        Op::AddTag { tag, .. }
        | Op::MoveTag {
            from: None,
            to: tag,
            ..
        } => {
            let t = tag.format();
            pick!(
                format!("{n} 個書籤加上「{t}」{left}"),
                format!("{n} 个书签加上「{t}」{left}"),
                format!("Added “{t}” to {}{left}", en_bm(n)),
                format!("{n} 件のブックマークに「{t}」を追加しました{left}"),
            )
        }
        Op::MoveTag { to, .. } | Op::MoveWithin { to, .. } => {
            let t = to.format();
            pick!(
                format!("{n} 個書籤移到「{t}」{left}"),
                format!("{n} 个书签移到「{t}」{left}"),
                format!("Moved {} to “{t}”{left}", en_bm(n)),
                format!("{n} 件のブックマークを「{t}」へ移動しました{left}"),
            )
        }
        Op::RemoveWithin { root, .. } => {
            let t = root.format();
            pick!(
                format!("{n} 個書籤移除「{t}」底下的 tag{back}"),
                format!("{n} 个书签移除「{t}」下的 tag{back}"),
                format!("Removed the tags under “{t}” from {}{back}", en_bm(n)),
                format!("{n} 件のブックマークから「{t}」以下のタグを外しました{back}"),
            )
        }
        Op::RemoveTag { tag, .. } => {
            let t = tag.format();
            pick!(
                format!("{n} 個書籤移除「{t}」{back}"),
                format!("{n} 个书签移除「{t}」{back}"),
                format!("Removed “{t}” from {}{back}", en_bm(n)),
                format!("{n} 件のブックマークから「{t}」を外しました{back}"),
            )
        }
        Op::CreateTag { tag, .. } => {
            let t = tag.format();
            pick!(
                format!("已新增 tag「{t}」"),
                format!("已新建 tag「{t}」"),
                format!("Created tag “{t}”"),
                format!("タグ「{t}」を作成しました"),
            )
        }
        Op::Describe { tag, .. } => {
            let t = tag.format();
            pick!(
                format!("已更新「{t}」的描述"),
                format!("已更新「{t}」的描述"),
                format!("Updated the description of “{t}”"),
                format!("「{t}」の説明を更新しました"),
            )
        }
        Op::Rename { tag, name } => {
            let t = tag.format();
            pick!(
                format!("「{t}」已重新命名為「{name}」"),
                format!("「{t}」已重命名为「{name}」"),
                format!("Renamed “{t}” to “{name}”"),
                format!("「{t}」の名前を「{name}」に変更しました"),
            )
        }
        Op::RenameKeyword { name, to } => {
            let to = to.trim();
            pick!(
                format!("所有「{name}」已重新命名為「{to}」，{n} 個書籤"),
                format!("所有「{name}」已重命名为「{to}」，{n} 个书签"),
                format!("Renamed every “{name}” to “{to}”, {}", en_bm(n)),
                format!("すべての「{name}」を「{to}」に変更しました（{n} 件）"),
            )
        }
        Op::Reparent { tag, parent } => {
            let t = tag.format();
            match parent {
                Some(p) => {
                    let p = p.format();
                    pick!(
                        format!("「{t}」已移到「{p}」底下"),
                        format!("「{t}」已移到「{p}」下"),
                        format!("Moved “{t}” under “{p}”"),
                        format!("「{t}」を「{p}」の下へ移動しました"),
                    )
                }
                None => pick!(
                    format!("「{t}」已移到最上層"),
                    format!("「{t}」已移到顶层"),
                    format!("Moved “{t}” to the top level"),
                    format!("「{t}」を最上位へ移動しました"),
                ),
            }
        }
        Op::LinkFolder { tag, parent } => {
            let (t, to) = (
                tag.format(),
                crate::ops::link_target(tag, parent.as_ref()).format(),
            );
            pick!(
                format!("「{t}」已連結到「{to}」，{n} 個書籤"),
                format!("「{t}」已链接到「{to}」，{n} 个书签"),
                format!("Linked “{t}” to “{to}”, {}", en_bm(n)),
                format!("「{t}」を「{to}」にリンクしました（{n} 件）"),
            )
        }
        Op::Merge { from, into } => {
            let (f, i) = (from.format(), into.format());
            pick!(
                format!("「{f}」已合併到「{i}」"),
                format!("「{f}」已合并到「{i}」"),
                format!("Merged “{f}” into “{i}”"),
                format!("「{f}」を「{i}」に統合しました"),
            )
        }
        Op::DeleteTag { tag } => {
            let t = tag.format();
            pick!(
                format!("已刪除 tag「{t}」{back}"),
                format!("已删除 tag「{t}」{back}"),
                format!("Deleted tag “{t}”{back}"),
                format!("タグ「{t}」を削除しました{back}"),
            )
        }
        Op::SaveQuery { name, .. } => {
            let n = name.trim();
            pick!(
                format!("已儲存查詢「{n}」"),
                format!("已保存查询「{n}」"),
                format!("Saved query “{n}”"),
                format!("検索「{n}」を保存しました"),
            )
        }
        Op::RenameQuery { from, to } => {
            let n = to.trim();
            pick!(
                format!("查詢「{from}」已重新命名為「{n}」"),
                format!("查询「{from}」已重命名为「{n}」"),
                format!("Renamed query “{from}” to “{n}”"),
                format!("検索「{from}」の名前を「{n}」に変更しました"),
            )
        }
        Op::DeleteQuery { name } => pick!(
            format!("已刪除查詢「{name}」"),
            format!("已删除查询「{name}」"),
            format!("Deleted query “{name}”"),
            format!("検索「{name}」を削除しました"),
        ),
        Op::CleanupEmpty => {
            let k = edit.tags_removed;
            pick!(
                format!("已清除 {k} 個空 tag"),
                format!("已清除 {k} 个空 tag"),
                format!("Cleaned up {}", en_n(k, "empty tag", "empty tags")),
                format!("空のタグ {k} 件を削除しました"),
            )
        }
        Op::DeleteBookmarks { .. } => {
            let k = edit.deleted.len();
            pick!(
                format!("{k} 個書籤已移到 Raindrop 的垃圾桶"),
                format!("{k} 个书签已移到 Raindrop 的回收站"),
                format!("Moved {} to Raindrop's Trash", en_bm(k)),
                format!("{k} 件のブックマークを Raindrop のゴミ箱へ移動しました"),
            )
        }
        Op::EditBookmark { .. } => {
            let x = edit
                .fields
                .as_ref()
                .map(|f| name(&f.title, &f.link))
                .unwrap_or_default();
            pick!(
                format!("已儲存「{x}」"),
                format!("已保存「{x}」"),
                format!("Saved “{x}”"),
                format!("「{x}」を保存しました"),
            )
        }
        Op::CreateBookmark {
            title, link, tags, ..
        } => {
            let x = name(title, link);
            if tags.is_empty() {
                pick!(
                    format!("已新增「{x}」，在收件匣"),
                    format!("已添加「{x}」，在收件箱"),
                    format!("Added “{x}” to the Inbox"),
                    format!("「{x}」を追加しました（受信箱）"),
                )
            } else {
                pick!(
                    format!("已新增「{x}」"),
                    format!("已添加「{x}」"),
                    format!("Added “{x}”"),
                    format!("「{x}」を追加しました"),
                )
            }
        }
        Op::Restore { record, undo } => {
            let l = &record.label;
            if *undo {
                pick!(
                    format!("已復原：{l}"),
                    format!("已复原：{l}"),
                    format!("Undone: {l}"),
                    format!("元に戻しました：{l}"),
                )
            } else {
                pick!(
                    format!("已重做：{l}"),
                    format!("已重做：{l}"),
                    format!("Redone: {l}"),
                    format!("やり直しました：{l}"),
                )
            }
        }
        Op::SetLang { .. } | Op::SetTheme { .. } => pick!(
            "設定已存到 Raindrop 帳號".into(),
            "设置已保存到 Raindrop 账号".into(),
            "Settings saved to your Raindrop account".into(),
            "設定を Raindrop アカウントに保存しました".into(),
        ),
    }
}

// ------------------------------------------------------------------ errors

/// A name with its control characters escaped, so the message shows where they are.
fn shown(s: &str) -> String {
    s.chars()
        .map(|c| {
            if c.is_control() {
                c.escape_default().to_string()
            } else {
                c.to_string()
            }
        })
        .collect()
}

pub fn refusal(r: &Refusal) -> String {
    match r {
        Refusal::BadPath { error, segment } => match error {
            PathErrorKind::Empty => pick!(
                "tag 不能是空的。",
                "tag 不能是空的。",
                "A tag can't be empty.",
                "タグを空にはできません。",
            )
            .into(),
            PathErrorKind::EmptySegment => pick!(
                format!("「{segment}」有空的一段。"),
                format!("「{segment}」有空的一段。"),
                format!("“{segment}” has an empty segment."),
                format!("「{segment}」に空の階層があります。"),
            ),
            PathErrorKind::BadEscape => pick!(
                "反斜線只能寫成 \\/（斜線）或 \\\\（反斜線）。",
                "反斜杠只能写成 \\/（斜杠）或 \\\\（反斜杠）。",
                "A backslash can only be written as \\/ (slash) or \\\\ (backslash).",
                "バックスラッシュは \\/（スラッシュ）か \\\\（バックスラッシュ）としてのみ書けます。",
            )
            .into(),
            PathErrorKind::Reserved if segment.contains("unplaced") => pick!(
                "「(unplaced)」是保留的名稱：沒有 path tag 的書籤。",
                "「(unplaced)」是保留的名称：没有 path tag 的书签。",
                "“(unplaced)” is reserved: the bookmarks without a path tag.",
                "「(unplaced)」は予約された名前です：パスタグのないブックマーク。",
            )
            .into(),
            PathErrorKind::Reserved => pick!(
                "「(untagged)」是收件匣保留的名稱。",
                "「(untagged)」是收件箱保留的名称。",
                "“(untagged)” is reserved for the Inbox.",
                "「(untagged)」は受信箱用に予約された名前です。",
            )
            .into(),
            PathErrorKind::Unrooted => pick!(
                "path tag 要以 / 開頭；名稱裡的斜線寫成 \\/。",
                "path tag 要以 / 开头；名称里的斜杠写成 \\/。",
                "A path tag starts with /; a slash inside a name is written \\/.",
                "パスタグは / で始めます。名前の中のスラッシュは \\/ と書きます。",
            )
            .into(),
            PathErrorKind::Control => {
                let x = shown(segment);
                pick!(
                    format!("「{x}」含有控制字元或換行。"),
                    format!("「{x}」含有控制字符或换行。"),
                    format!("“{x}” contains a control character or line break."),
                    format!("「{x}」に制御文字か改行が含まれています。"),
                )
            }
            PathErrorKind::Sign => pick!(
                format!("「{segment}」不能用 - 或 + 開頭：查詢會把它當成排除或必含。"),
                format!("「{segment}」不能用 - 或 + 开头：查询会把它当成排除或必含。"),
                format!("“{segment}” can't start with - or +: a search reads it as exclude or require."),
                format!("「{segment}」は - や + で始められません。検索で除外・必須の指定として扱われます。"),
            ),
            PathErrorKind::Wildcard => pick!(
                "「*」不能單獨當一段：查詢會把它當成萬用字元。",
                "「*」不能单独作为一段：查询会把它当成通配符。",
                "“*” can't be a segment on its own: a search reads it as a wildcard.",
                "「*」だけの階層は使えません。検索でワイルドカードとして扱われます。",
            )
            .into(),
        },
        Refusal::Changed { undo, count, names } => {
            let v = if *undo { undo_button() } else { redo_button() };
            let n = names.join("、");
            let en = names.join(", ");
            let jv = if *undo { "元に戻せません" } else { "やり直せません" };
            match names.is_empty() {
                true => pick!(
                    format!("無法{v}：{count} 項之後在別處改過。"),
                    format!("无法{v}：{count} 项之后在别处改过。"),
                    format!("Can't {}: {} changed elsewhere since.", v.to_lowercase(), en_n(*count, "item", "items")),
                    format!("{jv}：{count} 件がその後ほかの場所で変更されています。"),
                ),
                false => pick!(
                    format!("無法{v}：{count} 項之後在別處改過（{n}）。"),
                    format!("无法{v}：{count} 项之后在别处改过（{n}）。"),
                    format!("Can't {}: {} changed elsewhere since ({en}).", v.to_lowercase(), en_n(*count, "item", "items")),
                    format!("{jv}：{count} 件がその後ほかの場所で変更されています（{n}）。"),
                ),
            }
        }
        Refusal::NothingEmpty => pick!(
            "沒有空 tag。",
            "没有空 tag。",
            "There are no empty tags.",
            "空のタグはありません。",
        )
        .into(),
        Refusal::NoName => pick!(
            "請輸入名稱。",
            "请输入名称。",
            "Enter a name.",
            "名前を入力してください。",
        )
        .into(),
        Refusal::BadQuery => pick!(
            "這個查詢是空的或無法讀取，沒有儲存。",
            "这个查询为空或无法读取，没有保存。",
            "The query is empty or cannot be read; nothing was saved.",
            "検索が空か読み取れないため、保存していません。",
        )
        .into(),
        Refusal::NoSuchQuery { name } => pick!(
            format!("找不到已存查詢「{name}」。"),
            format!("找不到已存查询「{name}」。"),
            format!("There is no saved query “{name}”."),
            format!("保存した検索「{name}」はありません。"),
        ),
        Refusal::QueryExists { name } => pick!(
            format!("已經有查詢叫「{name}」。"),
            format!("已经有查询叫「{name}」。"),
            format!("A query named “{name}” already exists."),
            format!("「{name}」という検索はすでにあります。"),
        ),
        Refusal::NoBookmarks => pick!(
            "沒有選取書籤。",
            "没有选中书签。",
            "No bookmarks selected.",
            "ブックマークが選択されていません。",
        )
        .into(),
        Refusal::NoSuchBookmark { .. } => pick!(
            "找不到這個書籤，可能已在別處刪除。",
            "找不到这个书签，可能已在别处删除。",
            "This bookmark is gone; it may have been deleted elsewhere.",
            "このブックマークが見つかりません。別の場所で削除された可能性があります。",
        )
        .into(),
        Refusal::NoSuchTag { tag } => pick!(
            format!("找不到 tag {tag}。"),
            format!("找不到 tag {tag}。"),
            format!("Tag {tag} not found."),
            format!("タグ {tag} が見つかりません。"),
        ),
        Refusal::TagExists { tag } => pick!(
            format!("tag {tag} 已經存在。"),
            format!("tag {tag} 已经存在。"),
            format!("Tag {tag} already exists."),
            format!("タグ {tag} はすでに存在します。"),
        ),
        Refusal::NotTagged { tag, did_you_mean } if did_you_mean.is_empty() => pick!(
            format!("書籤沒有 tag {tag}。"),
            format!("书签没有 tag {tag}。"),
            format!("The bookmark doesn't have tag {tag}."),
            format!("ブックマークにタグ {tag} はありません。"),
        ),
        Refusal::NotTagged { tag, did_you_mean } => pick!(
            format!("書籤沒有 tag {tag}；它有的是 {}（大小寫不同）。", did_you_mean.join("、")),
            format!("书签没有 tag {tag}；它有的是 {}（大小写不同）。", did_you_mean.join("、")),
            format!(
                "The bookmark doesn't have tag {tag}; it has {} (different case).",
                did_you_mean.join(", ")
            ),
            format!(
                "ブックマークにタグ {tag} はありません。あるのは {} です（大文字・小文字が違います）。",
                did_you_mean.join("、")
            ),
        ),
        Refusal::NoPlace { tag } => pick!(
            format!("{tag} 不是 path tag，在 Tag tree 裡沒有位置。"),
            format!("{tag} 不是 path tag，在 Tag tree 里没有位置。"),
            format!("{tag} is not a path tag; it has no place in the tag tree."),
            format!("{tag} はパスタグではなく、タグツリーに場所がありません。"),
        ),
        Refusal::OtherKind { from, into } => pick!(
            format!("{from} 和 {into} 一個是 tag、一個是 path tag，不能合併。"),
            format!("{from} 和 {into} 一个是 tag、一个是 path tag，不能合并。"),
            format!("Can't merge {from} and {into}: one is a path tag, the other is not."),
            format!("{from} と {into} は統合できません。片方だけがパスタグです。"),
        ),
        Refusal::IntoItself { from, into } => pick!(
            format!("不能把 {from} 放進它自己或它的子 tag {into}。"),
            format!("不能把 {from} 放进它自己或它的子 tag {into}。"),
            format!("Can't put {from} into itself or its child tag {into}."),
            format!("{from} をそれ自身や子タグ {into} の中には入れられません。"),
        ),
        Refusal::CatalogFull { len } => pick!(
            format!("tag 目錄放不下：改完需要 {len} 字元，上限 {CATALOG_LIMIT}。"),
            format!("tag 目录放不下：改完需要 {len} 字符，上限 {CATALOG_LIMIT}。"),
            format!("The tag catalog is full: this change needs {len} characters, the limit is {CATALOG_LIMIT}."),
            format!("タグ目録に収まりません：変更後は {len} 文字必要で、上限は {CATALOG_LIMIT} 文字です。"),
        ),
        Refusal::BadLink { .. } => pick!(
            "網址要以 http:// 或 https:// 開頭。",
            "网址要以 http:// 或 https:// 开头。",
            "The URL must start with http:// or https://.",
            "URL は http:// か https:// で始めてください。",
        )
        .into(),
    }
}

pub fn backend_error(e: &BackendError) -> String {
    match e {
        BackendError::RateLimited { .. } => pick!(
            "Raindrop 限流，等到重設時間後自動繼續。",
            "Raindrop 限流，等到重置时间后自动继续。",
            "Raindrop rate limit; it continues by itself after the reset.",
            "Raindrop のレート制限中です。リセット後に自動で再開します。",
        )
        .into(),
        BackendError::Unauthorized => banner_token_rejected().into(),
        BackendError::Status { status, message } if message.is_empty() => pick!(
            format!("Raindrop 回 {status}。"),
            format!("Raindrop 返回 {status}。"),
            format!("Raindrop returned {status}."),
            format!("Raindrop が {status} を返しました。"),
        ),
        BackendError::Status { status, message } => pick!(
            format!("Raindrop 回 {status}：{message}"),
            format!("Raindrop 返回 {status}：{message}"),
            format!("Raindrop returned {status}: {message}"),
            format!("Raindrop が {status} を返しました：{message}"),
        ),
        BackendError::Failed { message } => pick!(
            format!("Raindrop 沒有完成這個要求：{message}"),
            format!("Raindrop 没有完成这个请求：{message}"),
            format!("Raindrop did not complete the request: {message}"),
            format!("Raindrop がリクエストを完了しませんでした：{message}"),
        ),
        BackendError::Malformed { detail } => pick!(
            format!("看不懂 Raindrop 的回應：{detail}"),
            format!("看不懂 Raindrop 的响应：{detail}"),
            format!("Can't read Raindrop's response: {detail}"),
            format!("Raindrop の応答を読み取れません：{detail}"),
        ),
    }
}

/// Bookmarks a batch skipped, deleted for good on another device or in Raindrop (D97).
pub fn gone(op: &Op, n: usize) -> String {
    if matches!(op, Op::EditBookmark { .. }) {
        return pick!(
            "這個書籤已在別處永久刪除，修改沒有儲存。",
            "这个书签已在别处永久删除，修改没有保存。",
            "This bookmark was permanently deleted elsewhere; your change was not saved.",
            "このブックマークは別の場所で完全に削除されたため、変更は保存されませんでした。",
        )
        .into();
    }
    pick!(
        format!("{n} 個書籤已在別處永久刪除，已略過。"),
        format!("{n} 个书签已在别处永久删除，已跳过。"),
        format!("Skipped {}, permanently deleted elsewhere.", en_bm(n)),
        format!("別の場所で完全に削除された {n} 件のブックマークをスキップしました。"),
    )
}

pub fn sync_error(e: &SyncError) -> String {
    match e {
        SyncError::Backend { error } => backend_error(error),
        SyncError::Refused { refusal: r } => refusal(r),
        SyncError::Network => pick!(
            "連不上 api.raindrop.io。",
            "连不上 api.raindrop.io。",
            "Can't reach api.raindrop.io.",
            "api.raindrop.io に接続できません。",
        )
        .into(),
        SyncError::CatalogLost => pick!(
            "tag 目錄不見了（在垃圾桶或已刪除）。確認後才會用這台的快取重建。",
            "tag 目录不见了（在回收站或已删除）。确认后才会用这台的缓存重建。",
            "The tag catalog is gone (in the Trash or deleted). It is rebuilt from this device's cache only after you confirm.",
            "タグ目録が見つかりません（ゴミ箱にあるか削除済み）。確認後にのみ、この端末のキャッシュから再作成します。",
        )
        .into(),
        SyncError::CatalogUnreadable { detail } => pick!(
            format!("tag 目錄的內容看不懂：{detail}"),
            format!("tag 目录的内容看不懂：{detail}"),
            format!("Can't read the tag catalog: {detail}"),
            format!("タグ目録の内容を読み取れません：{detail}"),
        ),
    }
}

pub fn query_error(e: &QueryError) -> String {
    match e {
        QueryError::UnclosedQuote => pick!(
            "引號沒有關上。",
            "引号没有闭合。",
            "A quote is not closed.",
            "引用符が閉じていません。",
        )
        .into(),
        QueryError::Unrooted(t) => pick!(
            format!("「{t}」要寫成 /{t}，才是 Tag tree 裡的位置。"),
            format!("「{t}」要写成 /{t}，才是 Tag tree 里的位置。"),
            format!("Write /{t} for a place in the tag tree."),
            format!("タグツリーの場所は /{t} と書きます。"),
        ),
    }
}

pub fn read_only() -> &'static str {
    pick!(
        "現在不能編輯：離線、未連接、token 被拒，或第一次同步還沒完成。",
        "现在不能编辑：离线、未连接、token 被拒，或第一次同步还没完成。",
        "Can't edit now: offline, not connected, the token was rejected, or the first sync has not finished.",
        "今は編集できません：オフライン、未接続、トークンが拒否された、または最初の同期が終わっていません。",
    )
}

pub fn persist_failed(message: &str) -> String {
    pick!(
        format!("這個瀏覽器的快取沒有寫入：{message}"),
        format!("这个浏览器的缓存没有写入：{message}"),
        format!("This browser's cache was not written: {message}"),
        format!("このブラウザのキャッシュに書き込めませんでした：{message}"),
    )
}

// ------------------------------------------------------------------ health (sample.ts FINDINGS)

pub fn check(c: Check, max_depth: usize) -> String {
    match c {
        Check::SingleMember => pick!(
            "只有一個書籤的葉 tag",
            "只有一个书签的叶 tag",
            "Leaf tags with one bookmark",
            "ブックマークが 1 件だけの末端タグ",
        )
        .into(),
        Check::NearDuplicate => pick!(
            "相近的路徑段",
            "相近的路径段",
            "Similar segments",
            "よく似た階層名"
        )
        .into(),
        Check::IdenticalMembers => {
            pick!("成員相同", "成员相同", "Same members", "メンバーが同じ").into()
        }
        Check::OverDeep => pick!(
            format!("路徑過深（上限 {max_depth}）"),
            format!("路径过深（上限 {max_depth}）"),
            format!("Too deep (limit {max_depth})"),
            format!("階層が深すぎる（上限 {max_depth}）"),
        ),
        Check::KeywordReuse => pick!(
            "同一關鍵字在多處",
            "同一关键字在多处",
            "Keyword in several places",
            "同じキーワードが複数箇所に",
        )
        .into(),
        Check::DuplicateUrl => pick!("重複網址", "重复网址", "Duplicate URLs", "重複 URL").into(),
        Check::EmptyTag => pick!("空 tag", "空 tag", "Empty tags", "空のタグ").into(),
        Check::PrefixTag => pick!(
            "前綴與子 tag 並存",
            "前缀与子 tag 并存",
            "Parent and child tag together",
            "親タグと子タグの併用",
        )
        .into(),
        Check::CaseVariant => pick!(
            "只差大小寫",
            "只差大小写",
            "Differ only in case",
            "大文字・小文字だけの違い",
        )
        .into(),
        Check::BadName => pick!(
            "名稱不合規",
            "名称不合规",
            "Invalid names",
            "規則に合わない名前"
        )
        .into(),
        Check::PlainOnly => pick!(
            "沒有 path tag",
            "没有 path tag",
            "No path tag",
            "パスタグなし"
        )
        .into(),
        Check::BothKinds => pick!(
            "同名的 tag 和 path tag",
            "同名的 tag 和 path tag",
            "Both a tag and a path tag",
            "タグとパスタグの両方にある名前",
        )
        .into(),
        Check::Unrooted => pick!(
            "開頭少了 /",
            "开头少了 /",
            "Missing the leading /",
            "先頭の / がない"
        )
        .into(),
    }
}

/// The action label of a finding's offer.
pub fn offer(o: &crate::health::Offer) -> String {
    use crate::health::Offer;
    match o {
        Offer::MergeIntoParent { .. } => pick!(
            "合併到上層…",
            "合并到上层…",
            "Merge into parent…",
            "親に統合…"
        )
        .into(),
        Offer::Merge { .. } => pick!("合併…", "合并…", "Merge…", "統合…").into(),
        Offer::Move { .. } => pick!("移動…", "移动…", "Move…", "移動…").into(),
        Offer::DeleteTag { .. } => {
            pick!("刪除 tag…", "删除 tag…", "Delete tag…", "タグを削除…").into()
        }
        Offer::RemoveTag { tag, .. } => {
            let t = tag.format();
            pick!(
                format!("移除 {t}"),
                format!("移除 {t}"),
                format!("Remove {t}"),
                format!("{t} を外す")
            )
        }
        Offer::Rename { .. } => pick!("重新命名…", "重命名…", "Rename…", "名前を変更…").into(),
        Offer::Normalize { tag, name } if nfc_differs(tag.last(), name) => {
            pick!("轉成 NFC…", "转成 NFC…", "Convert to NFC…", "NFC に変換…").into()
        }
        Offer::Normalize { .. } => {
            pick!("去掉空白…", "去掉空白…", "Trim spaces…", "空白を削除…").into()
        }
        Offer::View { .. } => pick!("檢視", "查看", "View", "表示").into(),
    }
}

/// The normalized name differs by more than trimmed edges.
fn nfc_differs(old: &str, new: &str) -> bool {
    old.trim() != new
}

/// The short note of a finding: what is wrong with a bad name, else its bookmark count.
pub fn finding_note(f: &crate::health::Finding) -> Option<String> {
    use crate::health::Offer;
    match &f.offer {
        Offer::Rename { tag, problem } => Some(match problem {
            PathErrorKind::Sign => {
                let c = tag.last().trim().chars().next().unwrap_or('-');
                pick!(
                    format!("以 {c} 開頭"),
                    format!("以 {c} 开头"),
                    format!("Starts with {c}"),
                    format!("{c} で始まる")
                )
            }
            PathErrorKind::Wildcard => {
                pick!("單獨一個 *", "单独一个 *", "A lone *", "* だけ").into()
            }
            PathErrorKind::Control => pick!(
                "含有控制字元或換行",
                "含有控制字符或换行",
                "Has a control character or line break",
                "制御文字か改行を含む",
            )
            .into(),
            _ => pick!("只有空白", "只有空白", "Only spaces", "空白のみ").into(),
        }),
        Offer::Normalize { tag, name } => {
            let old = tag.last();
            Some(match (old.trim() != name, old.trim() != old) {
                (true, true) => pick!(
                    "不是 NFC，前後有空白",
                    "不是 NFC，前后有空白",
                    "Not NFC, spaces at the ends",
                    "NFC でない、前後に空白",
                )
                .into(),
                (true, false) => pick!("不是 NFC", "不是 NFC", "Not NFC", "NFC でない").into(),
                _ => pick!(
                    "前後有空白",
                    "前后有空白",
                    "Spaces at the ends",
                    "前後に空白"
                )
                .into(),
            })
        }
        _ => (!f.bookmarks.is_empty()).then(|| bookmarks_note(f.bookmarks.len())),
    }
}

pub fn bookmarks_note(n: usize) -> String {
    pick!(
        format!("{n} 個書籤"),
        format!("{n} 个书签"),
        en_bm(n),
        format!("{n} 件のブックマーク"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn design_texts() {
        assert_eq!(
            banner_first_pull(1250, Some(10_000), 105),
            "已收到 1,250 個書籤（約 12%），約 1 分 45 秒後完成。"
        );
        assert_eq!(thousands(10_000), "10,000");
        assert_eq!(thousands(999), "999");
        assert_eq!(status_rate_limited(12), "Raindrop 限流 · 12 秒後繼續");
        let tag = crate::path::TagPath::parse("/閱讀/書").unwrap();
        let add = Op::AddTag { ids: vec![], tag };
        assert_eq!(progress(&add, 18, 40), "加 tag /閱讀/書：18 / 40");
        assert_eq!(failed_title(&add, 19), "加 tag 停在第 19 個");
        let mv = Op::MoveTag {
            ids: vec![],
            from: None,
            to: crate::path::TagPath::parse("a").unwrap(),
        };
        assert_eq!(batch_title(&mv, 34), "移動 34 個書籤？");
        assert_eq!(
            calls_note(&mv, 36, 2, 20, true),
            "Raindrop 呼叫 36 次（書籤 34＋tag 目錄 2），約 20 秒"
        );
        let del = Op::DeleteTag {
            tag: crate::path::TagPath::parse("/開發/rust").unwrap(),
        };
        assert_eq!(
            calls_note(&del, 3, 2, 5, false),
            "Raindrop 呼叫 3 次：刪除 tag 1 次＋tag 目錄 2 次"
        );
        assert_eq!(delete_tag_title("/開發/rust"), "刪除 tag /開發/rust？");
        assert_eq!(
            delete_tag_counts(128, 9),
            "128 個書籤會移除這些 tag；其中 9 個沒有其他 tag，會回到收件匣。"
        );
        assert_eq!(check(Check::OverDeep, 4), "路徑過深（上限 4）");
    }

    #[test]
    fn browser_languages() {
        let l =
            |v: &[&str]| Lang::from_browser(&v.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(l(&[]), Lang::ZhHant);
        assert_eq!(l(&["fr", "de"]), Lang::ZhHant, "no match");
        assert_eq!(l(&["zh-CN"]), Lang::ZhHans);
        assert_eq!(l(&["zh-SG"]), Lang::ZhHans);
        assert_eq!(l(&["zh-Hans-HK"]), Lang::ZhHans);
        assert_eq!(l(&["zh-Hant-CN"]), Lang::ZhHant);
        assert_eq!(l(&["zh"]), Lang::ZhHant);
        assert_eq!(l(&["zh-HK"]), Lang::ZhHant);
        assert_eq!(l(&["fr", "ja-JP", "en"]), Lang::Ja);
        assert_eq!(l(&["en-GB", "zh-TW"]), Lang::En);
    }

    #[test]
    fn counts_name_the_action_in_every_language() {
        let tag = crate::path::TagPath::parse("/閱讀/書").unwrap();
        let add = Op::AddTag { ids: vec![], tag };
        let want = [
            (
                Lang::ZhHant,
                "前 18 個已經加上 /閱讀/書，剩下 22 個還沒確認。",
            ),
            (
                Lang::ZhHans,
                "前 18 个已经加上 /閱讀/書，剩下 22 个还没确认。",
            ),
            (
                Lang::En,
                "The first 18 got /閱讀/書; the other 22 are not confirmed yet.",
            ),
            (
                Lang::Ja,
                "最初の 18 件は/閱讀/書 を追加済み、残り 22 件はまだ確認できていません。",
            ),
        ];
        for (l, text) in want {
            set_lang(l);
            assert_eq!(unsure_counts(&add, 18, 22), text);
        }
        set_lang(Lang::En);
        assert_eq!(banner_first_pull(1, None, 0), "Received 1 bookmark.");
        assert_eq!(delete_bookmarks_title(2), "Delete 2 bookmarks?");
        set_lang(Lang::Ja);
        assert_eq!(
            banner_first_pull(1250, Some(10_000), 105),
            "1,250 件のブックマークを受信（約 12%）。あと約 1分45秒で完了します。"
        );
        set_lang(Lang::ZhHant);
    }
}
